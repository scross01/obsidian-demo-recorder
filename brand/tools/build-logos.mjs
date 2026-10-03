#!/usr/bin/env node
/**
 * ODR logo geometry -> brand/svg/*.svg
 *
 * One source of truth for the selected marks: The Pane, its badge, and the
 * reduced 16px favicon. The rejected directions are not generated here any
 * more — see README.md for why they lost.
 *
 * Variants per mark:
 *   <id>-light.svg   baked for an Obsidian light ground (#ffffff)
 *   <id>-dark.svg    baked for an Obsidian dark ground  (#1e1e1e)
 *   <id>-ink.svg     one ink only, themed (video stamp / print / engraving)
 *   <id>-auto.svg    one file, prefers-color-scheme + CSS var overrides
 *
 * Run: node brand/tools/build-logos.mjs
 * All marks share a 32x32 grid so they optically align in a lockup.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'svg');

/* ------------------------------------------------------------------ *
 * Tokens — the violet is not invented here, it is lifted from
 * docs/DESIGN.md so the logo plugs into the existing one-accent system.
 * ------------------------------------------------------------------ */

const PALETTE = {
  light: { ink: '#1e1e1e', soft: '#5c5c5c', brand: '#7c3aed' },
  dark: { ink: '#dcddde', soft: '#9a9a9a', brand: '#a78bfa' },
};

/* ------------------------------------------------------------------ *
 * Geometry helpers
 * ------------------------------------------------------------------ */

const f = (n) => Number(n.toFixed(3));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]);
const unit = (v) => {
  const l = len(v);
  return [v[0] / l, v[1] / l];
};

/** Plain polygon path. */
function poly(pts) {
  return (
    pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('') + 'Z'
  );
}

/** Shoelace area. Positive means clockwise on screen in SVG's y-down space. */
function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/**
 * Polygon with rounded corners, radius r.
 *
 * Sweep flag comes from the polygon's winding, not from a per-corner cross
 * product: a per-corner test gets the sign backwards for a clockwise polygon
 * and the arcs bulge *outward* instead of cutting the corner — which on a play
 * triangle shows up as a spur at the apex.
 *
 * In SVG's y-down space a positive shoelace area is clockwise on screen, and a
 * clockwise outline needs sweep=1.
 */
function roundedPoly(pts, r) {
  if (r <= 0) return poly(pts);
  const n = pts.length;
  const clockwise = signedArea(pts) > 0;
  const sweep = clockwise ? 1 : 0;

  let d = '';
  for (let i = 0; i < n; i++) {
    const V = pts[i];
    const P = pts[(i - 1 + n) % n];
    const N = pts[(i + 1) % n];
    const a = unit(sub(P, V));
    const b = unit(sub(N, V));
    const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]));
    let t = r / Math.tan(Math.acos(dot) / 2);
    t = Math.min(t, len(sub(P, V)) / 2, len(sub(N, V)) / 2);
    const T1 = [V[0] + a[0] * t, V[1] + a[1] * t];
    const T2 = [V[0] + b[0] * t, V[1] + b[1] * t];
    d += `${i ? 'L' : 'M'}${f(T1[0])} ${f(T1[1])}`;
    d += `A${f(r)} ${f(r)} 0 0 ${sweep} ${f(T2[0])} ${f(T2[1])}`;
  }
  return d + 'Z';
}

/** Thin rectangle from P to Q, width w, butt caps — a facet seam. */
function seam(P, Q, w) {
  const u = unit(sub(Q, P));
  const n = [u[1] * (w / 2), -u[0] * (w / 2)];
  return poly([
    [P[0] + n[0], P[1] + n[1]],
    [Q[0] + n[0], Q[1] + n[1]],
    [Q[0] - n[0], Q[1] - n[1]],
    [P[0] - n[0], P[1] - n[1]],
  ]);
}

/**
 * The width a play triangle actually occupies once its corners are rounded.
 *
 * The apex corner arc BULGES OUTWARD past its own tangent points: its centre
 * sits d = r/sin(theta/2) behind the apex along the bisector, so the drawn
 * shape reaches apexX - d + r, which is further right than any coordinate in
 * the path data. Reading the path instead — the obvious approach, and what an
 * earlier version of this helper did — understates the width by ~0.45 units
 * and is why a "centred" play read ~0.44 units left of centre.
 *
 * Verified against rendered pixels at 1024px: predicted widths 6.973 (badge),
 * 6.634 (pane), 6.973 (chip), 7.551 (favicon-16) against measured 7.000,
 * 6.594, 6.938, 7.562 — agreement within about one pixel.
 *
 * @param w  base-to-apex width of the unrounded triangle
 * @param hh half-height (base runs from 16-hh to 16+hh)
 * @param r  corner radius
 */
