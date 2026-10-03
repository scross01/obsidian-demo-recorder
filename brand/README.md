# Obsidian Demo Recorder — logo

**Direction 05 · The Pane, colorway A. Selected 2026-10-02.**

This folder holds the **selected system only**: the mark, the badge, the 16px
favicon, and their exports. The four directions that lost, the chip alternate
and colorway B were removed — their reasoning is in §3 below and in
`preview.html` §03, as writing rather than as files. The reason is blunt: a
folder that still renders the rejected marks is a folder that eventually ships
one by accident, and nobody should maintain five marks' geometry to ship three.
`preview.html` is the sheet; everything else is source and exports.

![The Pane and its badge, on light and dark grounds](png/logo.png)

## The selected system

| Role | Asset | Notes |
| --- | --- | --- |
| Primary mark | `svg/mark-pane-{light,dark,auto,ink}.svg` | Obsidian's split workspace, play in the editor half |
| Icon / favicon / stamp | `svg/mark-pane-badge-{light,dark,auto,ink}.svg` | **chosen** — violet tile, structure cut out of it |
| Icon at 16px | `svg/favicon-16-{light,dark,auto,ink}.svg` | simplified — divider widened, list rows dropped |
| Rasters | `png/mark-pane-*.png`, `png/favicon-*.png` | transparent; `-light` / `-dark` = the ground they were baked for |
| Terminal signature | [`ascii.md`](ascii.md) | `≡\|▶`, or the badge in three rounded box-drawing lines |

**Colorway A** — the system violet already in `docs/DESIGN.md`: `#7c3aed` on a
light ground, `#a78bfa` on a dark one. Measured 5.70:1 and 6.13:1, both AA.

### What it is

> The deterministic demo recorder for Obsidian plugin developers and content
> creators.

## Naming

| Form | Use |
| --- | --- |
| **Demo Recorder for Obsidian** | the **primary name** — prose, hero, page titles, video cards |
| Obsidian Demo Recorder | acceptable shorthand; the wordmark's own wording |
| `obsidian-demo-recorder` | the package and the full CLI command. Never changed. |
| `odr` | CLI shortcut only |
| ~~ODR~~ | **retired.** Never as a brand name, an initialism, a monogram, or a channel name. |

The wordmark is set in two colours, and the split is load-bearing:

```
Obsidian   Demo Recorder
 plain      brand violet
```

Leading with the violet half puts the product name first and leaves "Obsidian"
in the text colour. A lockup where "Obsidian" carries the accent reads as an
official Obsidian project — and it is not one. This is the one place the accent
colour does structural work rather than decorative work, which is why it
survives the one-accent rule: still one hue, still text scale.

**Type:** Inter 600, `-0.015em`, 15px in the docs header, 9px gap to the mark.
Carried over from the Wikilink Play lockup, which is where the colour split
came from.

## In the docs site

Implemented. The header lockup lives in
`docs/.vitepress/theme/index.ts` via the `nav-bar-content-before` slot; the
stock `themeConfig.logo` pair is hidden in `custom.css`. The mark is **inlined,
not an `<img>`** — the standalone asset follows `prefers-color-scheme` while the
site follows its own appearance toggle, so an `<img>` would put the dark violet
on the dark bar (2.93:1) for anyone whose OS scheme and site theme disagree. The
favicon is the badge in `docs/public/`, where the media query is the correct
behaviour because a favicon follows the browser.

This also fixed a live bug: `docs/public/` did not exist, so the previously
configured `/logo.svg` and favicon both 404'd.

### Why the badge exists

The Pane is a landscape mark (27×22 units) built from hairlines, and that breaks
favicon usage in two ways at once: at 16px the strokes fall under a pixel, and a
1.7:1 silhouette wastes a square tile. The badge inverts the mark — a violet
rounded square with the divider, list rows and play knocked out — so the tile
supplies the silhouette and the contrast while the knockout keeps the identity.
The badge then serves favicon, app icon, avatar, and the corner stamp burned
into video at every size it can actually reach.

**The badge does not reach 16px**, and the reason is measured rather than
eyeballed. On a 32-unit grid one device pixel at 16px is two grid units, so the
badge's divider (1.9 units) and its three list rows (1.8 units thick) land at
0.95px and 0.90px and antialias away. Measured knockout core opacity — 255 being
a true hole rather than a tint; the rows column is the **worst** of the three:

