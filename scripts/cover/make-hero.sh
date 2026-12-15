#!/bin/sh
# Renders the "hero" covers for Playgama (800x800, 1080x1920, 1920x1080) in Cycles: the player shot high above the
# town, crouched mid-air with their hands on their lower back, the cannon small and soft far below, shot like a
# phone's portrait mode (the player sharp, everything else blurred).
# Usage: BX=0 BZ=0.75 CX=-0.2 CY=1.0 CZ=1.3 DIST=6 LOOKF=0.3 FOV=60 ARMX=1.0 ARMZ=-0.3 PITCH=-0.3 \
#          node scripts/cover/export.mjs <dir> hero
#        sh scripts/cover/make-hero.sh <dir>
# (BX/BZ tilt the barrel, OUT (14) is how high the player is, C*/DIST place the camera from the player, LOOKF aims it
# part way toward the cannon, ARMX/ARMZ/LEGS/PITCH/YAW pose the player.)
# Output: store/covers/blender/hero-*.png. Each line: name, render size, samples, shift x, shift y, lens factor,
# final size, logo layout, logo width (share of w), logo centre height (share of h, or - for the bottom).
set -e
D="$1"
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
OUT=store/covers/blender
mkdir -p "$OUT"
# Focus on the player (6 m away) with a very wide aperture for the portrait-mode blur; a softer sun on matte ground.
export COVER_FOCUS=6 COVER_FSTOP=0.25 COVER_KEY=3.2 COVER_RIM=2.2 GLOW=0.12
while read -r name rw rh samples sx sy lens fw fh layout logo logoy; do
  "$B" --background --factory-startup --python scripts/cover/render.py -- "$D/cover.glb" "$D/$name-raw.png" "$rw" "$rh" "$samples" "$sx" "$sy" "$lens" > "$D/$name.log" 2>&1
  if [ "$logoy" = "-" ]; then unset LOGO_Y; else export LOGO_Y="$logoy"; fi
  LOGO="$logo" python scripts/cover/compose.py "$D/$name-raw.png" "$OUT/$name.png" "$fw" "$fh" "$layout"
done <<'LIST'
hero-800x800 1600 1600 128 -0.12 0.04 0.86 800 800 bottom-left 0.55 -
hero-1080x1920 1080 1920 128 -0.06 0.0 0.58 1080 1920 bottom 0.84 -
hero-1920x1080 1920 1080 128 -0.12 0.06 1.0 1920 1080 bottom-left 0.38 -
LIST
