#!/bin/sh
# Renders every cover size from the exported scene. Usage: sh scripts/cover/make.sh <dir with cover.glb>
# Output: store/covers/blender/. Each line: name, render size, samples, shift x, shift y, lens factor, final size, logo layout.
set -e
D="$1"
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
OUT=store/covers/blender
mkdir -p "$OUT"
while read -r name rw rh samples sx sy lens fw fh layout; do
  "$B" --background --factory-startup --python scripts/cover/render.py -- "$D/cover.glb" "$D/$name-raw.png" "$rw" "$rh" "$samples" "$sx" "$sy" "$lens" > "$D/$name.log" 2>&1
  python scripts/cover/compose.py "$D/$name-raw.png" "$OUT/$name.png" "$fw" "$fh" "$layout"
done <<'LIST'
cover-1920x1080 1920 1080 160 0 -0.06 1 1920 1080 left
cover-1080x1920 1080 1920 160 0.16 0.10 0.68 1080 1920 top
cover-800x1200 1200 1800 160 0.15 0.08 0.72 800 1200 top
cover-800x800 1600 1600 160 -0.03 0.0 0.74 800 800 corner
thumbnail-941x941 1882 1882 160 0.06 0.02 0.95 941 941 none
LIST