function playRenderedWidth(w, hh, r) {
  const dot = (w * w - hh * hh) / (w * w + hh * hh);
  const theta = Math.acos(Math.max(-1, Math.min(1, dot)));
  const d = r / Math.sin(theta / 2);
  return w - d + r;
}

/**
 * A play triangle whose *rendered* bounding box is centred in [regionL, regionR].
 *
 * Base x is solved from the rendered width rather than typed in, so the centring
 * survives a change to w, hh, r, or the region width. Returns the point triple
 * for roundedPoly.
 *
 * Vertical placement is fixed at 16 +/- hh, which is the mark's optical centre.
 */
function centredPlay(regionL, regionR, w, hh, r = 1.0) {
  const renderedW = playRenderedWidth(w, hh, r);
  const baseX = (regionL + regionR) / 2 - renderedW / 2;
  return [
    [baseX, 16 - hh],
    [baseX + w, 16],
    [baseX, 16 + hh],
  ];
}

/** Rounded rectangle as a stroked path. */
function roundRect(x0, y0, x1, y1, r) {
  return (
    `M${f(x0 + r)} ${f(y0)}H${f(x1 - r)}` +
    `A${r} ${r} 0 0 1 ${f(x1)} ${f(y0 + r)}V${f(y1 - r)}` +
    `A${r} ${r} 0 0 1 ${f(x1 - r)} ${f(y1)}H${f(x0 + r)}` +
    `A${r} ${r} 0 0 1 ${f(x0)} ${f(y1 - r)}V${f(y0 + r)}` +
    `A${r} ${r} 0 0 1 ${f(x0 + r)} ${f(y0)}Z`
  );
}

/* ------------------------------------------------------------------ *
 * Direction 05 — "The Pane"  ·  SELECTED
 *
 * Built for the actual audience: a plugin developer recording the
 * workspace their plugin lives in. What they capture is not a note, it is
 * panes — a sidebar, a modal, a popover. So the mark is Obsidian's own
 * split-pane layout with a play in the editor half.
 *
 * A screen is not a camera, so this stays inside the no-clapperboard rule.
 * ------------------------------------------------------------------ */

const PANE = { x0: 2.5, y0: 5, x1: 29.5, y1: 27, r: 3.2, sw: 1.8 };
const PANE_DIV = 12.6; // sidebar | editor
const PANE_LINES = [
  // [y, x0, x1] — three hairlines of "content" in the sidebar pane, at a
  // 4.0-unit pitch. The middle row sits ON the pane's vertical centre
  // (y=16, which is also the play's axis), so the stack is centred rather
  // than two rows floating either side of an empty middle.
  [12.0, 5.6, 9.9],
  [16.0, 5.6, 9.9],
  [20.0, 5.6, 9.9],
];

function pane() {
  const { x0, y0, x1, y1, r, sw } = PANE;
  const frame = roundRect(x0, y0, x1, y1, r);
  const lines = PANE_LINES.map(
    ([y, lx0, lx1]) =>
      `<path class="brand-s" d="M${lx0} ${y}H${lx1}" stroke-width="1.4"/>`,
  ).join('\n    ');

  // Play centred in the editor pane. The x position is SOLVED, not typed in:
  // centredPlay accounts for the rounded apex bulging past the path's own
  // coordinates, so the drawn shape is centred rather than ~0.44u left of it.
  const play = roundedPoly(
    centredPlay(PANE_DIV + sw / 2, x1 - sw / 2, 7.2, 5.6, 0.9),
    0.9,
  );

  return `  <g fill="none" stroke-linecap="butt" stroke-linejoin="round">
    <path class="brand-s" d="${frame}" stroke-width="${sw}"/>
    <path class="brand-s" d="M${f(PANE_DIV)} ${y0}V${y1}" stroke-width="${sw}"/>
    ${lines}
  </g>
  <path class="brand" d="${play}"/>`;
}

