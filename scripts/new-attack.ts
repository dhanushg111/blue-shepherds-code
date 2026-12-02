/**
 * Scaffold a new attack file.
 *
 * Usage:
 *   bun run new-attack <slug> [playbookId]
 *
 * Examples:
 *   bun run new-attack supply-chain-compromise
 *   bun run new-attack dns-amplification-attack 91
 *
 * Creates `src/data/attacks/<slug>.ts` from a template, then runs
 * `bun run gen` to regenerate the registry. The new attack is
 * immediately available everywhere: catalog, /attacks/<slug>, sitemap,
 * and JSON-LD structured data.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const slug = process.argv[2];
if (!slug) {
  console.error("Usage: bun run new-attack <slug> [playbookId]");
  console.error('Example: bun run new-attack supply-chain-compromise 91');
  process.exit(1);
}

// Validate slug: kebab-case, lowercase, no special chars
if (!/^[a-z][a-z0-9-]*$/.test(slug)) {
  console.error(
    `Invalid slug "${slug}". Use lowercase kebab-case (a-z, 0-9, hyphens).`
  );
  process.exit(1);
}

const ATTACKS_DIR = path.join(process.cwd(), "src/data/attacks");
const filePath = path.join(ATTACKS_DIR, `${slug}.ts`);

if (fs.existsSync(filePath)) {
  console.error(`Already exists: ${filePath}`);
  process.exit(1);
}

// Determine the next playbookId by counting existing attack files
const existingCount = fs
  .readdirSync(ATTACKS_DIR)
  .filter(
    (f) =>
      f.endsWith(".ts") &&
      f !== "index.ts" &&
      f !== "registry.ts" &&
      f !== "registry.generated.ts"
  ).length;

const playbookId = process.argv[3]
  ? parseInt(process.argv[3], 10)
  : existingCount + 1;

if (Number.isNaN(playbookId) || playbookId < 1) {
  console.error(`Invalid playbookId: ${process.argv[3]}`);
  process.exit(1);
}

// Convert slug to a PascalCase name for display
const name = slug
  .split("-")
  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
  .join(" ");

// Convert slug to camelCase identifier
const camelName = slug
  .split("-")
  .map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
  .join("");

const template = `import type { AttackSimulation } from "@/types/attack";

/**
 * ${name} — Attack #${playbookId} from the SOC Investigation Playbook.
 *
 * TODO: Write a 2-3 line summary of what this attack does and what the
 * analyst will walk through in the simulation.
 */

const ${camelName}: AttackSimulation = {
  slug: "${slug}",
  playbookId: ${playbookId},
  name: "${name}",
  tagline: "TODO: one-line description shown on the catalog card",
  category: "TODO: one of the 7 categories (e.g. Phishing & Email)",
  severity: "Medium",
  tactics: ["TODO: MITRE ATT&CK tactic"],
  duration: "10–12 min",

  whatItLooksLike:
    "TODO: One paragraph describing what the attack looks like to the victim and to the SOC analyst. This is shown on the catalog card and the briefing page.",

  objectives: [
    "TODO: Learning objective 1",
    "TODO: Learning objective 2",
    "TODO: Learning objective 3",
  ],

  liveEvents: [
    {
      id: "e1",
      timestamp: "00:00:00",
      title: "TODO: First event",
      description: "TODO: Describe what happens in this event.",
      channel: "attacker",
      logLines: ["TODO: log line 1", "TODO: log line 2"],
    },
    {
      id: "e2",
      timestamp: "00:01:00",
      title: "TODO: Second event",
      description: "TODO: Describe what happens.",
      channel: "victim",
    },
  ],

  investigationSteps: [
    {
      id: "i1",
      tier: "L1",
      label: "TODO: First investigation step",
      finding: "TODO: Finding revealed when this step is marked complete.",
      isMalicious: true,
    },
  ],

  containmentActions: [
    {
      id: "c1",
      label: "TODO: Containment action",
      description: "TODO: What this action does.",
      result: "TODO: Result text shown once executed.",
      required: true,
    },
  ],

  forensicsTimeline: [
    {
      time: "00:00:00",
      event: "TODO: Forensic event",
      source: "TODO: log source",
      severity: "info",
    },
  ],

  iocs: [
    {
      type: "ip",
      value: "TODO: 203.0.113.42",
      note: "TODO: Attacker C2 IP",
    },
  ],

  signals: {
    tp: "TODO: What makes this a true positive?",
    fp: "TODO: What could be a false positive?",
    bp: "TODO: What's a benign version of this activity?",
  },

  defenses: [
    {
      title: "TODO: Defense recommendation",
      description: "TODO: How to prevent or detect this attack.",
      category: "prevention",
    },
  ],
};

export default ${camelName};
`;

fs.writeFileSync(filePath, template);
console.log(`✓ Created ${filePath}`);
console.log(`  Slug:        ${slug}`);
console.log(`  Playbook ID: ${playbookId}`);
console.log(`  Name:        ${name}`);
console.log("");

// Auto-regenerate the registry
console.log("Running bun run gen to update the registry...");
try {
  execSync("bun run scripts/gen-registry.ts", { stdio: "inherit" });
  console.log("");
  console.log("Done! Next steps:");
  console.log(`  1. Open ${filePath} and replace the TODO entries.`);
  console.log(`  2. Run \`bun run dev\` to see it in the catalog.`);
  console.log(`  3. Visit /attacks/${slug} for the SEO page.`);
} catch (e) {
  console.error("Failed to regenerate registry:", e);
  console.log("Run `bun run gen` manually after editing the file.");
}
