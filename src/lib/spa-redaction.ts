/**
 * Server-side publishing protection for the private SPA bundle
 * (src/data/private/spa-bundle.html) — used by
 * src/app/blue-shepherds-design.html/route.ts. See that file for the
 * overview; `bun run scripts/check-redaction.ts` verifies this module.
 */
import { join } from "node:path";

export interface AttackRef {
  slug: string;
  playbookId: number;
}

/** The private SPA bundle, relative to the project root. */
export const SPA_BUNDLE_PATH = join(
  process.cwd(),
  "src",
  "data",
  "private",
  "spa-bundle.html"
);

interface ObjectSpan {
  variable: string;
  openBrace: number;
  closeBrace: number;
}

interface TextEdit {
  start: number;
  end: number;
  text: string;
}

/**
 * Find the opening `{` of the object containing `slug:"<slug>"`.
 * Walks backwards from the slug, tracking brace depth and skipping
 * string literals.
 */
function findObjectStart(content: string, slugIndex: number): number {
  let depth = 0;
  let stringChar: string | null = null;
  let escape = false;

  for (let i = slugIndex; i >= 0; i--) {
    const ch = content[i];

    // Handle string literals (walking backwards)
    if (stringChar) {
      if (ch === stringChar && !escape) stringChar = null;
      if (escape) escape = false;
      if (ch === "\\") escape = true;
      continue;
    }
    if (escape) escape = false;
    if (ch === "\\") { escape = true; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { stringChar = ch; continue; }

    if (ch === "}") depth++;
    else if (ch === "{") {
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
}

/**
 * Find the matching `}` for the opening `{` at `openBrace`.
 * Walks forwards with balanced-brace matching, handling strings,
 * template literals, and ${...} expressions.
 */
function findObjectEnd(content: string, openBrace: number): number {
  let depth = 0;
  let stringChar: string | null = null;
  let escape = false;

  for (let i = openBrace; i < content.length; i++) {
    const ch = content[i];

    if (escape) { escape = false; continue; }
    if (ch === "\\") { escape = true; continue; }

    // Handle template literal ${...} expressions
    if (stringChar === "`" && ch === "$" && content[i + 1] === "{") {
      let exprDepth = 1;
      i += 2;
      while (i < content.length && exprDepth > 0) {
        if (content[i] === "{") exprDepth++;
        else if (content[i] === "}") exprDepth--;
        if (exprDepth > 0) i++;
      }
      continue;
    }

    // String detection (forward direction — reliable)
    if (ch === '"' || ch === "'" || ch === "`") {
      if (!stringChar) stringChar = ch;
      else if (ch === stringChar) stringChar = null;
      continue;
    }
    if (stringChar) continue;

    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Locate an attack's data object and the variable it is assigned to
 * (`FO={slug:"...",...}`), or null if the bundle has no such object.
 */
export function locateAttackObject(
  content: string,
  attack: AttackRef
): ObjectSpan | null {
  const slugIndex = content.indexOf(`slug:"${attack.slug}"`);
  if (slugIndex === -1) return null;

  const openBrace = findObjectStart(content, slugIndex);
  if (openBrace === -1) return null;

  const closeBrace = findObjectEnd(content, openBrace);
  if (closeBrace === -1) return null;

  // The variable name is the identifier directly before the `={`.
  const before = content.slice(Math.max(0, openBrace - 64), openBrace);
  const assign = /([A-Za-z_$][\w$]*)=\s*$/.exec(before);
  if (!assign) return null;

  return { variable: assign[1], openBrace, closeBrace };
}

/**
 * `cn=[MO,LO,OO,...]` — the SPA's catalog is the only array whose elements
 * are exactly the attack variables. Returns one edit per such array
 * (normally one), with the unpublished variables left out.
 */
function pruneCatalogEdits(
  content: string,
  attackVariables: Set<string>,
  unpublished: Set<string>
): TextEdit[] {
  const edits: TextEdit[] = [];
  const arrayLiteral =
    /([A-Za-z_$][\w$]*)=\[((?:[A-Za-z_$][\w$]*,){20,}[A-Za-z_$][\w$]*)\]/g;

  for (const match of content.matchAll(arrayLiteral)) {
    const elements = match[2].split(",");
    if (
      elements.length !== attackVariables.size ||
      !elements.every((name) => attackVariables.has(name))
    ) {
      continue;
    }

    const kept = elements.filter((name) => !unpublished.has(name));
    const arrayStart = match.index + match[1].length + 1; // just after `=`
    edits.push({
      start: arrayStart,
      end: match.index + match[0].length,
      text: `[${kept.join(",")}]`,
    });
  }
  return edits;
}

/**
 * Stub for an unpublished attack.
 *
 * Full stub (catalog pruned — the object is never read):
 *   FO={slug:"password-spraying",playbookId:13,_unpublished:true}
 *
 * Display stub (catalog could not be pruned — the card must still render
 * so the client-side filter can hide it): keeps the scalar header of the
 * object, i.e. everything before the first content key, `whatItLooksLike`:
 *   FO={slug:"...",playbookId:13,name:"...",tagline:"...",category:"...",
 *       severity:"...",tactics:[...],duration:"...",_unpublished:true}
 */
function stubFor(
  objectText: string,
  attack: AttackRef,
  keepDisplayFields: boolean
): string {
  if (keepDisplayFields) {
    const contentStart = objectText.indexOf(",whatItLooksLike:");
    if (contentStart !== -1) {
      return `${objectText.slice(0, contentStart)},_unpublished:true}`;
    }
  }
  return `{slug:"${attack.slug}",playbookId:${attack.playbookId},_unpublished:true}`;
}

/** Apply non-overlapping edits given as spans of `content`. */
function applyEdits(content: string, edits: TextEdit[]): string {
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  let result = "";
  let cursor = 0;
  for (const edit of sorted) {
    result += content.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return result + content.slice(cursor);
}

/**
 * Remove every attack with `playbookId > visibleCount` from the bundle:
 * its object becomes a stub and it is dropped from the catalog array.
 * Returns the filtered bundle, the number of attacks removed and whether
 * the catalog was pruned (false → display stubs, see `stubFor`).
 */
export function redactUnpublishedAttacks(
  content: string,
  attacks: AttackRef[],
  visibleCount: number
): { filtered: string; redactedCount: number; catalogPruned: boolean } {
  const spans = new Map<AttackRef, ObjectSpan | null>();
  const variables = new Set<string>();
  const unpublished = new Set<string>();

  for (const attack of attacks) {
    const span = locateAttackObject(content, attack);
    spans.set(attack, span);
    if (!span) continue;
    variables.add(span.variable);
    if (attack.playbookId > visibleCount) unpublished.add(span.variable);
  }

  if (unpublished.size === 0) {
    return { filtered: content, redactedCount: 0, catalogPruned: false };
  }

  const catalogEdits = pruneCatalogEdits(content, variables, unpublished);
  if (catalogEdits.length === 0) {
    console.warn(
      "[SPA redaction] Catalog array not found in the SPA bundle — " +
        "unpublished attacks stay in the catalog as display-only stubs"
    );
  }

  const edits: TextEdit[] = [...catalogEdits];
  let redactedCount = 0;
  for (const attack of attacks) {
    const span = spans.get(attack);
    if (!span || !unpublished.has(span.variable)) continue;
    edits.push({
      start: span.openBrace,
      end: span.closeBrace + 1,
      text: stubFor(
        content.slice(span.openBrace, span.closeBrace + 1),
        attack,
        catalogEdits.length === 0
      ),
    });
    redactedCount++;
  }

  return {
    filtered: applyEdits(content, edits),
    redactedCount,
    catalogPruned: catalogEdits.length > 0,
  };
}
