#!/usr/bin/env bun
/**
 * Replace the Detection phase inside the private SPA bundle with the
 * data-driven version built from
 *
 *   src/lib/detection-briefing.ts                         pure logic, no React
 *   src/components/simulations/phases/detection-phase.tsx markup
 *
 *   cd source-extract && bun run scripts/patch-spa-detection.ts [--check] [--backup <file>] [--dump <file>]
 *
 * The bundle (src/data/private/spa-bundle.html) is a pre-built single file whose
 * only Detection phase is the top-level function `jle`, so the two sources are
 * transpiled here and spliced in at that function. The script always starts
 * from the pristine copy in source-original-backup/ (created from the current
 * bundle on the first run), so it can be re-run after editing either source.
 * --check exits 1 when the bundle is not in sync with the sources; --dump also
 * writes the generated snippet to a file.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
export const BUNDLE = resolve(ROOT, "src/data/private/spa-bundle.html");
const DEFAULT_BACKUP = "/home/z/my-project/source-original-backup/src/data/private/spa-bundle.html";
const BRIEFING_SOURCE = resolve(ROOT, "src/lib/detection-briefing.ts");
const PHASE_SOURCE = resolve(ROOT, "src/components/simulations/phases/detection-phase.tsx");

/** Top-level name of the Detection phase inside the bundle. */
export const BUNDLE_FUNCTION = "jle";
const OPEN_TAG = '<script type="module">';
const MARKER_OPEN = "/*<bs-detection>*/";
const MARKER_CLOSE = "/*</bs-detection>*/";
const MODULE_VAR = "bsDetectionModule";
export const LOADER_FN = "bsDetection";

/** What the component imports, and the top-level identifier each name has in the bundle. */
const IMPORT_MAP: Record<string, Record<string, string>> = {
  "../phase-footer": { PhaseFooter: "Dl" },
  "@/components/shared/terminal-block": { TerminalBlock: "Mk" },
  "lucide-react": {
    Bell: "S8",
    Clock: "zp",
    DollarSign: "rj",
    Globe: "cE",
    Link: "t6",
    ShieldAlert: "uE",
    User: "Kp",
    Zap: "$p",
  },
};

/** Modules whose values come from the inlined briefing code instead of the bundle. */
const INLINED_MODULES = new Set(["@/lib/detection-briefing"]);

/** The bundle's JSX runtime (`e`) speaks the react/jsx-runtime convention: jsx(type, props, key). */
const JSX_RUNTIME_MODULE = "react/jsx-runtime";
const JSX_RUNTIME_OBJECT = "e";

const COMPILER_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  // NOT the classic React.createElement convention (type, props, ...children):
  // that emits jsx("div", null, children), which the bundle's runtime cannot read.
  jsx: ts.JsxEmit.ReactJSX,
  jsxImportSource: "react",
  newLine: ts.NewLineKind.LineFeed,
  removeComments: true,
};

export function fail(message: string): never {
  console.error(`  ✗ ${message}`);
  process.exit(1);
}

function transpile(file: string, label: string): string {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: COMPILER_OPTIONS,
  });
  const errors = (diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length > 0) {
    const first = ts.flattenDiagnosticMessageText(errors[0].messageText, "\n");
    fail(`${label}: ${errors.length} syntax error(s), first: ${first}`);
  }
  return outputText.trim();
}

function assertNoModuleSyntax(code: string, label: string) {
  const leftover = code.split("\n").find((line) => /^\s*(import|export)\b/.test(line));
  if (leftover) fail(`${label}: module syntax left after rewriting: ${leftover.trim()}`);
}

/** Names declared by a top-level statement (`function jle` → jle, `const a = 1, b = 2` → [a, b]). */
function declaredNames(statement: ts.Statement): string[] {
  if (ts.isFunctionDeclaration(statement) && statement.name) return [statement.name.text];
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((d) => (ts.isIdentifier(d.name) ? [d.name.text] : []));
  }
  return [];
}

