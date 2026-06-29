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
  themes: ['Minimal', 'Primary'],
  settings: {
    themeMode: 'light',
    theme: 'Minimal',
  },
}
```

Themes are installed via Obsidian's built-in theme browser — no external downloads needed. The theme is searched by name, downloaded, and activated before recording starts.

::: tip
`themes` installs **and activates** the theme automatically. You can also set `settings.theme` to ensure it persists, and `settings.themeMode` to control light/dark.
:::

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
obsidian-demo-recorder record demo.ts --resolution 1024x640
```

```typescript
// In script setup
setup: {
  windowSize: { width: 1024, height: 640 },
},
```

| Resolution | Use case |
|-----------|----------|
| `1024x640` | Default — compact demos, GIFs |
| `1280x800` | Standard — tutorial videos |
| `1440x900` | Wide — detailed feature showcases |
| `1920x1080` | Full HD — YouTube videos |

## Hiding UI elements

For a cleaner recording, hide Obsidian UI elements that aren't needed:

```typescript
setup: {
  hideLeftSidebar: true,    // hide the left sidebar
  hideRibbon: true,         // hide the ribbon bar
  hideStatusBar: true,      // hide the bottom status bar
},
```

Or via vault config:

```yaml
settings:
  hideLeftSidebar: true
  hideRibbon: true
```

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
  hideRibbon: true,
}
```

This gives you:
- Clean dark background (Obsidian theme)
- Readable text width
- No spellcheck underlines
- Live preview mode (WYSIWYG)
- Source mode for editing
- Left sidebar hidden (more screen space)
- Ribbon hidden (cleaner header)
