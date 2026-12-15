#!/bin/sh
# Renders the close-up "hero" covers for Playgama (800x800, 1080x1920, 1920x1080).
# Usage: node scripts/cover/export.mjs <dir> hero && sh scripts/cover/make-hero.sh <dir>
# Output: store/covers/blender/hero-*.png. Each line: name, render size, samples, shift x, shift y, lens factor,
# final size, logo layout, logo width (share of w), logo centre height (share of h, or - for the bottom).
set -e
D="$1"
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
OUT=store/covers/blender
mkdir -p "$OUT"
# Focus on the player's face, shallow enough to soften the far clouds and gems a little.
export COVER_FOCUS=3.3 COVER_FSTOP=2.8 GLOW=0.18
while read -r name rw rh samples sx sy lens fw fh layout logo logoy; do
  "$B" --background --factory-startup --python scripts/cover/render.py -- "$D/cover.glb" "$D/$name-raw.png" "$rw" "$rh" "$samples" "$sx" "$sy" "$lens" > "$D/$name.log" 2>&1
  if [ "$logoy" = "-" ]; then unset LOGO_Y; else export LOGO_Y="$logoy"; fi
  LOGO="$logo" python scripts/cover/compose.py "$D/$name-raw.png" "$OUT/$name.png" "$fw" "$fh" "$layout"
done <<'LIST'
hero-800x800 1600 1600 128 0.04 -0.07 0.92 800 800 bottom 0.66 -
hero-1080x1920 1080 1920 128 -0.02 -0.12 0.8 1080 1920 bottom 0.86 -
hero-1920x1080 1920 1080 128 -0.16 -0.05 1.0 1920 1080 bottom-left 0.44 0.43
LIST