function parseProblems(code: string, label: string) {
  const file = ts.createSourceFile("snippet.js", code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  // parseDiagnostics is not in TypeScript's public types but is what the parser fills
  const first = (file as unknown as { parseDiagnostics: ts.DiagnosticWithLocation[] }).parseDiagnostics[0];
  if (first) {
    const message = ts.flattenDiagnosticMessageText(first.messageText, "\n");
    fail(`${label} does not parse: ${message} (offset ${first.start})`);
  }
  return file;
}

const indent = (code: string, pad: string) =>
  code
    .split("\n")
    .map((line) => (line ? pad + line : line))
    .join("\n");

export interface DetectionSnippet {
  /** JavaScript that replaces the old function; declares `jle` again. */
  code: string;
  /** component-level name → top-level identifier in the bundle */
  aliases: Map<string, string>;
}

/** Transpile both sources into one self-contained block for the bundle. */
export function buildDetectionSnippet(): DetectionSnippet {
  const briefingJs = transpile(BRIEFING_SOURCE, "detection-briefing.ts").replace(/^export /gm, "");
  assertNoModuleSyntax(briefingJs, "detection-briefing.ts");
  for (const forbidden of ["process.", "require(", "import("]) {
    if (briefingJs.includes(forbidden)) fail(`detection-briefing.ts: "${forbidden}" does not run in a browser bundle`);
  }

  const phaseJs0 = transpile(PHASE_SOURCE, "detection-phase.tsx")
    .replace(/^"use client";\s*/m, "")
    .replace(/^export /gm, "");
  const aliases = new Map<string, string>();
  const phaseJs = phaseJs0.replace(
    /^import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["'];?[ \t]*\n?/gm,
    (_whole, names: string, module: string) => {
      const list = names
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
      if (INLINED_MODULES.has(module)) return ""; // the briefing builder is inlined below
      if (module === JSX_RUNTIME_MODULE) {
        // `import { jsx as _jsx } from "react/jsx-runtime"` → const _jsx = e.jsx;
        for (const specifier of list) {
          const [imported, local = imported] = specifier.split(/\s+as\s+/);
          aliases.set(local, `${JSX_RUNTIME_OBJECT}.${imported}`);
        }
        return "";
      }
      const mapping = IMPORT_MAP[module];
      if (!mapping) fail(`detection-phase.tsx: no bundle mapping for an import from "${module}"`);
      for (const name of list) {
        const target = mapping[name];
        if (!target) fail(`detection-phase.tsx: no bundle identifier for "${name}" from "${module}"`);
        aliases.set(name, target);
      }
      return "";
    }
  );
  assertNoModuleSyntax(phaseJs, "detection-phase.tsx");
  // the component reaches the runtime only through the aliases declared above
  if (new RegExp(`\\b${JSX_RUNTIME_OBJECT}\\.`).test(phaseJs)) {
    fail(`detection-phase.tsx: refers to the JSX runtime directly; use JSX only`);
  }
  if (!/\bfunction DetectionPhase\b/.test(phaseJs)) fail("detection-phase.tsx: DetectionPhase was not exported as a function");
  if (![...aliases.values()].includes(`${JSX_RUNTIME_OBJECT}.jsx`)) {
    fail("detection-phase.tsx: emits no jsx() calls — unexpected JSX output");
  }

  const inner = [
    [...aliases]
      .map(([name, target]) => `const ${name} = ${target};`)
      .join("\n"),
    "",
    "// ── detection briefing: src/lib/detection-briefing.ts ──",
    briefingJs,
    "",
    "// ── Detection phase component: src/components/simulations/phases/detection-phase.tsx ──",
    phaseJs,
    "",
    "return { DetectionPhase };",
  ].join("\n");

  // nothing declared twice at the top level of the inlined block
  const innerFile = parseProblems(inner, "inlined detection code");
  const seen = new Set<string>();
  for (const statement of innerFile.statements) {
    for (const name of declaredNames(statement)) {
      if (seen.has(name)) fail(`"${name}" is declared twice in the inlined detection code`);
      seen.add(name);
    }
  }

  const code = [
    MARKER_OPEN,
    "// Generated by scripts/patch-spa-detection.ts — edit src/lib/detection-briefing.ts and",
    "// src/components/simulations/phases/detection-phase.tsx, then re-run it.",
    "// The bundle's components are resolved on first render, after the whole module has evaluated.",
    `let ${MODULE_VAR};`,
    `function ${LOADER_FN}() {`,
    `  if (!${MODULE_VAR}) {`,
    `    ${MODULE_VAR} = (() => {`,
    indent(inner, "      "),
    "    })();",
    "  }",
    `  return ${MODULE_VAR};`,
    "}",
    `function ${BUNDLE_FUNCTION}(props) {`,
    `  return ${LOADER_FN}().DetectionPhase(props);`,
    "}",
    MARKER_CLOSE,
  ].join("\n");

  for (const needle of ["</script", "<script", "<!--", "-->"]) {
    if (code.includes(needle)) fail(`generated snippet contains ${JSON.stringify(needle)}`);
  }
  parseProblems(code, "generated snippet");

  return { code, aliases };
}

const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

/** Texts the old hardcoded phase showed for every attack; none may survive the patch. */
const OLD_TEXTS = [
  "Evilginx2 (AitM)",
  "Source of replay",
  "MFA enrolled",
  "Finance Controller",
  "Foreign (Tor/VPN)",
  "Phishing email delivered",
  "Session token",
];

if (import.meta.main) {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--check");
  const option = (flag: string) => {
    const at = args.indexOf(flag);
    return at === -1 ? undefined : args[at + 1];
  };
  const backupPath = option("--backup") ? resolve(option("--backup")!) : DEFAULT_BACKUP;
  const dumpPath = option("--dump");

  console.log("building the detection snippet from source");
  const snippet = buildDetectionSnippet();
  console.log(`  snippet: ${(snippet.code.length / 1024).toFixed(1)} KB, ${snippet.code.split("\n").length} lines`);
  console.log(`  aliases: ${[...snippet.aliases].map(([n, t]) => `${n}→${t}`).join(", ")}`);
  if (dumpPath) {
    mkdirSync(dirname(dumpPath), { recursive: true });
    writeFileSync(dumpPath, snippet.code);
    console.log(`  snippet written to ${dumpPath}`);
  }

  console.log("\npristine bundle");
  if (!existsSync(backupPath)) {
    const current = readFileSync(BUNDLE, "utf8");
    if (current.includes(MARKER_OPEN)) fail(`no pristine copy at ${backupPath}, but the bundle is already patched`);
    mkdirSync(dirname(backupPath), { recursive: true });
    writeFileSync(backupPath, current);
    console.log(`  backed up the current bundle → ${backupPath}`);
  }
  const original = readFileSync(backupPath, "utf8");
  if (original.includes(MARKER_OPEN)) fail(`the backup ${backupPath} is already patched — it must be the pristine copy`);
  console.log(`  ${(original.length / 1e6).toFixed(2)} MB, sha256 ${createHash("sha256").update(original).digest("hex").slice(0, 12)}`);

  console.log("\nlocating the Detection phase");
  const scripts: { start: number; code: string }[] = [];
  for (let at = original.indexOf(OPEN_TAG); at !== -1; at = original.indexOf(OPEN_TAG, at + OPEN_TAG.length)) {
    const start = at + OPEN_TAG.length;
    const end = original.indexOf("</script>", start);
    if (end === -1) fail("unterminated module script");
    scripts.push({ start, code: original.slice(start, end) });
  }
  const candidates = scripts.filter((s) => new RegExp(`\\bfunction ${BUNDLE_FUNCTION}\\b`).test(s.code));
  if (candidates.length !== 1) {
    fail(`expected exactly one module script declaring ${BUNDLE_FUNCTION}, found ${candidates.length}`);
  }
  const script = candidates[0];

  const bundle = parseProblems(script.code, "pristine module script");
  const topLevel = bundle.statements;
  const oldOnes = topLevel.filter((statement) => declaredNames(statement).includes(BUNDLE_FUNCTION));
  if (oldOnes.length !== 1) fail(`expected 1 top-level declaration of ${BUNDLE_FUNCTION}, found ${oldOnes.length}`);
  const old = oldOnes[0];
  const oldText = old.getText(bundle);
  console.log(`  function ${BUNDLE_FUNCTION}: offset ${old.getStart(bundle)}, ${oldText.length} chars`);

  for (const [name, target] of snippet.aliases) {
    if (target.startsWith(`${JSX_RUNTIME_OBJECT}.`)) {
      // `e` must be the object the bundle initialises from its React jsx-runtime module,
      // i.e. an object built with .Fragment, .jsx and .jsxs
      const member = target.slice(JSX_RUNTIME_OBJECT.length + 1);
      const holder = topLevel.flatMap((statement) =>
        ts.isVariableStatement(statement)
          ? statement.declarationList.declarations.filter(
              (d) => ts.isIdentifier(d.name) && d.name.text === JSX_RUNTIME_OBJECT
            )
          : []
      );
      const initializer = holder[0]?.initializer?.getText(bundle) ?? "";
      const runtimeBuilt =
        /\.Fragment=[A-Za-z_$][\w$]*,[A-Za-z_$][\w$]*\.jsx=[A-Za-z_$][\w$]*,[A-Za-z_$][\w$]*\.jsxs=/.test(
          script.code
        );
      if (
        holder.length !== 1 ||
        !/^\w+\(\)$/.test(initializer) ||
        !runtimeBuilt ||
        !["jsx", "jsxs", "Fragment"].includes(member)
      ) {
        fail(`the bundle's JSX runtime ${JSX_RUNTIME_OBJECT} does not provide ${member}`);
      }
      console.log(`  ${name.padEnd(13)} → ${target}   (${JSX_RUNTIME_OBJECT} = ${initializer}, the bundle's React jsx-runtime)`);
      continue;
    }
    // the declaration of that one name: a function, or one declarator of a `const a=…,b=…` list
    const found: { statement: ts.Statement; text: string }[] = [];
    for (const statement of topLevel) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === target) {
        found.push({ statement, text: statement.getText(bundle) });
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.name.text === target) {
            found.push({ statement, text: declaration.getText(bundle) });
          }
        }
      }
    }
    if (found.length !== 1) {
      fail(`bundle identifier ${target} (for ${name}) has ${found.length} top-level declarations`);
    }
    const { statement, text } = found[0];
    const where = statement.getStart(bundle) < old.getStart(bundle) ? "" : " (declared later; resolved lazily)";
    console.log(`  ${name.padEnd(13)} → ${target.padEnd(3)} ${text.slice(0, 76)}${text.length > 76 ? "…" : ""}${where}`);
  }

  const collision = new RegExp(`\\b(${LOADER_FN}|${MODULE_VAR})\\b`).exec(script.code);
  if (collision) fail(`the name ${collision[1]} already exists in the bundle`);
  const calls = (script.code.match(new RegExp(`\\b${BUNDLE_FUNCTION}\\b`, "g")) ?? []).length - 1;
  const callSite = script.code.slice(old.getEnd()).search(new RegExp(`\\b${BUNDLE_FUNCTION}\\b`));
  if (callSite === -1) fail(`nothing in the bundle calls ${BUNDLE_FUNCTION} any more`);
  const at = old.getEnd() + callSite;
  console.log(`  ${calls} reference(s), first: …${script.code.slice(Math.max(0, at - 24), at + 44).replace(/\s+/g, " ")}…`);

  console.log("\nsplicing");
  const from = script.start + old.getStart(bundle);
  const to = script.start + old.getEnd();
  const patched = original.slice(0, from) + snippet.code + original.slice(to);
  const patchedScript = patched.slice(script.start, script.start + (script.code.length - oldText.length + snippet.code.length));
  parseProblems(patchedScript, "patched module script");
  if (count(patched, MARKER_OPEN) !== 1 || count(patched, MARKER_CLOSE) !== 1) fail("marker count is not 1");

  for (const text of OLD_TEXTS) {
    // whatever the old phase showed is gone; the new code may of course use the same words on purpose
    const expected = count(original, text) - count(oldText, text) + count(snippet.code, text);
    const found = count(patched, text);
    if (found !== expected) fail(`"${text}" occurs ${found}x after patching, expected ${expected}x`);
  }
  console.log(`  bundle: ${(patched.length / 1e6).toFixed(2)} MB (${patched.length - original.length >= 0 ? "+" : ""}${patched.length - original.length} chars)`);
  console.log(`  module script parses; every occurrence of the old phase's ${OLD_TEXTS.length} hardcoded texts replaced`);

  if (existsSync(BUNDLE) && readFileSync(BUNDLE, "utf8") === patched) {
    console.log("\n✓ bundle is in sync with the sources");
  } else if (checkOnly) {
    fail("bundle is out of sync — run: bun run scripts/patch-spa-detection.ts");
  } else {
    writeFileSync(BUNDLE, patched);
    console.log(`\n✓ wrote ${BUNDLE}`);
    console.log(`  sha256 ${createHash("sha256").update(patched).digest("hex").slice(0, 12)} — next: bun run scripts/check-redaction.ts`);
  }
}
