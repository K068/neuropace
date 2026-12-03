#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

npm run build

WEB_OUT="$ROOT_DIR/harmonyos/entry/src/main/resources/rawfile/web"
rm -rf "$WEB_OUT"
mkdir -p "$WEB_OUT/assets"

cp -f "$ROOT_DIR/dist/index.html" "$WEB_OUT/index.html"
if [[ -f "$ROOT_DIR/dist/apple-touch-icon.png" ]]; then
  cp -f "$ROOT_DIR/dist/apple-touch-icon.png" "$WEB_OUT/apple-touch-icon.png"
fi

# Copy compiled JS & CSS bundles (skip unused KaTeX webfont files to keep .hap compact)
cp -f "$ROOT_DIR/dist/assets/"*.js "$WEB_OUT/assets/"
cp -f "$ROOT_DIR/dist/assets/"*.css "$WEB_OUT/assets/"

echo "Synced compiled assets into HarmonyOS rawfile/web:"
ls -lh "$WEB_OUT" "$WEB_OUT/assets"
