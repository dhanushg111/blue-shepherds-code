/**
 * Run the detection briefing builder over every attack and report problems.
 *
 *   cd source-extract && bun run scripts/check-detection-briefing.ts [--full] [--only <slug>,<slug>]
 *
 * --full  print every card of every attack
 * --only  print every card of the listed slugs only
 *
 * Exits non-zero when a row or SIEM line is empty or contains a leaked
 * undefined / null / [object Object] value, so it can gate a rebuild.
 */
import { ATTACKS } from "@/data/attacks";
import { buildDetectionBriefing } from "@/lib/detection-briefing";

type AnyAttack = import("@/types/attack").AttackSimulation;

const args = process.argv.slice(2);
const full = args.includes("--full");
const onlyIndex = args.indexOf("--only");
const only = onlyIndex === -1 ? null : new Set((args[onlyIndex + 1] ?? "").split(",").filter(Boolean));

const BAD = /^(undefined|null|\[object Object\]|NaN)$/;
const problems: string[] = [];
let rowsChecked = 0;
let linesChecked = 0;

function checkValue(attack: string, where: string, label: string, value: string) {
  rowsChecked++;
  if (!value || BAD.test(value) || /\b(undefined|NaN)\b/.test(value) || value.includes("[object Object]")) {
    problems.push(`${attack} ${where} "${label}": ${JSON.stringify(value)}`);
  }
}

const summary: string[] = [];
const blocks: string[] = [];

for (const attack of [...ATTACKS].sort((a, b) => a.playbookId - b.playbookId) as AnyAttack[]) {
  const id = `#${attack.playbookId} ${attack.slug}`;
  const b = buildDetectionBriefing(attack);
  const labels = new Set<string>();
  for (const card of b.cards) {
    if (labels.has(card.id)) problems.push(`${id}: duplicate card id ${card.id}`);
    labels.add(card.id);
    if (card.kind === "rows") {
      if (!card.rows.length) problems.push(`${id}: card "${card.title}" has no rows`);
      const seen = new Set<string>();
      for (const [label, value] of card.rows) {
        checkValue(id, `[${card.title}]`, label, value);
        if (seen.has(label)) problems.push(`${id} [${card.title}]: duplicate row label "${label}"`);
        seen.add(label);
      }
    } else if (card.kind === "timeline") {
      if (!card.events.length) problems.push(`${id}: timeline has no events`);
      for (const event of card.events) checkValue(id, "[timeline]", event.time, event.title);
    } else if (card.kind === "indicators") {
      if (!card.indicators.length) problems.push(`${id}: no indicators`);
      for (const ioc of card.indicators) {
        checkValue(id, "[indicators]", ioc.type, ioc.value);
        if (["NOTE", "N/A", ""].includes(ioc.type) && /^\s*$/.test(ioc.note)) problems.push(`${id} [indicators]: ${ioc.type} ${ioc.value} has no description`);
      }
    }
  }
  for (const line of b.siemLines) {
    linesChecked++;
    if (/=\s*(\s|$)|=\s*$/.test(line) || /\bundefined\b|\bnull\b|\bNaN\b|\[object Object\]/.test(line)) {
      problems.push(`${id} siem: ${line}`);
    }
  }
  for (const field of [b.alertTitle, b.alertDescription, b.incidentId, b.openedAt, b.analystBriefing]) {
    if (!field || BAD.test(field) || /\b(undefined|null|NaN)\b|\[object Object\]/.test(field)) {
      problems.push(`${id}: bad header field ${JSON.stringify(field)}`);
    }
  }

  const rows = (cardId: string) => {
    const card = b.cards.find((c) => c.id === cardId);
    return card && card.kind === "rows" ? card.rows : [];
  };
  summary.push(
    [
      id.padEnd(42),
      `alert="${b.alertTitle.slice(0, 60)}"`,
      `opened=${b.openedAt}`,
      `account=${rows("asset").find(([l]) => l === "Account")?.[1] ?? "-"}`,
      `cards=${b.cards.map((c) => `${c.id}:${c.kind === "rows" ? c.rows.length : c.kind === "timeline" ? c.events.length : c.indicators.length}`).join(" ")}`,
      `siem=${b.siemLines.length}`,
      `sla=${b.siemLines.find((line) => line.startsWith("[alert] sla_")) ?? ""}`,
    ].join("  ")
  );

  if (full || only?.has(attack.slug)) {
    const out: string[] = [`\n══ ${id} — ${attack.name} [${attack.category} / ${attack.severity}]`];
    out.push(`  ALERT  ${b.alertTitle}`);
    out.push(`         ${b.alertDescription}`);
    out.push(`  ${b.incidentId} · Opened ${b.openedAt} · correlated=${b.correlated.length}`);
    for (const a of b.correlated) out.push(`    └ ${a.severity}: ${a.title} :: ${a.description.slice(0, 120)}`);
    for (const card of b.cards) {
      if (card.kind === "rows") {
        out.push(`  ▣ ${card.icon} ${card.title}`);
        for (const [l, v] of card.rows) out.push(`       ${l.padEnd(24)} ${v}`);
      } else if (card.kind === "timeline") {
        out.push(`  ▣ ${card.icon} ${card.title}`);
        for (const e of card.events) out.push(`       ${e.time.padEnd(14)} [${e.channel}] ${e.title}`);
      } else {
        out.push(`  ▣ ${card.icon} ${card.title} (${card.indicators.length})`);
        for (const i of card.indicators) out.push(`       ${i.type.padEnd(7)} ${i.value}\n       ${"".padEnd(7)} ${i.note}`);
      }
    }
    out.push("  SIEM");
    for (const line of b.siemLines) out.push(`       ${line}`);
    out.push(`  ANALYST  ${b.analystBriefing}`);
    blocks.push(out.join("\n"));
  }
}

console.log(`attacks: ${ATTACKS.length}, rows checked: ${rowsChecked}, siem lines checked: ${linesChecked}`);
console.log("\n==== SUMMARY ====");
console.log(summary.join("\n"));
if (blocks.length) console.log(`\n==== BRIEFINGS ====${blocks.join("\n")}`);
if (problems.length) {
  console.log(`\n==== PROBLEMS (${problems.length}) ====`);
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log("\n✓ detection briefing checks passed");
