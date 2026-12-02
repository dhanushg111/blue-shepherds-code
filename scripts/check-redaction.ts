/**
 * Verifies the server-side publishing protection (src/lib/spa-redaction.ts,
 * served by src/app/blue-shepherds-design.html/route.ts).
 *
 *   bun run scripts/check-redaction.ts
 *
 * 1. Calls the route's GET() handler the way Next does and checks the bundle
 *    it returns: unpublished attacks are gone (object + catalog entry),
 *    published attacks are untouched, and the script still parses.
 * 2. Runs the fallback path on a copy of the bundle whose catalog array is
 *    unrecognisable: the catalog is then left alone and unpublished attacks
 *    become display-only stubs that can still render (and be hidden).
 * 3. The config publishes every attack today, so 1 and 2 see an unredacted
 *    bundle. The redaction still has to work the day the owner lowers
 *    maxVisibleAttacks in the config, so it is also called directly with the
 *    last three attacks held back.
 */
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { ATTACKS } from "@/data/attacks";
import { computeVisibleCount } from "@/config/publishing.config";
import { GET } from "@/app/blue-shepherds-design.html/route";
import { redactUnpublishedAttacks, SPA_BUNDLE_PATH } from "@/lib/spa-redaction";

const count = (haystack: string, needle: string) =>
  haystack.split(needle).length - 1;

function fail(message: string): never {
  console.error(`  ✗ ${message}`);
  process.exit(1);
}

const visibleCount = computeVisibleCount(new Date());
const attacks = [...ATTACKS]
  .map(({ slug, playbookId, name, tagline }) => ({ slug, playbookId, name, tagline }))
  .sort((a, b) => a.playbookId - b.playbookId);
const published = attacks.filter((a) => a.playbookId <= visibleCount);
const unpublished = attacks.filter((a) => a.playbookId > visibleCount);
console.log(
  `visible today: ${visibleCount}/${attacks.length} → ${unpublished.length} attacks must be stripped\n`
);

