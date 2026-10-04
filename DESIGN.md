---
name: obsidian-demo-recorder
description: In-video chrome design system — title cards, overlays, cursor, and desktop frame for recorded Obsidian demos, rooted in Obsidian's own visual style.
colors:
  surface-primary: "#0F0F0F"
  surface-secondary: "#1F1F1F"
  text-primary: "#dadada"
  text-muted: "#b3b3b3"
  accent: "#a78bfa"
  accent-strong: "#7c3aed"
  accent-hover: "#8b5cf6"
  accent-soft: "rgba(167, 139, 250, 0.14)"
  ripple-left: "#027aff"
  ripple-right: "#44cf6e"
  ink-black: "#0a0a0a"
  cursor-stroke: "#222222"
  hairline: "rgba(255, 255, 255, 0.1)"
typography:
  display:
    fontFamily: "var(--font-interface, -apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', sans-serif)"
    fontSize: "48px"
    fontWeight: 700
    lineHeight: "normal"
  subtitle:
    fontFamily: "var(--font-interface, -apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', sans-serif)"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: "normal"
  overlay:
    fontFamily: "var(--font-interface, -apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', sans-serif)"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "normal"
  key-chip:
    fontFamily: "var(--font-interface, -apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', sans-serif)"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "normal"
rounded:
  chip: "4px"
  overlay: "12px"
  full: "50%"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  frame: "40px"
components:
  title-card:
    backgroundColor: "{colors.surface-primary}"
    textColor: "{colors.text-primary}"
    typography: "{typography.display}"
    rounded: "0"
    padding: "24px"
  keyboard-overlay:
    backgroundColor: "rgba(15, 15, 15, 0.85)"
    textColor: "#ffffff"
    typography: "{typography.overlay}"
    rounded: "{rounded.overlay}"
    padding: "12px 24px"
  key-chip:
    backgroundColor: "rgba(255, 255, 255, 0.2)"
    textColor: "#ffffff"
    typography: "{typography.key-chip}"
    rounded: "{rounded.chip}"
    padding: "2px 8px"
  ripple-left:
    backgroundColor: "rgba(2, 122, 255, 0.6)"
    rounded: "{rounded.full}"
    size: "40px"
  ripple-right:
    backgroundColor: "rgba(68, 207, 110, 0.6)"
    rounded: "{rounded.full}"
    size: "40px"
  cursor-arrow:
    backgroundColor: "#ffffff"
    textColor: "{colors.cursor-stroke}"
    rounded: "0"
    width: "24px"
    height: "28px"
---

# Design System: obsidian-demo-recorder

> **Primary surface: in-video chrome.** This file is the design authority for every visual element the tool renders *inside a recording*. The VitePress documentation site has its own authority in **[`docs/DESIGN.md`](docs/DESIGN.md)** — load that file into context before doing any docs-site work; it inherits this file's Obsidian roots but carries its own VitePress tokens, components, and guardrails. `docs/DESIGN.md` is excluded from the published docs build (`srcExclude` in `docs/.vitepress/config.ts`).

## Overview

**Creative North Star: "The Native Glass"**

The chrome is cut from the same material as Obsidian itself. Everything the viewer sees around and over the recorded app — title cards, key prompts, the cursor, the window frame — must be indistinguishable in kind from Obsidian's own UI: flat surfaces, the interface font, violet reserved for meaning, nothing that could not have shipped inside the app. The recording is a window into a vault; the chrome is the glass of that window, not a sticker on it.

The system is theme-first by mechanism, not by taste. Chrome colors resolve through Obsidian's themable CSS variables (`--background-primary`, `--text-normal`, `--text-accent`, `--font-interface`, …) so a vault recorded in Light, Dark, or any community theme gets chrome of the same world. Fixed literals exist only as fallbacks for contexts where the variables do not resolve, and every literal is drawn from the obsidian.md palette — never from a third-party palette. Density is minimal: at any moment the frame carries at most one card or one overlay, plus the cursor. The chrome whispers; the vault speaks.

**Key Characteristics:**

- Theme-driven: Obsidian CSS variables first; obsidian.md-palette literals only as fallbacks
- One type family everywhere: `var(--font-interface)`
- Violet (`#a78bfa`) appears only as meaning — title accent, focus, brand — never as a surface
- Feedback is two-hue and functional: blue = left click, green = right click
- Flat full-bleed surfaces; shadow only where chrome lifts off the app
- Transient chrome lives bottom-center; the cursor is the only roaming element

## Colors

The palette is Obsidian's own, borrowed rather than invented: surfaces and text resolve from the live theme, and the fixed fallbacks are obsidian.md's tokens.

### Primary

