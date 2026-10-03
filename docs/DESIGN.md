---
name: Demo Recorder Docs
description: VitePress documentation site for obsidian-demo-recorder — an obsidian.md-rooted reading surface.
colors:
  bg: "#0F0F0F"
  bg-alt: "#0A0A0A"
  bg-elv: "#1F1F1F"
  bg-soft: "#262626"
  text-primary: "#dadada"
  text-secondary: "#b3b3b3"
  text-faint: "#7d7d7d"
  divider: "#262626"
  brand-1: "#a78bfa"
  brand-2: "#8b5cf6"
  brand-3: "#7c3aed"
  brand-soft: "rgba(167, 139, 250, 0.14)"
  brand-glow: "rgba(167, 139, 250, 0.08)"
  semantic-green: "#44cf6e"
  semantic-yellow: "#e0de71"
  semantic-red: "#fb464c"
  callout-danger: "#ff7a7d"
  semantic-blue: "#027aff"
  semantic-blue-text: "#2794ff"
  light-bg: "#ffffff"
  light-bg-alt: "#fafafa"
  light-bg-elv: "#f4f4f6"
  light-bg-soft: "#ececef"
  light-text-1: "#1d1d20"
  light-text-2: "#4e4e54"
  light-text-faint: "#6b6e75"
  light-brand-2: "#6d28d9"
  light-callout-warning: "#7a5600"
  light-callout-danger: "#b42318"
  light-callout-info: "#0b57d0"
typography:
  display:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
    fontWeight: 700
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.7
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 600
  badge:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
  mono:
    fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', Consolas, 'Liberation Mono', Menlo, monospace"
    fontSize: "0.875em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  pill: "20px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.brand-3}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 24px"
  button-primary-hover:
    backgroundColor: "{colors.brand-2}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 24px"
  inline-code:
    backgroundColor: "{colors.bg-soft}"
    textColor: "{colors.text-primary}"
    typography: "{typography.mono}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  feature-card:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.xl}"
    padding: "24px"
  badge:
    backgroundColor: "{colors.brand-soft}"
    textColor: "{colors.brand-1}"
    typography: "{typography.badge}"
    rounded: "{rounded.md}"
    padding: "2px 8px"
---

# Design System: Demo Recorder Docs

> **Surface: the VitePress documentation site (`docs/`).** This file is the design authority for the docs site only. The root [`DESIGN.md`](../DESIGN.md) owns the shared Obsidian roots and the in-video chrome surface — load it when work touches the recording chrome or the project's foundational tokens. This file is **excluded from the published site** via `srcExclude: ['DESIGN.md']` in `docs/.vitepress/config.ts`; it is a working authority for agents and authors, never a page readers see.

## Overview

**Creative North Star: "The Native Glass"** (inherited from the root [`DESIGN.md`](../DESIGN.md))

The docs site is the reading room of the same world the recordings live in: obsidian.md's near-black surfaces, neutral gray text, and a single violet accent — re-rooted from the incumbent Catppuccin Mocha palette to the Obsidian palette so the site, the marketing of Obsidian itself, and every recorded demo speak one language. The structure stays VitePress-default (nav, sidebar, content column); the skin is Obsidian: `#0F0F0F` ground, `#dadada` ink, `#a78bfa` links, `1px` divider borders instead of shadows, and callouts that mirror Obsidian's own tinted callouts.

Typography is Inter for everything readable — the same family as Obsidian's interface — with JetBrains Mono for code. Density is comfortable and documentation-shaped: generous line height (1.7), a single content column, hairline structure. The violet never becomes a wall; it marks links, the active state, the one brand button, and the hero word.

**Key Characteristics:**