| Size | divider | list rows (worst) | play |
| --- | --- | --- | --- |
| 16px | 146/255 (57%) | 119/255 (47%) | 255/255 |
| 20px | 247/255 (97%) | 136/255 (53%) | 255/255 |
| 24px | 220/255 (86%) | 170/255 (67%) | 255/255 |

The worst row is always the **middle** one, and that is the centring, not the
row count: it sits on y=16, which lands on a pixel boundary at every size where
16 grid units map to a whole pixel, so its 1.8 units split evenly across two
pixels instead of filling one. The outer rows hold 255/255 at 24px. Total
knocked-out area is identical either way — the middle row is softer, not
thinner.

So at 16px the badge reads as a violet lozenge with one legible triangle: the
tile survives, the identity does not.

`favicon-16` is the separate, purpose-built answer to that one size. Same tile,
same divider position, same play — with the divider widened to 4.0 units and the
list rows dropped. Dropping them is what buys the divider the width it needs to
hold a solid core at 16px; it is also the trade, stated plainly: **at 16px the
favicon shows a divider and a play, not a full sidebar.** Verified at 255/255
core for the divider and the play, at 16, 20, 24 and 32px.

The 4.0-unit width is not a round guess. At 3.0 units the knockout spans
5.15–6.65px at 16px: pixel column 5 is 85% covered and column 6 is 65%, and
neither is a hole, so the divider renders as a 217/255 tint. At 4.0 it spans
4.90–6.90px and column 5 is fully covered. Re-run that check if you change
`divCentre` or `divWidth` in `build-logos.mjs`.

Minimum sizes: **24px** for the mark, **20px** for the badge (divider 97% and
play 100% there), and **24px** for the badge anywhere the list rows need to read.
The 16px slot is `favicon-16`.

### Badge v2, after review

v1 was off centre — the play sat left of its pane's midpoint because the pane
was placed by eye — and it read as a face in profile, since two short stubs at
mid-height beside a right-pointing triangle are an eye and a mouth. v2 fixed the
face, the rows, the divider and the radius: the list rows are now long enough to
read as rows spanning the sidebar rather than as features, the play is larger, the
divider spans the full tile so it reads as two blocks, and the tile's radius came
down from 7.5 to 6.8.

**v1 is not in this folder.** Its geometry was replaced rather than kept, so it
cannot be regenerated, and the comparison sheet that used to show it
(`png/badge-compare.png`) has been removed along with the other unselected
artefacts. Reconstructing a "before" image from this paragraph would be a
fabricated render that a reader would reasonably take for a real one — so the
comparison is written here instead, and `png/logo.png` remains the image of the
badge that actually ships.

**The play's centring took a second pass, because v2's was not actually
fixed.** It reduced the offset but left the play measurably left of its region.
The cause is worth recording, because it is invisible in the path data: a
play's rounded apex arc **bulges outward past its own tangent points**, so the
shape is drawn further right than any coordinate in the file. Reading the path
to check centring understates the rendered width by ~0.45 units — enough to
place a "centred" triangle half a unit left of centre while the numbers in the
file look perfectly balanced.

All four pane-family plays — badge, mark, and the 16px form — derive their x
position from the region's centre via `centredPlay()` in `build-logos.mjs`,
which solves for the *rendered* width rather than the nominal one. Measured from
rendered pixels at 1024px, every play is centred to within **0.012 units**, and
vertical placement is unchanged at exactly 16.0. If you re-place one of these by
hand, check it by rendering — not by reading the coordinates.

**The alternate that was dropped — the chip.** The review offered two ways
forward: rebalance the `= | >` shapes, or incorporate the mark's outline into the
badge. v2 is the first; the chip was the second, and it was a different idea
rather than a tweak — the window outline survives, the tile becomes an open
frame, and the icon sits on a transparent ground. It read better on a light
surface where a solid tile feels heavy, but an outline has thin strokes, so it
floored at **24px** where the badge holds 16px, and at 16px it degenerated into a
ring with a play. Maintaining two icons for that trade was not worth it: the
favicon is the filled badge, and the chip's assets were removed (§3).