- **Accent Violet** (`#a78bfa`): the title-card heading (via `var(--text-accent)`), link and focus states in chrome. The only brand hue; used at text scale, never as a fill behind content.
- **Accent Strong** (`#7c3aed`): interactive weight — primary buttons in chrome contexts, focus outlines (via `var(--interactive-accent)` where present).
- **Accent Hover** (`#8b5cf6`): hover lift for accent surfaces; paired 150ms color transition.

### Secondary

- **Click Blue** (`#027aff`): left-click ripple only (via `var(--color-blue)`). Semantics are a product commitment: blue always means primary click.
- **Click Green** (`#44cf6e`): right-click ripple only (via `var(--color-green)`). Green always means context click. Note: the macOS context menu itself is drawn by the OS outside the page, so a recording captures the green ripple but never the native menu — prefer DOM-rendered affordances (command palette, panels, clicks) in demos.

### Neutral

- **Surface Primary** (`#0F0F0F`): fallback for `var(--background-primary)` — title/end-card ground when the theme variable does not resolve.
- **Surface Secondary** (`#1F1F1F`): fallback for `var(--background-secondary)` — recessed panel ground.
- **Text Primary** (`#dadada`): fallback for `var(--text-normal)` — card body and overlay text.
- **Text Muted** (`#b3b3b3`): fallback for `var(--text-muted)` — subtitles at reduced opacity, secondary lines.
- **Ink Black** (`#0a0a0a`): the deepest neutral — keyboard-overlay material at 85% alpha (`rgba(15, 15, 15, 0.85)` reads as glass over any theme).
- **Cursor Stroke** (`#222222`): the 1.5px outline on the cursor arrow; keeps the white arrow legible on light themes.
- **Hairline** (`rgba(255, 255, 255, 0.1)`): the 1px inner border on lifted chrome (overlay pill).

### Named Rules

**The Glass Rule.** Chrome borrows Obsidian's variables. If the vault's theme changes, the chrome changes with it. A hard-coded chrome color that ignores the live theme is a defect, not a style choice.

**The Fallback Rule.** When a literal is unavoidable, it comes from the obsidian.md palette — `#0F0F0F`, `#1F1F1F`, `#dadada`, `#b3b3b3`, `#a78bfa`, `#7c3aed`, `#027aff`, `#44cf6e`. Never import a second palette (no Tailwind defaults, no Catppuccin) into chrome.

**The Two-Hue Feedback Rule.** Click feedback is exactly two hues: blue for left, green for right. No third click color, no accent-violet ripples — the hues carry meaning across the whole docs and PRD, and viewers learn them once.

## Typography

**Display Font:** `var(--font-interface)` (fallback: `-apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', sans-serif`)
**Body Font:** the same — there is no second family.

**Character:** One interface voice, the same face Obsidian's own UI wears. Hierarchy comes from scale and weight alone: a heavy 700 title against a quiet 0.7-opacity subtitle; a semibold 18px overlay over regular 16px key chips.

### Hierarchy

- **Display / card title** (700, `48px` default, `normal` line-height): the title/end-card headline, colored by `var(--text-accent)`. Script-configurable via `fontSize`; the default is the norm.
- **Subtitle** (400, half the title size — `24px` at default, `normal`): one line under the title, `opacity: 0.7`, `var(--text-normal)`.
- **Overlay label** (600, `18px`): keyboard-overlay text, white.
- **Key chip** (400, `16px`): individual keys inside the overlay; modifier joins (`+`) at 50% white.

### Named Rules

**The Interface Font Rule.** Every chrome element uses `var(--font-interface)` with the system stack as fallback. No decorative display face, no monospace in chrome — the recording's only typographic personality is Obsidian's.

**The Two-Line Rule.** No chrome surface shows more than two text sizes at once (title + subtitle, or overlay + chips). A third size means the element is doing too much.

## Layout

The canvas is the script's viewport (default `1024×640` at `30fps`). Chrome positions itself against that viewport with fixed, absolute grammar — no document flow, no scroll.

- **Title / end card:** `position: fixed; inset: 0;` full-bleed flex column, centered on both axes. Padding `24px` keeps long titles off the edge.
- **Keyboard overlay:** pinned `bottom: 40px`, horizontally centered (`left: 50%; translateX(-50%)`), `white-space: nowrap`. It never occupies the middle of the frame.
- **Cursor:** `position: fixed; top: 0; left: 0;` moved by explicit coordinates (origin top-left), `24×28px`, `pointer-events: none`.
- **Z-index ceilings:** title card `999999`; spotlight `2147483000`; overlay and cursor `2147483647` (absolute top — chrome must never lose to app content). The spotlight sits in its own band deliberately: above every Obsidian surface, below the cursor, ripple, and overlay, so chrome never dims chrome.
- **Desktop frame (opt-in):** the capture sits on a padded desktop — default padding `40px` on all sides (per-side override allowed), solid color (e.g. `#2d2d2d`) or wallpaper image, with the window drop shadow (see Elevation). Output dimensions grow by the padding.
- **Spacing rhythm:** `8 / 12 / 16 / 24 / 40px` — chip gaps at `8`, overlay padding `12×24`, card line gap `16`, frame padding `40`.