- Obsidian palette end to end; Catppuccin values are retired drift
- Flat surfaces separated by `1px` dividers — no resting shadows
- Inter + JetBrains Mono; hero weight 700, tracking `-0.02em`
- One accent family (violet `#a78bfa → #7c3aed`); semantics from Obsidian's own hues
- Callouts carry a 10% same-hue tint with a colored title — Obsidian's default callout model (no left bar: the app's `--callout-border-width` is `0px`)
- VitePress skeleton untouched: nav `64px`, sidebar `272px`, content column

## Colors

One palette, borrowed from obsidian.md and Obsidian's own semantic hues — the site's structure is gray, its meaning is violet.

### Primary

- **Accent Violet** (`#a78bfa`): hero word (`--vp-c-brand-1`), links, active nav/sidebar states, focus. The site's only brand hue.
- **Accent Strong** (`#7c3aed`): primary button ground (`--vp-c-brand-3`) — the one filled violet surface in the system.
- **Accent Hover** (`#8b5cf6`): button hover (`--vp-c-brand-2`); same 150ms family as the root system.

### Secondary (semantic)

Obsidian's own syntax/semantic hues, used only where docs signal meaning — badges, callout tints, inline states:

- **Green** (`#44cf6e`): success / tip callouts and badges.
- **Yellow** (`#e0de71`): warning callouts and badges.
- **Red:** `#ff7a7d` — danger callout *label* in dark (the AA step: 5.88:1 on its 10% red-tinted ground; `#fb464c` measured only 4.29). `semantic-red` `#fb464c` remains the stock `--vp-c-red` token; light danger label is `light-callout-danger` `#b42318`.
- **Blue** (`#027aff`): info callouts and badges.

### Neutral

- **Ground** (`#0F0F0F`): page background (`--vp-c-bg`) — was Catppuccin `#1e1e2e`.
- **Ground Deep** (`#0A0A0A`): sidebar and nav backdrop (`--vp-c-bg-alt`) — was `#181825`.
- **Ground Elevated** (`#1F1F1F`): elevated surfaces (`--vp-c-bg-elv`) — was `#252536`.
- **Ground Soft** (`#262626`): code-chip and table-header fills (`--vp-c-bg-soft`), divider color (`--vp-c-divider`) — was `#313244`.
- **Text Primary** (`#dadada`): headings and body (`--vp-c-text-1`) — was `#cdd6f4`.
- **Text Secondary** (`#b3b3b3`): descriptions and sidebar idle links (`--vp-c-text-2`) — was `#a6adc8`.
- **Text Faint** (`#7d7d7d`): meta, edit links, footer (`--vp-c-text-3`) — was `#7f849c`; value is the AA-passing step on `#0F0F0F` (4.66:1 — the original `#737373` measured 4.04:1 and failed 1.4.3).

### Light theme (toggle)

Dark is the canonical default (`appearance: 'dark'`); the nav toggle flips to a light theme with the same structure and violet accent, re-mapped for AA on white:

- **Grounds:** `light-bg` `#ffffff` page, `light-bg-alt` `#fafafa` nav/sidebar, `light-bg-elv` `#f4f4f6` callout grounds, `light-bg-soft` `#ececef` code chips.
- **Text:** `light-text-1` `#1d1d20`, `light-text-2` `#4e4e54`, `light-text-faint` `#6b6e75` (5.11:1 on white — the dark `text-faint` `#7d7d7d` would fail here).
- **Brand:** link `#7c3aed` (5.70:1 on white), hover/secondary `light-brand-2` `#6d28d9` (buttons: white on `#6d28d9` = 7.1:1), soft tint `rgba(124, 58, 237, 0.10)`.
- **Callout accents** (label + body tint, AA on their tinted grounds): tip `#6d28d9`, warning `light-callout-warning` `#7a5600`, danger `light-callout-danger` `#b42318`, info `light-callout-info` `#0b57d0` — dark values (`#a78bfa / #e0de71 / #ff7a7d / #2794ff`) re-map via the `--odr-callout-*` variables; component rules never hard-code a hex.

### Named Rules