---

## 1. The audience has two sides

The target is an Obsidian **plugin developer** shipping demos of their own
plugin, plus Obsidian **creators** recording training and workflow videos. That
is not one audience — it is two facing each other, and it decides most of the
identity.

| | Who | What the mark must do |
| --- | --- | --- |
| **Author-facing** | the plugin developer, on npm / GitHub README / docs | say "developer tool", earn the install. They judge competence before they run anything. |
| **Viewer-facing** | the plugin's users, in the finished video | legible in about two seconds on a title card, then get out of the way. They will never see the README. |

**The rule that follows:** author-facing surfaces can be as technical as they
like. Anything burned into video uses the one-ink mark, never the violet,
because it sits on top of content nobody chose.

## 2. What changed in the symbol

A plugin developer is not recording notes. They are recording a modal, a
popover, a sidebar, a command palette — *the software surface their plugin
adds*. So the symbol content moves from "notes and links" to "the surface being
captured, and the moment of the take". That is why **The Pane** (05) is new in
this round.

Unchanged: the three exclusions (no camera, no clapperboard, no gradient or
glow), the palette lifted from `docs/DESIGN.md`, Obsidian's own grounds, and the
obligation to answer all three words in the name — Obsidian, Demo, Recorder.

**The fork worth deciding deliberately:** a mark can reassure the developer
(*the deterministic demo recorder I trust*) or reassure the ecosystem (*the
Obsidian-native demo recorder*), and pushing both at once is how logos end up
saying nothing. 03–04 lean developer, 05–06 lean ecosystem. Mixing is allowed —
a technical mark on npm and a warmer one on video output is a legitimate
answer — but it has to be a decision, not an accident.

---

## 3. The directions

Six candidates were designed, rendered and compared. **Only 05 ships.** The
other five are written up here rather than kept as files: the SVGs and rasters
for the rejected marks, the chip alternate and the `deep-*` colorway were
deleted, so nothing in this folder can be shipped by accident and nobody has to
keep five marks' geometry maintained for three of them. Reconsidering one is new
work, not a file to revive.

### 05 — The Pane (`mark-pane`) — **SELECTED**

Obsidian's own split-workspace layout: a rounded frame, a sidebar with two
hairlines of content, a divider, and a play sitting in the editor half. A
screen is not a camera, so it stays clean of the clapperboard rule while still
saying *we record software*.

Chosen because it is the only mark that depicts the thing a plugin developer
actually captures — a pane, a modal, a popover — while staying monoline, grid-
derived and calm enough to sit next to their README prose. It reads as
Obsidian-native to a viewer who has the app open and as a tool to a developer
who does not, which is the one property the other four could not manage.

* **Breaks:** four elements makes it the busiest of the five; 24px is its floor,
  not 16px. At small sizes it can read as a generic UI wireframe, and the
  split-pane shape is close to other tools' chrome. Both are answered by the
  badge rather than by thinning the mark.

### 03 — The Prompt — best fit for the author

`> _` drawn as geometry. The chevron is the shell prompt, the script you wrote;
the violet bar is the caret, the moment the take happens. Square ends, mono
rhythm, no brackets, no glyphs. It is the identity that says *tool* before
anyone reads a word, and the mono wordmark matches how the package is actually
installed.

* **Why it lost:** nothing about it says Obsidian. A terminal-type title card
  reads as "developer content", which may be exactly right or may date the
  video — and a plugin's own users would never place it.

### 04 — The Cut — best favicon and video stamp

Obsidian is volcanic glass, and volcanic glass is *knapped*, not machined. A
deliberately off-axis shard — no opposite sides parallel — with the play carved
out of the table facet, and two hairline seams making it read as three planes of
stone rather than a solid badge. Solid, so it was the only direction that
survives a 16px favicon *and* the only one that survives being stamped over
moving footage.

* **Why it lost:** at 16px the seams close up and it becomes a plain shard with
  a hole, and it is the least "tool-like" of the five — closer to consumer than
  developer. Its small-size performance is why `favicon-16` and the badge are
  built the way they are.

### 06 — Wikilink Play — best for viewer-facing output

`[[` and `]]` opened around a play triangle — Obsidian's own link glyph. The
warmest and most instantly legible of the five, and the strongest direction
when the audience was note-takers.