### Named Rules

**The Bottom-Center Rule.** Transient chrome (overlays, prompts) appears at bottom-center or not at all. Top corners, side rails, and floating mid-frame callouts belong to the app, not to the glass.

## Elevation & Depth

A hybrid system with two clearly separated jobs. **Full-bleed surfaces are flat**: the title card is the surface, so it carries no shadow and no border. **Lifted chrome is separated from the app by material, not layering**: the keyboard overlay is a translucent pane — `rgba(15, 15, 15, 0.85)` with `backdrop-filter: blur(10px)`, a `0 4px 20px rgba(0, 0, 0, 0.4)` shadow, and the white hairline — so it reads as glass floating over the vault. The desktop frame's window shadow is structural: it separates the app window from the wallpaper, exactly as a real desktop does.

### Shadow Vocabulary

- **Overlay lift** (`box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4)`): keyboard overlay only — every floating pane uses this value.
- **Window drop** (ffmpeg: blur ≈ `12`, opacity `0.45`, offset `6px 6px`): the recorded window on its desktop background; disable with `--no-shadow`.
- **No other shadows.** Cards, cursor, and ripples never cast one — ripples *are* light, not objects.

### Named Rules

**The Lift Rule.** Shadow appears only where chrome floats over the running app or the window floats over a wallpaper. Flat means "I am the surface"; lifted means "I am above the surface." Nothing is both.

## Shapes

A quiet geometry: right angles for full-bleed planes, soft pills for anything that floats, true circles for light.

- **Cards:** square (`0` radius) — full-bleed planes have no silhouette to round.
- **Overlay pill:** `12px` radius — the one soft rectangle in the system.
- **Key chips:** `4px` — tactile keycaps, just enough corner to read as a physical key.
- **Ripples and dots:** full circles (`50%`) — `40px` ring with `2px` stroke, `8px` center dot.
- **Cursor arrow:** `24×28px` chamfered arrow, white fill, `1.5px` `#222` stroke, round joins — the classic pointer silhouette, never restyled.
- **Desktop frame:** square corners; the frame is padding, not a mask.

## Components

### Title / End Card

The quiet curtain between scenes — full-bleed, theme-driven, nearly empty.

- **Shape:** fixed inset-0 flex column, centered; `padding: 24px`.
- **Color:** `background: var(--background-primary, #0F0F0F)`; title `var(--text-accent, #a78bfa)` at 700 weight, `48px` default; subtitle `var(--text-normal, #dadada)` at half size, `opacity: 0.7`.
- **Type:** both lines in `var(--font-interface)`; title margin-bottom `16px`.
- **Behavior:** appears instantly, holds for `duration` (default `3s`), removed without animation. `titleCard` opens the recording, `endCard` closes it.
- **Overrides:** `background`, `color`, `accentColor`, `fontSize`, `fontFamily` per script — overrides are the script author's; defaults are this system's.

### Keyboard Overlay

A floating key prompt that teaches shortcuts without narration.

- **Shape:** fixed `bottom: 40px`, centered; radius `12px`; padding `12px 24px`; `white-space: nowrap`.
- **Color:** material `color-mix(in srgb, var(--background-primary, #1F1F1F) 88%, transparent)` + `blur(10px)`; text `var(--text-normal, #dadada)` at 18px/600; hairline `var(--background-modifier-border, #333333)`; shadow `0 4px 20px rgba(0, 0, 0, 0.4)`. Theme-first per the Glass Rule — the chip changes with the vault, so a light vault gets a light chip. `color-mix` keeps the translucency (and therefore the glass) that a bare `var()` would flatten.
- **Key chips:** background `color-mix(in srgb, var(--text-normal, #dadada) 20%, transparent)`, radius `4px`, padding `2px 8px`, margin `0 2px`, 16px text; `+` separators at 50%. Keys are auto-chipped from the overlay text (`Ctrl`, `Alt`, `Shift`, `Cmd`, `Meta`, `Enter`, `Tab`, `Escape`, `Backspace`, `Delete`, `Space`, arrows).
- **Step chip (opt-in):** `step` renders a leading chip in the same key-chip material and the same 16px size — `3 / 7`, or `3` without a `total`. Still two text sizes on this surface; no new color, no new position.
- **Behavior:** fades in (`opacity 0.3s ease`), holds `duration` (default `2000ms`), fades out. Non-blocking — scenes continue while it is visible.

