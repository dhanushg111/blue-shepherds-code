/**
 * Renders the Detection phase for every attack through the exact code that is
 * spliced into the private SPA bundle (scripts/patch-spa-detection.ts), using
 * the attack files' own data, and checks the resulting HTML.
 *
 *   cd source-extract && bun run scripts/check-detection-render.tsx
 *
 * The bundle's own components (icons, PhaseFooter, TerminalBlock) are replaced
 * by inert stubs here, so this proves the inlined logic and markup; the real
 * components are covered by opening the page in a browser.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { ATTACKS } from "@/data/attacks";
import { buildDetectionSnippet, LOADER_FN } from "./patch-spa-detection";

type AnyAttack = import("@/types/attack").AttackSimulation;

const snippet = buildDetectionSnippet();

// A module made of stubs for the bundle identifiers the snippet closes over,
// followed by the snippet itself. The JSX runtime stub is React's real
// jsx-runtime behind a guard with the bundle runtime's exact signature
// (type, props, key), which — like the bundle's — throws on a null props object.
// A permissive createElement() stub here once let a broken emit pass.
const stubs = [
  `import { jsx, jsxs } from "react/jsx-runtime";`,
  `const guard = (runtimeJsx) => (type, props, key) => {`,
  `  if (props == null) throw new TypeError("Cannot read properties of null (reading 'key')");`,
  `  return runtimeJsx(type, props, key);`,
  `};`,
  `const e = { jsx: guard(jsx), jsxs: guard(jsxs) };`,
  `const icon = (props) => jsx("i", { className: props.className });`,
  `const S8 = icon, zp = icon, rj = icon, cE = icon, t6 = icon, uE = icon, Kp = icon, $p = icon;`,
  `const Dl = () => jsx("footer", { "data-stub": "PhaseFooter" });`,
  `const Mk = (props) => jsxs("pre", { "data-stub": "TerminalBlock", children: (props.lines ?? []).map((line, index) => jsx("span", { "data-siem-line": "", children: line }, index)) });`,
  snippet.code,
  `export const DetectionPhase = ${LOADER_FN}().DetectionPhase;`,
].join("\n");
const harnessDir = new URL("../node_modules/.cache/", import.meta.url);
mkdirSync(harnessDir, { recursive: true });
const harnessUrl = new URL("bs-detection-harness.mjs", harnessDir);
writeFileSync(harnessUrl, stubs);
const { DetectionPhase } = await import(harnessUrl.href);
rmSync(harnessUrl, { force: true });

const decode = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const count = (haystack: string, needle: string | RegExp) =>
  typeof needle === "string" ? haystack.split(needle).length - 1 : (haystack.match(needle) ?? []).length;

// Texts the old phase printed for every attack, whatever the attack was.
const OLD_TEXTS = ["Source of replay", "MFA enrolled", "Evilginx2 (AitM)", "Foreign (Tor/VPN)", "Bulletproof hosting", "Yes (push)"];
const ACK: Record<string, string> = { Critical: "10m", High: "15m", Medium: "30m", Low: "60m" };

const problems: string[] = [];
const texts = new Map<string, string>();
const report: string[] = [];
let naTotal = 0;

for (const attack of [...ATTACKS].sort((a, b) => a.playbookId - b.playbookId) as AnyAttack[]) {
  const id = `#${attack.playbookId} ${attack.slug}`;
  let html: string;
  try {
    html = renderToString(createElement(DetectionPhase, { attack, onNext() {}, onPrev() {} }));
  } catch (error) {
    problems.push(`${id}: render threw ${(error as Error).message}`);
    continue;
  }
  const text = decode(html);
  texts.set(attack.slug, text);
  const data = JSON.stringify(attack);

  for (const leak of ["undefined", "NaN", "[object Object]", "null"]) {
    if (text.includes(leak)) problems.push(`${id}: "${leak}" rendered`);
  }
  const alertTitle = String(attack.cinematic?.alerts?.[0]?.title ?? "");
  const incidentId = `INC-2026-07-29-${String(attack.playbookId).padStart(4, "0")}`;
  for (const own of [alertTitle, incidentId, `${attack.severity} severity`]) {
    if (!text.includes(own)) problems.push(`${id}: its own "${own.slice(0, 50)}" is not on the page`);
  }
  for (const old of OLD_TEXTS) {
    if (text.includes(old) && !data.includes(old)) problems.push(`${id}: old hardcoded text "${old}" rendered`);
  }
  if (!text.includes(`You have ${ACK[attack.severity]} to acknowledge`)) {
    problems.push(`${id}: the ${attack.severity} acknowledgement SLA is not in the analyst briefing`);
  }
  const na = count(text, /\bN\/?A\b/g);
  naTotal += na;
  report.push(
    [
      id.padEnd(44),
      `cards=${count(html, "<h4")}`,
      `list-rows=${count(html, /<li class="flex items-start gap-3 text-xs">/g)}`,
      `siem=${count(html, "data-siem-line")}`,
      `N/A=${na}`,
      `chars=${text.length}`,
    ].join("  ")
  );
}

const hashes = [...texts.values()].map((text) => createHash("sha1").update(text).digest("hex"));
const distinct = new Set(hashes).size;
if (distinct !== texts.size) {
  problems.push(`${texts.size - distinct} attack(s) render a detection page identical to another attack's`);
}

console.log(`attacks rendered: ${texts.size}, distinct detection pages: ${distinct}, N/A values: ${naTotal}`);
console.log("\n==== PER ATTACK ====");
console.log(report.join("\n"));
if (problems.length) {
  console.log(`\n==== PROBLEMS (${problems.length}) ====`);
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log("\n✓ every attack renders its own detection page");