* **Why it lost:** for plugin developers brackets say *notes* rather than
  *plugin*. It also carries a 1.6:1 silhouette, so horizontal lockups only;
  below 32px a bracket pair collapses into one slab and the compact variant
  floored at 24px.

### 07 — ODR monogram — **retired**

`ODR` at display weight with the play triangle in the counter of the `O`. Built
for the "what goes in the corner?" question, and it answered it — but the
decision to drop ODR as a shorthand retires it. An initialism lockup also pulls
against the name hierarchy: the product is *Demo Recorder for Obsidian*, and a
three-letter badge reintroduces exactly the compression that was dropped.
The badge covers the same job.

### The chip — the badge's alternate

The second way the review offered to fix the badge: keep the mark's *outline*
instead of filling it, so the window survives, the tile becomes an open frame,
and the icon breathes on a transparent ground. It read better on a light surface
where a solid tile feels heavy. It floored at 24px, though — an outline has thin
strokes — and at 16px it degenerated into a ring with a play, where the filled
badge still holds. Two icons for that trade was not worth the maintenance.

---

## 4. Colour — measured, not eyeballed

WCAG 2.1 ratios against Obsidian's real grounds. The last two rows are the two
mistakes a single-violet logo always makes; the first three are the reason each
mark ships as four files rather than one.

| Colorway | On `#ffffff` | | On `#1e1e1e` | |
| --- | --- | --- | --- | --- |
| **A · system violet** | `#7c3aed` | **5.70:1** ✅ | `#a78bfa` | **6.13:1** ✅ |
| B · deep violet | `#6d28d9` | **7.10:1** ✅ | `#8b5cf6` | 3.94:1 — graphics only |
| C · one ink | `#1e1e1e` | **16.67:1** ✅ | `#dcddde` | **12.26:1** ✅ |
| Trap · dark violet on white | `#a78bfa` | ❌ 2.72:1 | — | — |
| Trap · light violet on dark | — | — | `#7c3aed` | ❌ 2.93:1 |

**Colorway A is the selection** — the only row that passes AA on both grounds
without a caveat. The values come from `docs/DESIGN.md`, and this audience lives
inside Obsidian, which is itself a reason to keep its accent. Colorway B is kept
in this table because its numbers are *why* it lost (3.94:1 on dark is graphics
only), and no `deep-*` files are generated any more; colorway C is not a rival at
all, it is the one-ink form the stamp rule depends on.

### The stamp rule

A mark burned into video sits on unpredictable content. **Never the violet over
footage** as a bare mark — it is a contrast gamble. Use the badge
(`mark-pane-badge-ink` equivalent: the badge is already a solid violet tile, so
it *is* the stamp) at 20–28px — never the 16px `favicon-16`, which drops the
rows the stamp is meant to show — bottom-right, 24px inset, 85% opacity, optional
1px dark scrim behind it. `preview.html` §06 shows the failure case on a
simulated three-band frame.

The raster set for this is `png/favicon-ink-{20,24,28}.png` — the one-ink form
of the badge at exactly the sizes the rule names. Note it is dark ink
(`#1e1e1e`) on a transparent ground: a rasteriser cannot honour a
`prefers-color-scheme` media query, so `-ink.svg` always bakes its light
fallback. That is right for light video content, and it means the violet tile
should *not* be used as the stamp on a light ground — the ink form is the one
that survives.

---

## 5. Files

```
brand/
  preview.html                     the selected system — start here
  README.md                        this file
  tools/build-logos.mjs            geometry source; emits every SVG
  tools/export-png.sh              marks -> png/ + the badge favicon set
  svg/mark-pane-<variant>.svg      the mark, 4 variants
  svg/mark-pane-badge-<variant>.svg      the icon / favicon / stamp
  svg/favicon-16-<variant>.svg     reduced form, the 16px slot
  png/<mark>-<variant>-<size>.png  transparent rasters, 32/128/512 in
                                 light, dark AND ink
  png/favicon-<variant>-<size>.png 16/32/48/180/512, both grounds; 16px is
                                 favicon-16, the rest are mark-pane-badge
  png/favicon-ink-<size>.png  20/24/28 — the one-ink video stamp
  png/logo.png              the image at the top — see below
  ascii.md                  the mark as terminal glyphs
```