/** Variable each attack object is assigned to, read back from a bundle. */
function variablesOf(bundle: string): Map<string, string> {
  const variables = new Map<string, string>();
  for (const attack of attacks) {
    const at = bundle.indexOf(`slug:"${attack.slug}"`);
    const match =
      at === -1 ? null : /([A-Za-z_$][\w$]*)=\{$/.exec(bundle.slice(Math.max(0, at - 80), at));
    if (!match) fail(`cannot find the variable of "${attack.slug}"`);
    variables.set(attack.slug, match[1]);
  }
  return variables;
}

/** An array literal of identifiers: `name=[a,b,...]` → groups (name, elements). */
const CATALOG = /([A-Za-z_$][\w$]*)=\[((?:[A-Za-z_$][\w$]*,){20,}[A-Za-z_$][\w$]*)\]/g;

/** Simulation content: present for a published attack, stripped for a hidden one. */
const CONTENT_KEYS = ["whatItLooksLike:", "liveEvents:[", "iocs:[", "defenses:[", "cinematic:"] as const;

/**
 * How often each content key may occur in a filtered bundle: the original
 * bundle's count minus what the HIDDEN attacks' object spans contribute.
 *
 * The expectation is measured, not assumed as one per published attack: the
 * cloud-privilege-escalation object (#76) also writes "cinematic:" inside
 * its own guidance prose, so its span carries the string twice — invisible
 * while #76 was unpublished, and the reason a fixed `published.length`
 * expectation breaks the day everything is public.
 */
function expectedKeyCounts(bundle: string, hidden: typeof attacks): Map<string, number> {
  const positions = attacks
    .map((a) => ({ at: bundle.indexOf(`slug:"${a.slug}"`), slug: a.slug }))
    .filter((p) => p.at !== -1)
    .sort((a, b) => a.at - b.at);
  const spanEnd = new Map<string, number>();
  positions.forEach((p, i) => {
    if (i + 1 < positions.length) spanEnd.set(p.slug, positions[i + 1].at);
  });
  const occurrencesInAttack = (key: string, slug: string) => {
    const at = bundle.indexOf(`slug:"${slug}"`);
    return count(bundle.slice(at, spanEnd.get(slug) ?? bundle.length), key);
  };
  return new Map<string, number>(
    CONTENT_KEYS.map((key) => [
      key,
      count(bundle, key) - hidden.reduce((n, a) => n + occurrencesInAttack(key, a.slug), 0),
    ])
  );
}

function verify(
  label: string,
  filtered: string,
  pruned: boolean,
  catalogPattern: RegExp,
  pub: typeof published = published,
  hidden: typeof unpublished = unpublished,
  expected: Map<string, number> = keyExpected
) {
  console.log(label);

  // published attacks keep their full object
  for (const attack of pub) {
    if (!filtered.includes(`name:"${attack.name}"`)) {
      fail(`published #${attack.playbookId} ${attack.slug}: name missing`);
    }
  }
  // no hidden attack keeps any simulation content, and every published
  // attack keeps all of its own
  for (const key of CONTENT_KEYS) {
    const found = count(filtered, key);
    const want = expected.get(key)!;
    if (found !== want) fail(`"${key}" occurs ${found}x, expected ${want}x`);
  }
  for (const attack of hidden) {
    if (!pruned && !filtered.includes(`tagline:"${attack.tagline}"`)) {
      fail(`display stub for #${attack.playbookId} ${attack.slug} lost its tagline`);
    }
    if (pruned) {
      for (const value of [`name:"${attack.name}"`, `tagline:"${attack.tagline}"`]) {
        if (filtered.includes(value)) fail(`unpublished #${attack.playbookId} ${attack.slug}: ${value} still present`);
      }
      if (!filtered.includes(`{slug:"${attack.slug}",playbookId:${attack.playbookId},_unpublished:true}`)) {
        fail(`unpublished #${attack.playbookId} ${attack.slug}: stub not found`);
      }
    }
  }
  const flagged = count(filtered, "_unpublished:true");
  if (flagged !== hidden.length) fail(`_unpublished:true occurs ${flagged}x, expected ${hidden.length}x`);

  // the catalog array — `catalogPattern` has the array name in group 1 and
  // its elements in group 2
  const variables = variablesOf(filtered);
  const publishedVars = new Set(pub.map((a) => variables.get(a.slug)!));
  const unpublishedVars = new Set(hidden.map((a) => variables.get(a.slug)!));
  const expectedEntries = pruned ? publishedVars.size : publishedVars.size + unpublishedVars.size;
  let catalogs = 0;
  for (const match of filtered.matchAll(catalogPattern)) {
    const elements = match[2].split(",");
    if (!elements.every((name) => publishedVars.has(name) || unpublishedVars.has(name))) continue;
    catalogs++;
    if (elements.length !== expectedEntries) {
      fail(`catalog ${match[1]} has ${elements.length} entries, expected ${expectedEntries}`);
    }
    if (pruned && elements.some((name) => unpublishedVars.has(name))) {
      fail(`catalog ${match[1]} still lists unpublished attacks`);
    }
    const missing = [...publishedVars].filter((name) => !elements.includes(name));
    if (missing.length > 0) fail(`catalog ${match[1]} is missing ${missing.length} published attacks`);
    console.log(`  catalog ${match[1]}: ${elements.length} entries`);
  }
  if (catalogs !== 1) fail(`expected exactly 1 catalog array, found ${catalogs}`);

  // every inline script still parses
  const scripts = [...filtered.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(
    (m) => !/\bsrc=/.test(m[1])
  );
  for (const [, attrs, code] of scripts) {
    // transpileModule reports syntactic diagnostics only
    const { diagnostics } = ts.transpileModule(code, {
      reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
    });
    const first = diagnostics?.[0];
    if (first) {
      const message = ts.flattenDiagnosticMessageText(first.messageText, "\n");
      fail(`script (${attrs.trim()}) does not parse: ${message}`);
    }
  }
  console.log(`  ${scripts.length} script block(s) parse, ${(filtered.length / 1e6).toFixed(1)} MB`);
}

const originalBundle = await readFile(SPA_BUNDLE_PATH, "utf8");
const keyExpected = expectedKeyCounts(originalBundle, unpublished);

// ── 1. the route as Next serves it ───────────────────────────────────────
const response = await GET();
if (response.status !== 200) fail(`GET() returned ${response.status}`);
verify("route handler (GET):", await response.text(), true, CATALOG);

// ── 2. fallback when the catalog array is not recognised ─────────────────
// A comment inside the array makes it unrecognisable to the redaction; the
// check reads it with a pattern that allows for that comment.
console.log("\nfallback (catalog array not found):");
if (!originalBundle.includes(",cn=[")) fail("cannot prepare the fallback fixture (,cn=[ not found)");
const { filtered, redactedCount, catalogPruned } = redactUnpublishedAttacks(
  originalBundle.replace(",cn=[", ",cn=[/* */"),
  attacks,
  visibleCount
);
if (catalogPruned) fail("catalog was pruned although it should be unrecognisable");
if (redactedCount !== unpublished.length) fail(`fallback stripped ${redactedCount}, expected ${unpublished.length}`);
verify(
  "  display stubs:",
  filtered,
  false,
  /([A-Za-z_$][\w$]*)=\[\/\* \*\/((?:[A-Za-z_$][\w$]*,){20,}[A-Za-z_$][\w$]*)\]/g
);

// ── 3. with attacks held back ────────────────────────────────────────────
const heldVisible = attacks.length - 3;
const heldPublished = attacks.filter((a) => a.playbookId <= heldVisible);
const heldHidden = attacks.filter((a) => a.playbookId > heldVisible);
console.log(`\nconfig publishes everything, so re-run with only ${heldVisible} visible:`);
const held = redactUnpublishedAttacks(originalBundle, attacks, heldVisible);
if (held.redactedCount !== heldHidden.length) {
  fail(`held-back strip ${held.redactedCount}, expected ${heldHidden.length}`);
}
if (!held.catalogPruned) fail("held-back catalog was not pruned");
verify(
  `  ${heldVisible} visible:`,
  held.filtered,
  true,
  CATALOG,
  heldPublished,
  heldHidden,
  expectedKeyCounts(originalBundle, heldHidden)
);

console.log("\n✓ redaction checks passed");
