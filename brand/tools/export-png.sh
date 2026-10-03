#!/usr/bin/env bash
#
# Marks -> brand/png/.
#
# SVG is the source of truth; these are convenience rasters for places that
# cannot take an SVG (npm README on some viewers, chat, social cards).
# Background stays transparent — the -light / -dark in the filename tells you
# which ground the baked colours were chosen for.
#
# Usage: brand/tools/export-png.sh [size ...]     (default: 512 128 32)

set -euo pipefail
cd "$(dirname "$0")/.."

command -v rsvg-convert >/dev/null || {
  echo "rsvg-convert not found (macOS: brew install librsvg)" >&2
  exit 1
}

OUT=png
# "${@:-512 128 32}" would bind the whole default string as one argument, so
# the fallback is spelled out.
if [ "$#" -eq 0 ]; then
  SIZES=(512 128 32)
else
  SIZES=("$@")
fi
# The selected system only: The Pane, its badge, and the reduced 16px form.
# The four rejected directions and the chip alternate were removed from brand/
# on purpose — their reasoning lives in README.md and they are not maintained.
MARKS=(mark-pane mark-pane-badge favicon-16)

# Variants rasterised for every mark. -ink is the video-stamp / print form:
# one ink, no violet. Note there is deliberately NO -dark ink raster: an
# -ink.svg resolves var(--odr-mark-ink) to its LIGHT fallback (#1e1e1e) under
# any plain rasteriser, because rsvg cannot honour a prefers-color-scheme media
# query. So -ink always bakes dark ink on a transparent ground, which is what a
# stamp on light video content wants. A dark-ground stamp needs a separate file
# with the dark ink baked in — a new decision, not this script's to make.
MARK_VARIANTS=(light dark ink)

mkdir -p "$OUT"
count=0
for mark in "${MARKS[@]}"; do
  for variant in "${MARK_VARIANTS[@]}"; do
    for size in "${SIZES[@]}"; do
      rsvg-convert -w "$size" -h "$size" "svg/$mark-$variant.svg" \
        -o "$OUT/$mark-$variant-$size.png"
      count=$((count + 1))
    done
  done
done

# Favicon set for the selected mark.
#
# Two different sources, on purpose — do not "fix" this by making them match:
#
#   16px        favicon-16, a simplified mark. The badge cannot hold 16px: its
#               1.9-unit divider and 1.8-unit list rows land at 0.95px and
#               0.90px there and antialias to a tint (measured knockout core
#               57% and 53%, versus 100% for the play), so the badge reads as a
#               violet lozenge with one triangle. favicon-16 widens the divider
#               to 4.0 units and drops the rows, and holds a true hole at 16px.
#
#   32px and up  the badge, which is the real identity at every size the badge
#               can actually reach. Its honest floor is 20px.
FAVICON_BIG=(512 180 48 32)
FAVICON_SMALL=(16)
fav=0
for variant in light dark; do
  for size in "${FAVICON_BIG[@]}"; do
    rsvg-convert -w "$size" -h "$size" "svg/mark-pane-badge-$variant.svg" \
      -o "$OUT/favicon-$variant-$size.png"
    fav=$((fav + 1))
  done
  for size in "${FAVICON_SMALL[@]}"; do
    rsvg-convert -w "$size" -h "$size" "svg/favicon-16-$variant.svg" \
      -o "$OUT/favicon-$variant-$size.png"
    fav=$((fav + 1))
  done
done

# Stamp set: the brand stamp rule calls for 20-28px. The badge is solid violet
# so it IS the stamp — these are the one-ink forms of it, for video titling and
# any ground where a violet tile would be a contrast gamble.
STAMP_SIZES=(20 24 28)
stamp=0
for size in "${STAMP_SIZES[@]}"; do
  rsvg-convert -w "$size" -h "$size" "svg/mark-pane-badge-ink.svg" \
    -o "$OUT/favicon-ink-$size.png"
  stamp=$((stamp + 1))
done

echo "$count png files -> $OUT/ (${MARK_VARIANTS[*]})"
echo "$fav favicon png files -> $OUT/ (16px from favicon-16, the rest from mark-pane-badge)"
echo "$stamp one-ink stamp png files -> $OUT/ (mark-pane-badge-ink, 20/24/28px)"