**The One-Accent Rule.** The docs site has exactly one brand hue: violet (`#a78bfa / #8b5cf6 / #7c3aed` in dark, `#7c3aed / #6d28d9` in light). Tip callouts and tip badges are **brand**, not semantic — VitePress maps `tip → brand` and Obsidian's own tip/important callouts are purple. Semantic hues (yellow/red/blue + their tints) appear only inside badges and callouts where they carry state — never as decoration, never as a second brand color. Green is reserved for success semantics; this docs set has no success component, so green renders nowhere.

**The Retired-Palette Rule.** No Catppuccin value may re-enter this surface: `#1e1e2e`, `#181825`, `#252536`, `#313244`, `#cdd6f4`, `#a6adc8`, `#a855f7`, `#cba6f7`, `#a6e3a1`, `#f9e2af`, `#f38ba8`, `#89b4fa` are all drift. If a token needs a value, it comes from this file's frontmatter.

## Typography

**Display Font:** Inter (fallback: `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif`)
**Body Font:** Inter (same stack)
**Mono Font:** JetBrains Mono (fallback: `Fira Code, SF Mono, Consolas, Liberation Mono, Menlo, monospace`)

**Character:** The app-maker's pairing — Inter reads like Obsidian's own chrome, JetBrains Mono keeps code blocks technical and calm. Hierarchy is weight and scale, not color: 700 display against 400 body.

### Hierarchy

- **Display / hero name** (700, `normal` clamp sizing from VitePress, letter-spacing `-0.02em`): homepage hero; the hero subtitle (`.text`) takes `brand-1`.
- **Section titles / H2–H3** (600–700, VitePress scale): content headings in `text-primary`.
- **Body** (400, `16px`, line-height `1.7`): documentation prose in `text-primary`; descriptions and nav groups in `text-secondary`.
- **Label** (600, `14px`): sidebar group titles (weight 600, no uppercase — `custom.css` sets `text-transform: none`), badges, button text.
- **Code** (JetBrains Mono, `0.875em`): inline and block code.

### Named Rules

**The Interface-Font Rule.** Inter is the site's only proportional face — it is the same visual voice as `--font-interface` in the recordings. A display serif or a second UI sans breaks the world.

## Layout

The stock VitePress skeleton, intact: fixed top nav (`64px`), left sidebar (`272px` at desktop), single content column with prose max-width, footer below. Responsive collapse to the hamburger nav and drawer sidebar is VitePress-default behavior and stays that way.

- **Structure rhythm:** `8px`-based spacing; content blocks separate with `24–32px`, sections with VitePress defaults.
- **Density:** comfortable — one idea per block; feature grids run `2 columns` (`2 on md, 4-card rows` as content dictates) with `24px` gaps.
- **Borders over gaps:** adjacency is shown with `1px solid var(--vp-c-divider)` (sidebar's right edge, nav's bottom edge, tables, cards) rather than shadow or extra whitespace.
- **Responsive:** sidebar collapses below the VitePress default breakpoint; hero stacks center-aligned on small screens (`custom.css` handles the `sm:` centering of the hero text block).

### Named Rules

**The Hairline Structure Rule.** Where two regions meet — nav/content, sidebar/main, card/card — they meet at a `1px` divider in `#262626`. Depth is drawn, not blurred.

## Elevation & Depth

Flat by default. The site has no resting shadows anywhere: surfaces are distinguished by tone steps (`#0F0F0F → #1F1F1F → #262626`) and hairline borders. Depth appears only as interaction feedback — the feature-card hover glow — and never as static layering.

### Shadow Vocabulary

- **Hover glow** (`box-shadow: 0 0 20px rgba(167, 139, 250, 0.08)` with `border-color: #a78bfa`): feature cards on hover only — an accent breath, not elevation.
- **Nothing else.** No dropdown shadows beyond VitePress stock, no card resting shadows, no gradients.

