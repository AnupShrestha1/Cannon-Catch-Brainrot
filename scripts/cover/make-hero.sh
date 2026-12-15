#!/bin/sh
# Renders the "hero" covers for Playgama (800x800, 1080x1920, 1920x1080): from above, the player blasting out of the
# island's cannon in a spray of confetti, diagonally across the frame.
# Usage: BX=0.1 BZ=0.95 CX=0.3 CY=10 CZ=3.2 LOOK=2.2 OUT=3.2 FOV=50 TURN=0 PITCH=0.75 \
#          node scripts/cover/export.mjs <dir> hero
#        sh scripts/cover/make-hero.sh <dir>
# (BX/BZ aim the barrel, C* place the camera from the point LOOK along the shot, OUT is how far out the player is,
# TURN/PITCH turn their face toward the camera.)
# Output: store/covers/blender/hero-*.png. Each line: name, render size, samples, shift x, shift y, lens factor,
# final size, logo layout, logo width (share of w), logo centre height (share of h, or - for the bottom).
set -e
D="$1"
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
OUT=store/covers/blender
mkdir -p "$OUT"
# Focus on the player and the cannon; only the far clouds soften.
export COVER_FOCUS=10.2 COVER_FSTOP=5 GLOW=0.15
while read -r name rw rh samples sx sy lens fw fh layout logo logoy; do
  "$B" --background --factory-startup --python scripts/cover/render.py -- "$D/cover.glb" "$D/$name-raw.png" "$rw" "$rh" "$samples" "$sx" "$sy" "$lens" > "$D/$name.log" 2>&1
  if [ "$logoy" = "-" ]; then unset LOGO_Y; else export LOGO_Y="$logoy"; fi
  LOGO="$logo" python scripts/cover/compose.py "$D/$name-raw.png" "$OUT/$name.png" "$fw" "$fh" "$layout"
done <<'LIST'
hero-800x800 1600 1600 128 -0.1 0.02 0.98 800 800 bottom-left 0.55 -
hero-1080x1920 1080 1920 128 -0.03 0.0 0.64 1080 1920 bottom 0.84 -
hero-1920x1080 1920 1080 128 -0.12 0.04 1.15 1920 1080 bottom-left 0.4 -
LIST
