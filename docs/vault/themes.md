# Themes & Settings

Control Obsidian's appearance and behaviour for consistent recordings.

## Theme mode (light / dark)

Set the base theme via `themeMode` in `settings`:

```typescript
settings: {
  themeMode: 'dark',   // 'dark' (default) or 'light'
}
```

This maps to Obsidian's `appearance.json` `theme` field (`'obsidian'` for dark, `'default'` for light).

## CSS theme

Set the community CSS theme name via `theme` in `settings`:

```typescript
settings: {
  theme: 'Minimal',    // CSS theme name
}
```

| Value | Description |
|-------|-------------|
| `'Minimal'` | Popular clean theme |
| `'Primary'` | Colorful accent theme |
| Any theme name | Any installed community theme |

This maps to `cssTheme` in Obsidian's `appearance.json`.

## Community theme installation

Install community themes automatically during vault setup via the `themes` array in `setup`:

```typescript
setup: {
  // name (case-insensitive), kebab slug, or repo tail all resolve
  themes: ['Minimal', 'shimmering-focus'],
  settings: {
    themeMode: 'light',
    theme: 'Minimal',
  },
}
```

A theme name resolves against Obsidian's community theme index **by display name (case-insensitive), kebab slug of the name, or the repo's last segment**; the theme's `theme.css` (and `manifest.json`) download directly from its GitHub release and land in `.obsidian/themes/<canonical name>/` **before Obsidian launches**. The theme is always installed under the index's canonical name — the runtime `theme` action resolves case-insensitively too, so `theme: 'minimal'` finds installed `Minimal`.

::: tip
`themes` stages the theme before launch. Set `settings.theme` to make it the vault's default; the run fails loud if `settings.theme` names a theme the vault does not have (built-in `obsidian`/`default` always pass).
:::

Downloaded `theme.css`/`manifest.json` bytes are cached under `~/.cache/obsidian-demo-recorder/` (`ODR_CACHE_DIR` overrides), so repeat recordings stage the same release without re-downloading. The theme's **latest** release is still checked on every run — a small JSON, the source of truth for what “latest” means; only the asset bytes are reused. Manage the store with [`odr cache`](/cli/index#cache) (`list` / `fetch` / `update` / `remove`).

## Pinning a version

A community theme entry can pin a specific GitHub release instead of tracking latest:

```typescript
setup: {
  themes: [
    'Minimal',                              // latest (string, unchanged)
    { name: 'Minimal', version: '9.1.4' }, // pinned to that release tag
  ],
  settings: { theme: 'Minimal' },
},
```

The pin value is the **release tag** as published on the theme repo's releases page — not a semver range. Tags are tried as typed, then `v`-prefixed, then `v`-stripped; no match fails loud listing the spellings tried. `sourceDir` and `version` cannot be combined — a local folder *is* its version.

Pinned and latest versions of the same theme coexist in the [asset cache](/cli/index#cache); `odr cache update` moves only `latest` entries forward, and `odr cache remove <kind> <name> --version <tag>` prunes one tag.

## Obsidian settings

Configure Obsidian's core settings via the `settings` field:

```typescript
settings: {
  // ── Appearance ──
  themeMode: 'dark',          // 'light' | 'dark'
  theme: 'obsidian',          // CSS theme name
  baseFontSize: 16,
  readableLineLength: true,
  strictLineBreaks: false,
  showFrontmatter: false,

  // ── Editor ──
  defaultViewMode: 'source',  // 'source' or 'preview'
  spellcheck: false,          // disable for clean recordings
  livePreview: true,
  showLineNumber: true,

  // ── Core plugins ──
  corePlugins: {
    'file-explorer': true,
    'global-search': true,
    'switcher': true,
    'graph': true,
    'backlinks': true,
    'outline': true,
  },
}
```

## Window size

Set the Obsidian window size via CLI or script:

```bash
obsidian-demo-recorder record demo.ts --width 1024 --height 640
```

```typescript
// In the script itself (simplest)
defineScript({ width: 1024, height: 640, /* … */ })

// Or in script setup
setup: {
  windowSize: { width: 1024, height: 640 },
},
```

`setup.windowSize` beats the script's top-level `width`/`height`; `--width`/`--height`
beat both. See [Recording size precedence](/reference/config#recording-size--precedence).

| Resolution | Use case |
|-----------|----------|
| `1024x640` | Default — compact demos, GIFs |
| `1280x800` | Standard — tutorial videos |
| `1440x900` | Wide — detailed feature showcases |
| `1920x1080` | Full HD — YouTube videos |

## Hiding UI elements

Trim Obsidian chrome that competes with the content:

```typescript
setup: {
  hideLeftSidebar: true,    // hide the left sidebar
  hideStatusBar: true,      // hide the bottom status bar
},
```

Or via vault config:

```yaml
settings:
  hideLeftSidebar: true
```

::: tip Keep the ribbon visible
The left ribbon is a signature part of the Obsidian look — leave `hideRibbon`
unset (or `false`) in demos. The option still exists for clean-frame recordings,
but a recording that looks like the app sells the app.
:::

## Recommended demo settings

```typescript
settings: {
  themeMode: 'dark',
  theme: 'obsidian',
  baseFontSize: 16,
  readableLineLength: true,
  spellcheck: false,
  livePreview: true,
  defaultViewMode: 'source',
},
```

```typescript
setup: {
  hideLeftSidebar: true,
}
```

This gives you:
- Clean dark background (Obsidian theme)
- Readable text width
- No spellcheck underlines
- Live preview mode (WYSIWYG)
- Source mode for editing
- Left sidebar hidden (more screen space)
- The Obsidian ribbon and its icons intact
