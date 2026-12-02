#!/usr/bin/env bash
# Restores the bulk content files from the Blue Shepherds source archive
# into this repository checkout.
#
# The source archive (blue-shepherds-source-<date>.zip) contains 100% of the
# source. The bulk files below are too large to transfer through the GitHub
# commit API in a single session, so this script copies them over:
#
#   - src/data/attacks/*.ts          90 attack data modules (~4.7 MB)
#   - src/data/private/spa-bundle.html  simulator SPA bundle (~8.8 MB)
#   - bun.lock, detection sources and remaining files as needed
#
# Usage:
#   ./scripts/restore-content.sh /path/to/blue-shepherds-source-<date>.zip
set -euo pipefail

ZIP="${1:?Usage: ./scripts/restore-content.sh /path/to/blue-shepherds-source-<date>.zip}"

if [ ! -f "$ZIP" ]; then
  echo "Archive not found: $ZIP" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

unzip -q "$ZIP" -d "$TMP"

# The archive contains a single top-level blue-shepherds/ directory.
SRC="$TMP/blue-shepherds"
if [ ! -d "$SRC" ]; then
  SRC="$TMP"
fi

# Copy everything except local build state and VCS directories.
rsync -a \
  --exclude 'node_modules' \
  --exclude '.next' \
  --exclude 'out' \
  --exclude '.git' \
  "$SRC"/ ./

# Make sure the two bulk groups really landed.
n_attacks="$(find src/data/attacks -maxdepth 1 -name '*.ts' ! -name 'index.ts' ! -name 'registry.generated.ts' | wc -l)"
if [ "$n_attacks" -lt 90 ] || [ ! -f src/data/private/spa-bundle.html ]; then
  echo "Restore incomplete: $n_attacks attack files, spa-bundle present: $([ -f src/data/private/spa-bundle.html ] && echo yes || echo no)" >&2
  exit 1
fi

echo "Restored $n_attacks attack modules and the SPA bundle."
echo "Next: bun install && bun run check"