/* ------------------------------------------------------------------ *
 * The badge — The Pane's small-size and tile form
 *
 * The Pane is a landscape mark (27x22 in a 32 box) built from hairlines, so
 * it has two problems a scaled-down copy cannot solve: at 16px the strokes
 * fall under a pixel, and a 1.7:1 silhouette wastes a square favicon tile.
 *
 * The badge solves both by inverting: a violet rounded square with the pane's
 * structure *cut out* of it. The tile supplies the silhouette and the contrast
 * at 16px; the knocked-out divider and play keep the identity. One asset then
 * serves favicon, app icon, avatar, and the corner stamp burned into video.
 *
 * v2, after review of v1. Three faults, three fixes:
 *  - v1 was off centre: the play sat left of its pane's midpoint because the
 *    pane was placed by eye. Every element is now centred on its own region
 *    and the margins are equal by construction.
 *  - v1 read as a face in profile: two short stubs at mid-height beside a
 *    right-pointing triangle are an eye and a mouth. The bars are now long
 *    enough to read as list rows spanning the pane, not as features.
 *  - v1's r=7.5 tile was generic app-icon rounding. Tightened to 6.8.
 * ------------------------------------------------------------------ */

const BADGE = { x: 0.5, y: 0.5, size: 31, r: 6.8 };
const BADGE_DIV = 11.8; // splits the tile into 11.3 / 19.7 columns

function paneBadge() {
  const tile = roundRect(
    BADGE.x,
    BADGE.y,
    BADGE.x + BADGE.size,
    BADGE.y + BADGE.size,
    BADGE.r,
  );
  // Full-height: the tile reads as two blocks of a split workspace rather
  // than one square with a stick in it.
  const div = seam([BADGE_DIV, BADGE.y], [BADGE_DIV, BADGE.y + BADGE.size], 1.9);

  // List rows spanning the sidebar pane: 3.2 -> 8.8, centred on x=6.0, which
  // is the centre of the left column (0.5 -> 10.85). Three rows at a
  // 3.6-unit pitch with the middle one ON the tile's centre (y=16), so the
  // stack is centred vertically like the mark's is.
  const rows = [
    seam([3.2, 12.4], [8.8, 12.4], 1.8),
    seam([3.2, 16.0], [8.8, 16.0], 1.8),
    seam([3.2, 19.6], [8.8, 19.6], 1.8),
  ];

  // Centred on the editor column (right of the divider, to the tile edge).
  // Solved via centredPlay rather than hand-placed: the rounded apex reaches
  // ~0.83u further right than its path coordinate, so a hand-centred polygon
  // renders visibly left of the column's midpoint.
  const divHalf = 1.9 / 2;
  const play = roundedPoly(
    centredPlay(BADGE_DIV + divHalf, BADGE.x + BADGE.size, 7.8, 5.1, 1.0),
    1.0,
  );

  const d = [tile, div, ...rows, play].join('');
  return `  <path class="brand" fill-rule="evenodd" d="${d}"/>`;
}

/* ------------------------------------------------------------------ *
 * favicon-16 — a simplified mark for the 16px slot
 *
 * The badge cannot serve 16px, and the reason is measurable rather than a
 * matter of taste. On a 32-unit grid one device pixel at 16px is 2 grid units,
 * so the badge's divider (1.9 units) and its three list rows (1.8 units thick)
 * land at 0.95px and 0.90px and antialias away: measured knockout core opacity
 * is 57% and 53% (worst row), versus 100% for the play. At 16px the badge
 * reads as a violet lozenge with one triangle.
 *
 * This mark is the honest answer. Same tile, same identity, two changes:
 *  - the divider is widened to 3.0 units so it holds a solid core at 16px;
 *  - the list rows are dropped, because they are the features that fail and
 *    removing them is what buys the divider the width it needs.
 *
 * The trade is deliberate and stated in the README: at 16px the favicon shows
 * a divider and a play, not a full sidebar. That is a better 16px icon than a
 * complete badge that renders as a smudge.
 * ------------------------------------------------------------------ */

// divWidth is 4.0, not the 3.0 that "looks like enough". At 16px one pixel is
// 2 grid units, so a 3.0-wide knockout spans 5.15-6.65px: pixel column 5 is
// 85% covered and column 6 is 65%, and neither is a true hole — the divider
// renders as a 217/255 tint. At 4.0 it spans 4.90-6.90px and column 5 is fully
// covered, which is what a hole means. Measured, not guessed; if you change
// divCentre or divWidth, re-run the 16px check rather than assuming.
const FAVICON16 = { divCentre: 11.8, divWidth: 4.0, playW: 8.4, playHH: 5.4, r: 1.0 };

