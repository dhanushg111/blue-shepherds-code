/**
 * Debug helper for the detection briefing: show which scene fields, IOCs and
 * regex matches drive the "Affected asset" card of one attack.
 *
 *   cd source-extract && bun run scripts/debug-detection-briefing.ts <slug> [<slug>...]
 */
import { ATTACKS } from "@/data/attacks";

const PRIVILEGED_RE =
  /(domain admins?|enterprise admins?|schema admins?|sysadmin|service account|privileged|administrators?|\badmin\b|\broot\b|\bsystem\b|chief|\bcfo\b|\bceo\b|controller|accounts payable|wire access|payment|jump box|domain controller|file server|\bserver\b|\bdc\b|\biam\b|role with|role attached)/gi;
const UNPRIVILEGED_RE =
  /(no admin|non-privileged|not privileged|standard user|regular user|no privileges?|least[- ]privilege|normal employee|finance user|workstation|\blaptop\b|\bvm\b|\bpod\b)/gi;

function matches(re: RegExp, text: string): string[] {
  return [...text.matchAll(re)].map((m) => m[0]);
}

for (const slug of process.argv.slice(2)) {
  const attack = ATTACKS.find((a) => a.slug === slug) as any;
  if (!attack) {
    console.log(`no attack ${slug}`);
    continue;
  }
  console.log(`\n══ ${slug} — ${attack.name} [${attack.severity}] duration=${attack.duration}`);
  const scene = attack.cinematic ?? {};
  for (const [key, value] of Object.entries(scene)) {
    if (key === "alerts" || key === "teamsNotification") continue;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      console.log(`  scene.${key} = ${JSON.stringify(value).slice(0, 600)}`);
    } else if (Array.isArray(value)) {
      console.log(`  scene.${key}[] = ${JSON.stringify(value).slice(0, 600)}`);
    } else {
      console.log(`  scene.${key} = ${JSON.stringify(value)}`);
    }
  }
  for (const ioc of attack.iocs ?? []) {
    console.log(`  ioc ${ioc.type}: ${ioc.value}\n      ${ioc.note}`);
  }
  for (const ioc of attack.iocs ?? []) {
    if (ioc.type !== "user") continue;
    const p = matches(PRIVILEGED_RE, String(ioc.note ?? ""));
    const u = matches(UNPRIVILEGED_RE, String(ioc.note ?? ""));
    if (p.length || u.length) console.log(`  privilege(user ioc ${ioc.value}): privileged=${JSON.stringify(p)} unprivileged=${JSON.stringify(u)}`);
  }
  for (const step of (attack.investigationSteps ?? []).filter((s: any) => s.tier === "L1")) {
    console.log(`  L1: ${step.label}`);
  }
  for (const event of attack.liveEvents ?? []) {
    console.log(`  event ${String(event.timestamp).padEnd(14)} [${event.channel}] ${event.title}`);
  }
}
