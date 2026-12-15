#!/bin/sh
# Renders the "hero" covers for Playgama (800x800, 1080x1920, 1920x1080) in Cycles: seen from above, the player flies
# up at the camera (big in the frame, wind streaks rushing past) out of the cannon below, on plain grass with nothing
# else on the ground; the player sharp, the cannon a little soft.
# Usage: BX=0 BZ=1.0 OUT=8 CX=-0.7 CY=1 CZ=0.2 DIST=4.3 LOOKF=0.3 FOV=60 TURN=0.45 ARMX=1.0 ARMZ=0.4 PITCH=-0.2 YAW=0.3 \
#          node scripts/cover/export.mjs <dir> hero
#        sh scripts/cover/make-hero.sh <dir>
# (BX/BZ tilt the barrel, OUT is how far the player is past the muzzle, CY/CX/CZ place the camera from the player:
# up, out to the barrel's side, along the line of flight; DIST is its distance, LOOKF aims it part way toward the
# cannon, ARMX/ARMZ/LEGS/PITCH/YAW/TURN pose the player, WIND is how many streaks to try.)
# Output: store/covers/blender/hero-*.png. Each line: name, render size, samples, shift x, shift y, lens factor,
# roll (degrees), final size, logo layout, logo width (share of w), logo centre height (share of h, or - for the bottom).
set -e
D="$1"
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
OUT=store/covers/blender
mkdir -p "$OUT"
# Focus on the player with a wide aperture; see-through wind streaks; a soft sun on matte grass.
export COVER_FOCUS=4.3 COVER_FSTOP=0.6 COVER_WIND=0.45 COVER_KEY=3.2 COVER_RIM=2.2 GLOW=0.1
while read -r name rw rh samples sx sy lens roll fw fh layout logo logoy; do
  COVER_ROLL="$roll" "$B" --background --factory-startup --python scripts/cover/render.py -- "$D/cover.glb" "$D/$name-raw.png" "$rw" "$rh" "$samples" "$sx" "$sy" "$lens" > "$D/$name.log" 2>&1
  if [ "$logoy" = "-" ]; then unset LOGO_Y; else export LOGO_Y="$logoy"; fi
  LOGO="$logo" python scripts/cover/compose.py "$D/$name-raw.png" "$OUT/$name.png" "$fw" "$fh" "$layout"
done <<'LIST'
hero-800x800 1600 1600 128 -0.06 -0.08 0.9 0 800 800 bottom-left 0.55 -
hero-1080x1920 1080 1920 128 -0.04 -0.1 0.62 45 1080 1920 bottom 0.84 -
hero-1920x1080 1920 1080 128 -0.02 -0.1 1.2 0 1920 1080 bottom-left 0.38 -
LIST