### Named Rules

**The Flat-At-Rest Rule.** Every surface is flat until the user touches it. If it has a shadow in a screenshot, it should be mid-hover.

## Shapes

A four-step radius ladder, small enough to stay technical:

- **`4px`** — inline code chips, small key-like elements.
- **`6px`** — badges.
- **`8px`** — code blocks, tables, callouts/custom-blocks.
- **`12px`** — feature cards (the largest corner on the site).
- **`20px` (pill)** — VitePress buttons (stock `VPButton`), the one deliberately round family.

Borders are `1px` throughout; callouts carry no edge accent — identity comes from the same-hue tint instead. No clipping tricks, no outlined-only cards, no decorative shapes.

## Components

### Navigation

- **Style:** fixed top bar `64px`, backdrop over `bg-alt` (`rgba(10, 10, 10, 0.85)` intent — matches the incumbent translucent nav), `1px` bottom divider.
- **Type:** nav links 14px `label` weight 500–600 in `text-secondary`, hover/active to `text-primary`; GitHub icon right.
- **Lockup:** brand mark + wordmark on the left, rendered by `theme/index.ts` (`nav-bar-content-before` slot) rather than the stock `themeConfig.logo` + `siteTitle` pair, which is hidden via CSS. Mark is inlined, not an `<img>`: the standalone asset follows `prefers-color-scheme` while the site follows its own toggle, so an `<img>` would put the dark violet on a dark bar (2.93:1) for anyone whose OS scheme and site theme disagree. Inlined, it inherits `--vp-c-brand-1`.
- **Wordmark:** "Obsidian" in `text-1`, "Demo Recorder" in `brand-1`, Inter 600 at `-0.015em`, 15px, 9px gap to the mark. The colour split is not decoration — a lockup where "Obsidian" carries the accent reads as an official Obsidian project, and it is not one. Under 640px the wordmark drops and the mark stays.
- **Icon:** the favicon is the badge (filled violet tile), not the mark — a tile survives a tab strip where the mark's hairlines do not. But the badge's own floor is **20px**, not 16: at 16px its 1.9-unit divider and 1.8-unit list rows land under a pixel and antialias to a tint (measured knockout core 57% / 47%), leaving a violet lozenge. The 16px slot therefore ships a separate simplified mark, `favicon-16` (divider widened to 4.0 units, rows dropped), verified to hold a true knockout core at 16px. Declared as a separate `<link sizes="16x16">` in `config.ts`; the SVG favicon stays the badge and remains the scheme-aware source of truth. See `brand/README.md`.
- **Mobile:** hamburger + full-screen drawer (VitePress stock).

### Sidebar

- **Style:** `272px`, `bg-alt`, `1px` right divider; group titles 600, sentence case (no uppercase).
- **States:** idle links `text-secondary`; hover `text-primary`; active page `brand-1` with the stock active indicator.

### Buttons

- **Shape:** pill (`20px` radius), `10px 24px` intent, 14px label.
- **Primary:** `brand-3` ground, white text; hover `brand-2`; focus-visible `2px` outline `brand-3` offset `2px`.
- **Secondary / alt:** ghost over transparent with `text-primary`, hairline border on hover (VitePress stock behavior).

### Feature Cards (homepage)

- **Corner style:** `12px`, ground `bg`, `1px` divider border.
- **Hover:** border → `brand-1`, glow `0 0 20px brand-glow` (`0.2s` transition).
- **Content:** Lucide icon on the badge's tint (`brand-soft` ground, `brand-1` ink), 600 title, `text-secondary` description.

### Iconography

Icons are **Lucide** (`lucide.dev`, ISC license) — 24-grid, `2px` stroke, round caps and joins, `currentColor`. No emoji anywhere on the site: emoji are platform-dependent bitmaps and read as noise, while a drawn icon set keeps one stroke and weight. Feature-card icons inline as raw SVG strings in the `docs/index.md` frontmatter (VitePress renders the string with `v-html`) and inherit `--vp-c-brand-1`; the tint tile is the badge's `brand-soft` ground. Icon choice is semantic (a clapperboard for recording, an hourglass for waiting) — never decorative sparkle.

