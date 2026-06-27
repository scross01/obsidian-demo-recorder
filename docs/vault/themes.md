# Themes & Settings

Control Obsidian's appearance and behaviour for consistent recordings.

## Theme

```yaml
theme: obsidian     # default dark theme
```

| Value | Description |
|-------|-------------|
| `obsidian` | Default dark theme (recommended for demos) |
| `obsidian-classic` | Classic dark theme |
| Theme CSS filename | Any installed community theme |

### Community themes

To use a community theme, install it first or include it in the vault:

```yaml
theme: Primary
```

The theme CSS file must be at `.obsidian/themes/Primary/primary.css` in the vault.

## Obsidian settings

Configure Obsidian's core settings via the `settings` field:

```yaml
settings:
  # ── Appearance ──
  baseFontSize: 16
  interfaceFontSize: 14
  readableLineLength: true
  strictLineBreaks: false
  showFrontmatter: false

  # ── Editor ──
  defaultViewMode: 'source'    # 'source' or 'preview'
  spellcheck: false            # disable for clean recordings
  livePreview: true
  showLineNumber: true

  # ── Core plugins ──
  corePlugins:
    - file-explorer
    - global-search
    - switcher
    - graph
    - backlinks
    - outline

  # ── Appearance JSON ──
  # These go directly into .obsidian/appearance.json
  appearance:
    theme: obsidian
    accentColor: ''
    cssTheme: ''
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

```yaml
settings:
  baseFontSize: 16
  readableLineLength: true
  spellcheck: false
  livePreview: true
  defaultViewMode: 'source'
  hideLeftSidebar: true
  hideRibbon: true

theme: obsidian
```

This gives you:
- Clean dark background (Obsidian theme)
- Readable text width
- No spellcheck underlines
- Live preview mode (WYSIWYG)
- Source mode for editing
- Left sidebar hidden (more screen space)
- Ribbon hidden (cleaner header)
