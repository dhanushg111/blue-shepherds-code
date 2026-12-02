# Blue Shepherds — SOC Attack Simulation Platform

An interactive security-operations training site: **90 attack simulations** across phishing,
identity, infrastructure, cloud and malware categories, each with a cinematic live-attack
simulator and a data-driven Detection briefing (SIEM alerts, timelines, indicators and SLAs).

## Stack

- **Next.js 16** (App Router, static-exportable) + **React 19** + **TypeScript**
- **Tailwind CSS v4** (CSS-first config in `src/app/globals.css`)
- **Bun** as the runtime / package manager (`bun.lock` is the lockfile)

## Architecture

The app is a thin Next.js shell around a self-contained simulator:

| Piece | Where | Role |
|---|---|---|
| Simulator SPA bundle | `src/data/private/spa-bundle.html` | Pre-built single-file React app (Three.js night scene, 90 cinematic simulations, 7-phase learning flow). Served by the route `src/app/blue-shepherds-design.html/route.ts` and embedded on the home page via iframe. |
| Attack catalog pages | `src/app/attacks/**` | SEO pages for each attack; each links into the simulator. |
| Attack data | `src/data/attacks/*.ts` | One module per attack (data for pages, catalog and Detection briefings). |
| Publishing switch | `src/config/publishing.config.ts` | `maxVisibleAttacks` controls how many of the 90 attacks are public — everywhere at once (catalog, pages, sitemap, API manifest and the redacted SPA bundle). No date logic. |
| Detection phase source | `src/lib/detection-briefing.ts`, `src/components/simulations/phases/detection-phase.tsx` | Pure-logic + markup sources of the simulator's Detection phase; spliced into the bundle by `scripts/patch-spa-detection.ts`. |
| Registry generator | `scripts/gen-registry.ts` | Auto-discovers `src/data/attacks/*.ts` and generates `registry.generated.ts` + `attack-lookup.generated.ts` (runs on `predev`/`prebuild`). |

## Quick start

```bash
bun install
bun run dev          # http://localhost:3000
```

Static export (no Node server needed):

```bash
bun run build:static # emits ./out
bun run serve:static # serves ./out at http://localhost:3000
```

## Scripts

| Command | What it does |
|---|---|
| `bun run dev` | Dev server (regenerates the registry first) |
| `bun run build:static` | Static export to `out/` |
| `bun run serve:static` | Serve the static export |
| `bun run gen` | Regenerate the attack registry |
| `bun run new-attack` | Scaffold a new attack data module |
| `bun run check` | Redaction + Detection-briefing verification suite |
| `bun run lint` | ESLint |

## Adding an attack

1. `bun run new-attack` (creates `src/data/attacks/<slug>.ts`)
2. Fill in the simulation data
3. `bun run gen` — the attack appears in the catalog, sitemap, API and simulator automatically

## Verification suite

- `scripts/check-redaction.ts` — publishing switch + SPA bundle redaction (with 90 and 87 visible)
- `scripts/check-detection-briefing.ts` — all Detection briefings build from attack data
- `scripts/check-detection-render.tsx` — all 90 Detection pages render server-side
- `scripts/check-detection-runtime-re.ts` — runtime regex checks on the bundle

## Bulk content files

`src/data/attacks/*.ts` (90 modules, ~4.7 MB) and `src/data/private/spa-bundle.html`
(~8.8 MB) are distributed in the source archive, not through commit history. If this
checkout is missing them, run:

```bash
./scripts/restore-content.sh /path/to/blue-shepherds-source-<date>.zip
```

## Static-export notes

A static export freezes whatever was public at build time. Changing
`maxVisibleAttacks` requires a rebuild (`bun run build:static`) to take effect in `out/`.