### Cursor

The viewer's eye — a DOM arrow, always visible in capture, never the OS cursor.

- **Shape:** `24×28px` SVG arrow, white fill, `1.5px` `#222222` stroke, round line joins; fixed at z-top, `pointer-events: none`.
- **Motion (linear):** position `left/top 0.15s ease-out`, opacity `0.2s ease-in`.
- **Motion (natural, default for mouse actions):** quadratic bézier path with perpendicular arc capped at `min(15% of distance, 40px)`, ease-in-out cubic timing, default `300ms`; drives frames itself via `requestAnimationFrame`, then restores the CSS transition.
- **Behavior:** fades in on first move; `cursor-hide` / `cursor-show` toggle; removed at scene teardown.

### Click Ripple

Instant, circular feedback at the click point — the system's only light effect.

- **Shape:** ring `40px` circle, `2px` stroke, plus `8px` solid dot, both centered on the click coordinates.
- **Color:** left click `rgba(2, 122, 255, 0.6)` (`var(--color-blue)` fallback); right click `rgba(68, 207, 110, 0.6)` (`var(--color-green)` fallback).
- **Behavior:** ring scales `0 → 1` while fading `0.7 → 0` over `0.4s ease-out`; dot scales `1 → 0.6` while fading `0.9 → 0` over `0.35s`; both removed at `450ms`. One frame is awaited so the animation paints before the next action.

### Spotlight

An element-anchored "look here" — the only chrome that attaches to app content rather than the frame.

- **Shape:** a `2px` ring on the target's live rect, radius `8px`, plus a soft wash *inside* the ring and a `4px` halo outside it; `pointer-events: none` so the highlighted element stays clickable.
- **Color:** ring and halo from `var(--interactive-accent, #7c3aed)`; wash is the same accent at 10%. A ring is neither a background fill nor a large area, so the accent stays a voice. It never borrows the click blue/green — those two hues mean left/right click and nothing else.
- **Behavior:** fades in, re-reads the target's rect every frame (selector-targeted spotlights only, so a ring under live scrolling or typing does not detach), holds `duration` (default `1200ms`), fades out and removes itself. Non-blocking, and one ring at a time — a second `highlight` replaces the first rather than stacking.
- **No viewport scrim.** The classic spotlight dims everything else. That is wrong here: a tutorial demo needs the surrounding app to stay legible, and a full-frame scrim would be the loudest thing on screen when the rule is that chrome whispers. The target is lifted; nothing else is touched.

### Desktop Frame

The opt-in stage the window stands on — turns a raw capture into a "desktop recording."

- **Shape:** output = capture + padding (default `40px` per side, per-side override), rendered by ffmpeg after capture.
- **Color:** solid background color or wallpaper image from CLI (`--background-color`, `--background`); the recording itself is untouched pixels.
- **Depth:** window drop shadow — blur ≈ `12`, opacity `0.45`, offset `6px 6px`; `--no-shadow` disables; two-tier cache makes re-renders cheap.
- **Behavior:** applied only when a background is requested; otherwise the raw capture ships as-is.

## Do's and Don'ts

### Do:

- **Do** default every chrome color to Obsidian CSS variables (`--background-primary`, `--text-normal`, `--text-accent`, `--font-interface`, `--color-blue`, `--color-green`) and treat literals as fallbacks only.
- **Do** draw fallback literals exclusively from this file's frontmatter tokens — the obsidian.md palette.
- **Do** keep the blue-left / green-right ripple semantics exactly; they are documented across the PRD, docs, and examples.
- **Do** keep one visible type size pair per chrome surface (title+subtitle or overlay+chips) in `var(--font-interface)`.
- **Do** leave full-bleed surfaces flat and give shadow only to lifted chrome (overlay, window frame).
- **Do** respect the z-index ceilings so chrome can never lose to app content in a capture.

### Don't:

- **Don't** hard-code a non-Obsidian palette into chrome code — no Tailwind hues (`#60a5fa`, `#4ade80`), no Catppuccin (`#1e1e2e`, `#a78bfa`'s cousin `#cba6f7`), no brand-purple surfaces.
- **Don't** use accent violet (`#a78bfa` / `#7c3aed`) as a background fill or large area — it is a voice, not a wall.
- **Don't** add a second font family, a display face, or monospace to chrome.
- **Don't** cast shadows on cards, cursor, or ripples — or round the full-bleed card "because it looks nicer."
- **Don't** place transient chrome anywhere but bottom-center, or let setup-phase activity (plugin/theme installation) appear under chrome — the screencast starts after setup.
- **Don't** document or design the docs site from this file — open [`docs/DESIGN.md`](docs/DESIGN.md) for that; this file stays on the recording surface.