### Code Blocks & Inline Code

- **Blocks:** `8px` radius, `1px` divider border, stock syntax colors on the near-black ground; language tab as shipped.
- **Inline:** `bg-soft` chip, `4px` radius, `2px 6px` padding, JetBrains Mono `0.875em`, `text-primary` — the re-rooted version of the incumbent rule (same recipe, new tokens).

### Callouts / Custom Blocks (signature)

The docs site's Obsidian echo: custom blocks keep the Obsidian callout silhouette.

- **Shape:** `8px` radius, stock internal padding, **no left rail** — Obsidian's base styles set `--callout-border-width: 0px`; stock 1px transparent borders keep content insets symmetric (17px both sides) with no compensation math.
- **Color:** body tint **and** label share one themed accent via `--odr-accent` / `--odr-callout-*` — **tip = brand violet** (VitePress maps `tip → brand`; Obsidian's tip/important callouts are purple — green was a mis-mapping and is gone), warning amber, danger red, info blue. Label values: dark `#a78bfa / #e0de71 / #ff7a7d / #2794ff`, light `#6d28d9 / #7a5600 / #b42318 / #0b57d0` (each AA on its ground).
- **Ground:** a 10% same-hue tint over the neutral ground — `color-mix(in oklch, var(--odr-accent) 10%, var(--odr-callout-ground))` (ground: dark `#1F1F1F`, light `#f4f4f6`), with `bg-soft` code chips (dark `#262626`, light `#ececef`). This is Obsidian's own callout background model; never the stock `brand-soft` wash.

### Badges

- **Style:** `6px` radius, `2px 8px` padding, 12px/600.
- **States:** tip = brand (`brand-soft` ground + `brand-1` text, themed — violet, matching the tip callout); warning = `--odr-warning-tint` + `--odr-callout-warning` text; info = `--odr-info-tint` + `--odr-callout-info` text. All via variables — both themes stay AA without duplicated hexes.

### Tables

- **Style:** `8px` radius, `1px` outer border, `bg-soft` header row, `600` header text, hairline cell dividers — the incumbent recipe on re-rooted tokens.

## Do's and Don'ts

### Do:

- **Do** source every color from this file's frontmatter — Obsidian/obsidian.md hues only.
- **Do** separate regions with `1px` dividers (`#262626`) and tone steps, not shadows.
- **Do** keep callouts on the tinted-ground model: 10% same-hue tint + matching label (tip violet, warning amber, danger red, info blue) — it mirrors Obsidian's default callouts.
- **Don't** put a colored accent bar on a card or callout's left edge — Obsidian's default `--callout-border-width` is `0px`, and a lone colored edge is the generic AI side-tab tell.
- **Do** keep Inter + JetBrains Mono, hero at 700 with `-0.02em`, sidebar group titles at 600 sentence-case.
- **Do** draw every icon from Lucide — one stroke, one weight, `currentColor`. Emoji are not icons.
- **Do** load the root [`DESIGN.md`](../DESIGN.md) before any change that touches recording chrome or shared tokens.

### Don't:

- **Don't** reintroduce any retired Catppuccin value (see the Retired-Palette Rule) or any second accent family.
- **Don't** add resting shadows, gradients, or glows outside the feature-card hover.
- **Don't** ship this file to the published site — keep `srcExclude: ['DESIGN.md']` in `docs/.vitepress/config.ts`; this is an internal authority, not a page.
- **Don't** redesign the VitePress skeleton (nav/sidebar/breakpoints) — skin it, don't restructure it.
- **Don't** use violet (`brand-*`) as a large background fill; buttons and accents only.