function favicon16() {
  const { x, y, size, r } = BADGE;
  const tile = roundRect(x, y, x + size, y + size, r);

  const half = FAVICON16.divWidth / 2;
  const div = seam(
    [FAVICON16.divCentre, y],
    [FAVICON16.divCentre, y + size],
    FAVICON16.divWidth,
  );

  // Region right of the widened divider, so the play centres against the edge
  // that is actually drawn rather than the badge's narrower one.
  const regionL = FAVICON16.divCentre + half;
  const regionR = x + size;
  const play = roundedPoly(
    centredPlay(regionL, regionR, FAVICON16.playW, FAVICON16.playHH, FAVICON16.r),
    FAVICON16.r,
  );

  const d = [tile, div, play].join('');
  return `  <path class="brand" fill-rule="evenodd" d="${d}"/>`;
}

/* ------------------------------------------------------------------ *
 * Emit
 * ------------------------------------------------------------------ */

// The selected system only: The Pane, its badge, and the reduced 16px form.
// The four rejected directions and the chip alternate were removed from this
// folder on purpose — the reasoning lives in README.md §Alternatives, and the
// assets are not maintained. Add a mark back here only with a reason.
const MARKS = [
  {
    id: 'mark-pane',
    label: 'Obsidian Demo Recorder — workspace pane mark',
    build: pane,
  },
  {
    id: 'mark-pane-badge',
    label: 'Obsidian Demo Recorder — pane badge, favicon and stamp',
    build: paneBadge,
  },
  {
    // A reduced form of the selected badge, for the one size the badge cannot
    // reach. Registered here so it gets every colourway variant like the rest.
    id: 'favicon-16',
    label: 'Obsidian Demo Recorder — simplified 16px favicon mark',
    build: favicon16,
  },
];

function sheet(c) {
  return [
    `.ink{fill:${c.ink}}`,
    `.soft{fill:${c.soft}}`,
    `.brand{fill:${c.brand}}`,
    `.ink-s{stroke:${c.ink}}`,
    `.brand-s{stroke:${c.brand}}`,
  ].join('');
}

function doc(label, css, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" role="img" aria-label="${label}">
  <title>${label}</title>
  <style>
  ${css}
  </style>
${body}
</svg>
`;
}

const VARIANTS = [
  { suffix: 'light', css: sheet(PALETTE.light) },
  { suffix: 'dark', css: sheet(PALETTE.dark) },
  {
    // One ink, still themed: print, engraving, docs chrome, and any place a
    // second colour would be decoration. Follows the scheme like -auto does.
    suffix: 'ink',
    css: `${sheet({
      ink: 'var(--odr-mark-ink, #1e1e1e)',
      soft: 'var(--odr-mark-ink, #1e1e1e)',
      brand: 'var(--odr-mark-ink, #1e1e1e)',
    })}
  @media (prefers-color-scheme:dark){
    ${sheet({
      ink: 'var(--odr-mark-ink, #dcddde)',
      soft: 'var(--odr-mark-ink, #dcddde)',
      brand: 'var(--odr-mark-ink, #dcddde)',
    })}
  }`,
  },
  {
    // Single file that follows the reader's scheme, overridable by the host.
    suffix: 'auto',
    css: `${sheet({
      ink: 'var(--odr-mark-ink, #1e1e1e)',
      soft: 'var(--odr-mark-soft, #5c5c5c)',
      brand: 'var(--odr-mark-violet, #7c3aed)',
    })}
  @media (prefers-color-scheme:dark){
    ${sheet({
      ink: 'var(--odr-mark-ink, #dcddde)',
      soft: 'var(--odr-mark-soft, #9a9a9a)',
      brand: 'var(--odr-mark-violet, #a78bfa)',
    })}
  }`,
  },
];

mkdirSync(OUT, { recursive: true });
let written = 0;
for (const mark of MARKS) {
  const body = mark.build();
  for (const v of VARIANTS) {
    const file = join(OUT, `${mark.id}-${v.suffix}.svg`);
    writeFileSync(file, doc(mark.label, v.css, body));
    written++;
  }
}
console.log(`${written} svg files -> ${OUT}`);