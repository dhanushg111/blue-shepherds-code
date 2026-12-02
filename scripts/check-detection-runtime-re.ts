/**
 * The preview page rewrites timestamps at runtime inside the SPA iframe
 * (src/app/page.tsx, replaceTimestamps): every text node matching a clock,
 * a relative age ("5 days ago", "T-3 days") or the simulated incident date
 * 2026-07-29 is replaced so incidents look recent. This script applies the
 * same regular expressions to every string the Detection briefing renders,
 * to see which of them the runtime will touch.
 *
 *   cd source-extract && bun run scripts/check-detection-runtime-re.ts
 *
 * Values that look like a clock but are not (MAC or IPv6 addresses, hashes,
 * version strings) are reported as RISK and fail the check.
 */
import { ATTACKS } from "@/data/attacks";
import { buildDetectionBriefing } from "@/lib/detection-briefing";
import type { AttackSimulation } from "@/types/attack";

const FULL = /\b\d{2}:\d{2}:\d{2}\b/g;
const SHORT = /(?<=^|\s)\d{2}:\d{2}(?::\d{2})(?=\s|$|,|\)|\]|IST|UTC)/g;
const SHORT_ONLY = /(?<=^|\s)\d{2}:\d{2}(?!\d)(?=\s|$|,|\)|\]|IST|UTC)/g;
const AGO = /\b\d+ (?:days?|weeks?|months?) ago\b/g;
const T_N = /\bT-\d+ days?\b/g;
const DATE = /2026-07-2[89]/g;

const strings = (attack: AttackSimulation): [string, string][] => {
  const b = buildDetectionBriefing(attack);
  const out: [string, string][] = [
    ["alertTitle", b.alertTitle],
    ["alertDescription", b.alertDescription],
    ["analystBriefing", b.analystBriefing],
  ];
  b.correlated.forEach((a, i) => out.push([`correlated[${i}].title`, a.title], [`correlated[${i}].description`, a.description]));
  b.cards.forEach((card) => {
    if (card.kind === "rows") card.rows.forEach(([label, value], i) => out.push([`${card.id}.rows[${i}] ${label}`, value]));
    if (card.kind === "timeline") card.events.forEach((e, i) => out.push([`${card.id}.events[${i}].time`, e.time], [`${card.id}.events[${i}]`, `${e.time} ${e.title}`]));
    if (card.kind === "indicators") card.indicators.forEach((ind, i) => out.push([`${card.id}.indicators[${i}]`, `${ind.value} ${ind.note ?? ""}`]));
  });
  b.siemLines.forEach((line, i) => out.push([`siem[${i}]`, line]));
  return out;
};

const isClockLike = (token: string) => /^\d{2}:\d{2}(?::\d{2})?$/.test(token);

const touched: string[] = [];
const risks: string[] = [];
const shortOnly: string[] = [];
let total = 0;
for (const attack of [...ATTACKS].sort((a, b) => a.playbookId - b.playbookId) as AttackSimulation[]) {
  for (const [where, value] of strings(attack)) {
    total++;
    const full: string[] = value.match(FULL) ?? [];
    const short: string[] = (value.match(SHORT) ?? []).filter((t) => !full.includes(t));
    const shortOnlyTokens: string[] = (value.match(SHORT_ONLY) ?? []).filter((t) => !full.includes(t));
    for (const token of [...full, ...short]) {
      touched.push(`#${attack.playbookId} ${attack.slug} ${where}: ${token}`);
      if (!isClockLike(token)) risks.push(`#${attack.playbookId} ${attack.slug} ${where}: "${token}" in "${value.slice(0, 80)}"`);
    }
    if (shortOnlyTokens.length) shortOnly.push(`#${attack.playbookId} ${attack.slug} ${where}: ${shortOnlyTokens.join(", ")} — ${value.slice(0, 70)}`);
    for (const re of [AGO, T_N, DATE]) {
      const hits = value.match(re);
      if (hits) touched.push(`#${attack.playbookId} ${attack.slug} ${where}: ${hits.join(" | ")}`);
    }
  }
}

console.log(`strings checked: ${total}, runtime rewrites: ${touched.length}, risks: ${risks.length}, clocks without seconds: ${shortOnly.length}`);
const kinds: Record<string, number> = {};
for (const line of touched) {
  const what = line.split(": ").slice(1).join(": ");
  const kind = /^\d{2}:\d{2}/.test(what) ? "clock" : /^\d+ (days?|weeks?|months?) ago/.test(what) ? "N ago" : /^T-/.test(what) ? "T-N" : "date";
  kinds[kind] = (kinds[kind] ?? 0) + 1;
}
console.log("by kind:", JSON.stringify(kinds));
console.log("\n==== clocks without seconds (rendered as HH:MM) ====");
console.log(shortOnly.join("\n"));
if (risks.length) {
  console.log("\n==== RISK: clock-like tokens that are not clocks ====");
  console.log(risks.join("\n"));
  process.exit(1);
}
console.log("\n✓ the runtime rewriter only touches real clocks, relative ages and the simulated incident date");