Regenerate after any geometry change:

```bash
node brand/tools/build-logos.mjs     # svg/
brand/tools/export-png.sh            # png/ + favicon set (16px from favicon-16)
```

Both steps are required after any geometry change. `brand/png/logo.png` is
**not** produced by either one — it is a hand-composed sheet, which is how it
came to be stale once already (it still showed the pre-v2 badge while the
section above it described four fixes it did not contain). If you change the
badge's geometry, recompose it by hand or treat that as a known gap.

### The four variants

| Variant | Use |
| --- | --- |
| `-light.svg` | light ground, colours baked |
| `-dark.svg` | dark ground, colours baked |
| `-ink.svg` | one ink, still themed — **the video stamp variant** |
| `-auto.svg` | one file that follows `prefers-color-scheme`, overridable |

Colorway B (`-deep-light` / `-deep-dark`) was generated up to 2026-10-03 and is
not any more — see §4 for why it lost. Its row stays in the colour table as the
record of the measurement.

### CSS variables

`-auto.svg` and `-ink.svg` read two custom properties, falling back to Obsidian's
own palette:

```css
--odr-mark-violet   /* #7c3aed light · #a78bfa dark */
--odr-mark-ink      /* #1e1e1e light · #dcddde dark */
--odr-mark-soft     /* #5c5c5c light · #9a9a9a dark */
```

The docs site already has equivalent tokens, so wiring a mark into
`docs/.vitepress/theme/custom.css` is a variable assignment, not a rebuild.

---

## 6. Production notes

- **Marks are pure geometry on a 32×32 grid.** No `<text>`, so they need no font
  and work as a favicon, an `<img>`, or a Figma paste.
- **Wordmarks are live text** in the preview, in the project's Inter and
  JetBrains Mono. The chosen lockup still needs outlining to paths at production
  time so it stops depending on a font being installed.
- **Clear space:** half the mark's height on every side, nothing inside it. For
  the badge, a quarter of the tile.
- **Minimum size:** 24px for `mark-pane`, 20px for `mark-pane-badge`; at 16px
  use `favicon-16`.
- **Unrelated thing found on the way:** `docs/.vitepress/theme/custom.css`
  declares Inter and JetBrains Mono but nothing loads them, so the site is
  currently rendering in system fonts. Left alone — out of scope for a logo
  round, but worth a separate look.

## 7. Still open

Settled: **The Pane**, colorway A, badge for the icon, the naming, and the
header lockup (mark + wordmark, live in the docs nav). The `odr` CLI shortcut
is declared and works. Two things remain, neither blocking:

1. **The ASCII mark in the CLI** — the header lockup shipped on 2026-10-03:
   `doctor`, `--help` and the `editor` launch open with the 3-line box form,
   implemented in `src/brand.ts`, which is now the source of truth for the
   colour codes and layout. The placement question is still open for the
   remaining surfaces: the inline `≡|▶` remains the right default for output
   embedded in running text, because the CLI cannot know what font is on the
   other end. The four candidates, the Unicode caveats, and the 256/16-colour
   palette guidance (measured, with the two 16-colour traps) are in
   [`ascii.md`](ascii.md).

2. **Wordmark weight** — Inter 600 at `-0.015em` is what the sheet shows and
   what the live docs nav renders. 500 and 700 remain on the table; changing it
   is a one-line edit to the lockup CSS.

Plus the outline-to-paths pass, deferred to non-web surfaces (video title
cards, README, social). The docs header stays live text on purpose — it is
selectable and accessible there.

Two unrelated notes, left in place deliberately:

- `docs/.vitepress/theme/custom.css` declares Inter and JetBrains Mono but
  nothing loads them, so the site currently renders in system fonts. The
  wordmark inherits `--vp-font-family-base` and will pick up Inter if it is
  ever loaded. Out of scope for the logo work; worth a separate look.
- The project name is `obsidian-demo-recorder` and is never changed. `odr` is
  a CLI shortcut only, declared in `package.json` `bin` alongside the long
  name; `src/cli.ts` matches the entry by basename so it works for a global
  `npm link` and a local `node_modules/.bin` install alike.
