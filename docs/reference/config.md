# Configuration — Complete Reference

## Script (defineScript)

```typescript
defineScript({
  // ── Metadata ──
  id: string,                    // Unique identifier (used in output filenames)
  title: string,                 // Human-readable title
  format: 'mp4' | 'gif',        // Output format
  width: number,                 // Viewport width in pixels
  height: number,                // Viewport height in pixels
  fps: number,                   // Frames per second

  // ── Macros ──
  macros?: {                     // Reusable action sequences
    [name: string]: Action[] | (...args: any[]) => Action[]
  },

  // ── Pre-recording setup ──
  setup?: {
    vault?: VaultConfig,         // Vault file overrides
    plugins?: string[],          // Plugin IDs to enable
    theme?: string,              // Theme name
    settings?: ObsidianSettings, // Obsidian core settings
    windowSize?: { width: number, height: number },
    hideLeftSidebar?: boolean,
    hideRibbon?: boolean,
    hideStatusBar?: boolean,
  },

  // ── Vault (alternative to --vault-config) ──
  vault?: VaultConfig,

  // ── Title card ──
  titleCard?: {
    text: string,
    subtitle?: string,
    duration?: number,           // seconds (default: 3)
  },

  // ── Scenes ──
  scenes: Scene[],

  // ── End card ──
  endCard?: {
    text: string,
    subtitle?: string,
    duration?: number,           // seconds (default: 3)
  },
})
```

## VaultConfig

```typescript
{
  name?: string,                 // Vault directory name
  files?: FileEntry[],           // Files to create
}
```

## FileEntry

```typescript
{
  path: string,                  // Relative path (e.g. 'Notes/Meeting.md')
  content: string,               // File content (raw markdown)
}
```

## Scene

```typescript
{
  id: string,                    // Unique identifier
  name: string,                  // Human-readable name (logged)
  actions: Action[],             // Array of actions
  duration?: number,             // Extra wait after actions (seconds)
  narration?: string,            // Narration text (for TTS/captions)
  backgroundColor?: string,      // Background color for transitions
}
```

## Action

All action types and their parameters — see [Actions Reference](/reference/actions).

## Vault config file (YAML)

```yaml
name: string                    # Vault directory name
files:                          # Files to create
  - path: string                #   Relative path
    content: string             #   File content
plugins:                        # Plugin configuration
  enabled:                      #   Plugin IDs to enable
    - string
  settings:                     #   Per-plugin settings (JSON)
    plugin-id:
      key: value
theme: string                   # Theme name
settings:                       # Obsidian core settings
  key: value
```

## Obsidian settings reference

### Appearance

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `baseFontSize` | number | `16` | Base font size in pixels |
| `interfaceFontSize` | number | `14` | UI font size in pixels |
| `theme` | string | `'obsidian'` | Theme (`obsidian`, `obsidian-classic`, or theme name) |
| `accentColor` | string | `''` | Accent color hex |
| `cssTheme` | string | `''` | Community theme CSS filename |

### Editor

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `readableLineLength` | boolean | `true` | Constrain line length for readability |
| `strictLineBreaks` | boolean | `false` | Strict line break handling |
| `showFrontmatter` | boolean | `false` | Show frontmatter in editing mode |
| `defaultViewMode` | string | `'source'` | Default view mode (`source` or `preview`) |
| `livePreview` | boolean | `true` | Enable live preview (WYSIWYG) |
| `showLineNumber` | boolean | `true` | Show line numbers |
| `spellcheck` | boolean | `true` | Enable spellcheck (disable for clean recordings) |

### Core plugins

| Key | Type | Description |
|-----|------|-------------|
| `corePlugins` | string[] | List of enabled core plugins |

Common core plugins: `file-explorer`, `global-search`, `switcher`, `graph`, `backlinks`, `outline`, `word-count`, `daily-notes`, `templates`, `command-palette`, `editor-status`, `bookmarks`, `tag-pane`, `page-preview`, `starred`, `outline`, `wiki-links`, `file-recovery`.

## CLI options reference

### Global

| Option | Description |
|--------|-------------|
| `--help` | Show help |
| `--version` | Show version |

### record

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--vault <path>` | string | — | Existing vault directory |
| `--vault-config <path>` | string | — | Vault config file (YAML) |
| `--plugin-path <path>` | string | — | Install plugin from local build |
| `--obsidian-path <path>` | string | auto | Obsidian binary path |
| `--obsidian-command <cmd>` | string | — | Custom launch command |
| `--cdp-port <port>` | number | `9333` | CDP debugging port |
| `--fps <n>` | number | `30` | Output frame rate |
| `--resolution <WxH>` | string | `1024x640` | Output resolution |
| `--output-dir <path>` | string | `./output/<id>/` | Output directory |
| `--no-cursor` | boolean | `false` | Disable cursor overlay |
| `--no-overlay` | boolean | `false` | Disable keyboard overlays |
| `--screenshots` | boolean | `false` | Capture per-scene screenshots |
| `--verbose` | boolean | `false` | Detailed logging |
| `--plugin-timeout` | number | `30000` | Max wait for plugin load (ms) |
| `--frame-duplication` | boolean | `true` | Duplicate frames for correct timing |
| `--no-frame-duplication` | boolean | `false` | Disable frame duplication |

### gif

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--fps <n>` | number | `12` | GIF frame rate |
| `--width <n>` | number | `800` | GIF width (height auto-scaled) |
| `--loop` | boolean | `true` | Loop the GIF |

## Environment variables

| Variable | Overrides |
|----------|-----------|
| `OBSIDIAN_PATH` | `--obsidian-path` |
| `OBSIDIAN_COMMAND` | `--obsidian-command` |
| `VIDEO_CDP_PORT` | `--cdp-port` |
| `NO_OVERLAY` | `--no-overlay` |
| `NO_CURSOR` | `--no-cursor` |
