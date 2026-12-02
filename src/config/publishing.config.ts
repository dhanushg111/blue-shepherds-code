/**
 * Blue Shepherds — Unified Publishing Configuration
 * ===================================================
 *
 * This is the SINGLE source of truth for which attacks are publicly
 * visible. It controls BOTH:
 *   - The Next.js SEO layer (catalog, /attacks/<slug> pages, sitemap, JSON-LD)
 *   - The iframe SPA catalog (the interactive simulation range)
 *
 * ─────────────────────────────────────────────────────────────────────
 * HOW PUBLISHING WORKS
 * ─────────────────────────────────────────────────────────────────────
 *
 * ALL attacks are published. There is no release schedule — the former
 * one-attack-per-day drip was removed. One number controls everything:
 *
 *   maxVisibleAttacks: 90   ← attacks #1–#90 (by playbookId) are public
 *
 * Attacks are ordered by playbookId; the first `maxVisibleAttacks` of
 * them are visible everywhere at once: the catalog, the attack pages,
 * the sitemap, the /api/published-attacks manifest and the simulator.
 * Lower the number to hold attacks back; keep it at 90 (or higher —
 * maxCap clamps it) to publish the whole catalogue.
 */

export type PublishingMode = "manual" | "auto";

/**
 * The timezone used for date REPORTING in /api/published-attacks.
 * The visible count no longer depends on the date or timezone.
 */
export const PUBLISHING_TIMEZONE = "Asia/Kolkata";

export interface PublishingConfig {
  /** Publishing mode reported by /api/published-attacks and the bundle route. */
  mode: PublishingMode;

  // ── The single control ────────────────────────────────────────────
  /**
   * How many attacks (ordered by playbookId) are visible. This is the
   * ONLY knob: set it to 90 to publish everything, lower it to hold the
   * remaining attacks back.
   */
  maxVisibleAttacks: number;

  /** Hard cap — never publish more than this many attacks. */
  maxCap: number;

  // ── UX settings ────────────────────────────────────────────────────
  /** Show a "Coming soon" placeholder card for hidden attacks. */
  showComingSoonPlaceholder: boolean;
}

export const PUBLISHING_CONFIG: PublishingConfig = {
  /**
   * Fixed-count publishing. The value is reported as-is by the API and
   * the bundle route; no date logic runs anywhere.
   */
  mode: "manual",

  /**
   * ALL 90 ATTACKS ARE PUBLISHED — this single number is the only
   * control. Attacks #1–#90 (by playbookId) are public everywhere.
   */
  maxVisibleAttacks: 90,

  /** Total number of attacks in the registry. */
  maxCap: 90,

  /** Nothing is hidden, so there is no coming-soon card to show. */
  showComingSoonPlaceholder: false,
} as const;

/**
 * Compute the number of attacks that are visible.
 *
 * The count is now a fixed number from the config — it no longer depends
 * on the current date. The `now` argument is kept (and ignored) so
 * callers that still pass a Date keep working.
 */
export function computeVisibleCount(_now?: Date): number {
  return Math.max(
    0,
    Math.min(PUBLISHING_CONFIG.maxVisibleAttacks, PUBLISHING_CONFIG.maxCap)
  );
}

/**
 * Format a Date as YYYY-MM-DD in the given IANA timezone.
 * Used for the `currentDate` field of the publishing state report.
 */
function formatInTimezone(date: Date, timezone: string): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  // en-CA locale produces YYYY-MM-DD format directly
  return fmt.format(date);
}

/**
 * Returns a human-readable description of the current publishing state.
 * Useful for debugging and admin UIs.
 *
 * With the release schedule removed, `nextReleaseDate` and
 * `daysUntilNextRelease` are always null; the fields are kept so the
 * /api/published-attacks response keeps its shape.
 */
export function describePublishingState(now: Date = new Date()): {
  mode: PublishingMode;
  visibleCount: number;
  totalCount: number;
  hiddenCount: number;
  nextReleaseDate: string | null;
  daysUntilNextRelease: number | null;
  currentDate: string;
  timezone: string;
} {
  const visible = computeVisibleCount(now);

  return {
    mode: PUBLISHING_CONFIG.mode,
    visibleCount: visible,
    totalCount: PUBLISHING_CONFIG.maxCap,
    hiddenCount: Math.max(0, PUBLISHING_CONFIG.maxCap - visible),
    nextReleaseDate: null,
    daysUntilNextRelease: null,
    currentDate: formatInTimezone(now, PUBLISHING_TIMEZONE),
    timezone: PUBLISHING_TIMEZONE,
  };
}

/**
 * Whether the coming-soon placeholder should be shown.
 */
export function shouldShowComingSoon(): boolean {
  return PUBLISHING_CONFIG.showComingSoonPlaceholder;
}

/**
 * Backwards-compatibility shim — old code reads SITE_CONFIG.MAX_VISIBLE_ATTACKS.
 * This delegates to the new publishing config so legacy imports keep working.
 *
 * @deprecated Use computeVisibleCount() instead.
 */
export const SITE_CONFIG = {
  get MAX_VISIBLE_ATTACKS() {
    return computeVisibleCount();
  },
  get SHOW_COMING_SOON_PLACEHOLDER() {
    return shouldShowComingSoon();
  },
} as const;

export type SiteConfig = typeof SITE_CONFIG;
