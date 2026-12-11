#!/usr/bin/env bash
# Cloudflare Pages build for the Yanabee site, once the GitHub repository is connected to the Pages project:
#   Build command:           bash tools/yanabee/pages_build.sh
#   Build output directory:  dist/cf/site
# It stages exactly what the hand-uploaded zip contains (the live backend config, the 404 paths, the content policy
# for this backend only, the app version stamp) without making a zip. The site itself is already built and committed
# in site/yanabee, so no Python or npm step runs here. NEVER put a secret key in this repository.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_DIR="$ROOT/dist/cf"
case "$OUT_DIR" in */dist/cf) ;; *) echo "refusing: odd output folder" >&2; exit 1;; esac
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"
bash "$ROOT/tools/yanabee/make_zip.sh" - "$OUT_DIR"
test -f "$OUT_DIR/site/index.html"
echo "Cloudflare Pages output: dist/cf/site ($(find "$OUT_DIR/site" -type f | wc -l) files)"
