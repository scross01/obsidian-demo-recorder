# Configuration — Complete Reference

## Script (defineScript)

```typescript
defineScript({
  // ── Metadata ──
  id: string,                    // Unique identifier (used in output filenames)
  title: string,                 // Human-readable title
  format: 'mp4' | 'gif',        // Output format
  width: number,                 // Viewport width in pixels — sizes the recording
  height: number,                // Viewport height in pixels — sizes the recording
  fps: number,                   // Frames per second

  // ── Core plugins (top-level, merged with setup.corePlugins) ──
  corePlugins?: Record<string, boolean>,  // e.g. { sync: false, backlinks: true }

  // ── Obsidian settings (merged with setup.settings) ──
  settings?: ObsidianSettings,

  // ── Macros ──
  macros?: {                     // Reusable action sequences
    [name: string]: (...args: any[]) => Action[]
  },

  // ── Pre-recording setup ──
  setup?: {
    vault?: {                    // Vault file overrides
      files?: FileEntry[],
    },
    plugins?: Array<string | { id: string, sourceDir?: string, enabled?: boolean, version?: string }>,
                                 // Strings: plugin id OR display name, installed from its latest
                                 //   GitHub release during vault setup
                                 // Objects: version pins a GitHub release TAG (latest when omitted;
                                 //   exact, v-prefixed, or v-stripped spellings all resolve).
                                 //   sourceDir copies a local build folder (version forbidden —
                                 //   a local build IS its version); enabled: false stages files only
    pluginSettings?: Record<string, unknown>,  // Per-plugin settings (applied after install)
    themes?: Array<string | { name: string, sourceDir: string } | { name: string, version: string }>,
                                 // Strings: theme names, installed directly from the theme's
                                 //   latest GitHub release during vault setup (Obsidian 1.13's settings
                                 //   window is invisible to automation)
                                 // Objects: { name, sourceDir } copies a local theme folder into
                                 //   .obsidian/themes/<name>/ pre-launch; { name, version } pins a
                                 //   community release TAG (sourceDir forbidden — local IS its version)
    corePlugins?: Record<string, boolean>,     // Merged with top-level corePlugins
    settings?: ObsidianSettings, // Merged with top-level settings
    windowSize?: { width: number, height: number },
    hideLeftSidebar?: boolean,   // default: true
    hideRightSidebar?: boolean,  // default: true
    hideRibbon?: boolean,        // default: false — the ribbon is part of the Obsidian look
    hideStatusBar?: boolean,     // default: true
  },

  // ── Title card ──
  titleCard?: CardConfig,

  // ── Stills capture ──
  stills?: {
    mode?: 'only' | 'with-video',  // 'only' = capture stills without video (default: 'with-video')
    scale?: number,                // Device scale factor for stills (default: 1; --stills-scale overrides)
  },

  // ── Scenes ──
  scenes: Scene[],

  // ── End card ──
  endCard?: CardConfig,
})
```

### Recording size — precedence

The capture viewport (and therefore the MP4's pixel dimensions) resolves in this
order, most specific first:

1. `--width` / `--height`
2. `setup.windowSize` (`{ width, height }`)
3. the script's own `width` / `height`
4. `--resolution` (default `1024x640`)

So a script authored at `width: 1280, height: 800` records at 1280×800 with no
flags; `--resolution` is the fallback for scripts that declare no size. The
resolved size is part of the recording cache key, so changing it re-records.

## Stills

Stills capture the UI state only: no cursor, click ripple, or keyboard annotation chrome is
rendered. Pass `--screenshots` on a video run if you want the chrome in your stills.

`stills.scale` sets the device scale factor for `screenshot` captures (default `1`).
`2` is the docs convention — screenshots come out at twice the pixel dimensions of the
viewport (a 1024×640 viewport yields 2048-wide stills). The `--stills-scale` CLI flag
overrides the script value; as with `--width`/`--height`, CLI flags are environment and
beat the script artifact.

Density is applied per capture through Chromium's device-metrics override and verified
against the produced image's real pixel width. If the Obsidian/Electron build ignores the
override, the run logs `! 2× density unavailable on this build — falling back to 1×` once
and captures every remaining still in that run at 1× — consistency beats density, and a
wrong-density file is never emitted silently.

## Stills manifest

Every successful run that captured stills (stills-only, or a video run whose script has
`screenshot` actions) also writes `manifest.json` into the output directory — a
machine-readable contract of *what was captured, where, in what state*. A video run with
no screenshot actions writes nothing.

```json
{
  "odrVersion": "0.2.0",
  "generatedAt": "2026-10-01T12:34:56.789Z",
  "script": {
    "id": "stills-showcase",
    "file": "stills-showcase.ts",
    "hash": "<sha256 of the script file content>"
  },
  "stills": [
    {
      "id": "note-editor",
      "name": "note editor",
      "file": "note-editor.webp",
      "format": "webp",
      "width": 640,
      "height": 480,
      "density": 2,
      "clipSelector": ".cm-editor",
      "sha256": "<sha256 of the image file bytes>"
    }
  ]
}
```

| Field | Meaning |
|-------|---------|
| `odrVersion` | Version of obsidian-demo-recorder that produced the run (from `package.json`) |
| `generatedAt` | ISO-8601 timestamp of the manifest write |
| `script.id` / `script.file` / `script.hash` | The script's `id`, its file's basename, and a sha256 of its content at run time |
| `stills[].id` | The `screenshot` action's stable `id`, or `null` for sequence-numbered captures |
| `stills[].name` | The action's human-readable `name` (always present) |
| `stills[].file` | Bare filename relative to the manifest's directory (e.g. `dashboard.webp` — never a nested path) |
| `stills[].format` | `png`, `webp`, or `jpeg` |
| `stills[].width` / `height` | Captured pixel dimensions (already include the density factor) |
| `stills[].density` | Effective device scale factor (`1` after a loud 2× fallback) |
| `stills[].clipSelector` | The selector the still was clipped to, or `null` for a full-viewport capture |
| `stills[].sha256` | Hash of the image file bytes, computed when the manifest was written |

**Cache interaction:** on a stills-cache hit the run skips re-capture *and* skips
rewriting the manifest — the existing manifest remains the live record. Use
`--no-cache` to force a fresh run (and a fresh manifest).

**Consumer staleness check (recommended):** the hashes are the contract. To detect stale
assets before publishing, re-hash each file listed in `manifest.json` and compare with the
recorded `sha256` — identical means FRESH, different means STALE, missing file means
MISSING. The `verify` command does exactly this for you; see [CLI reference](/cli/index).

## Timing sidecar

Every successful **video** run also writes `timeline.json` into the output directory — the
*measured* wall-clock span of every card, scene and action, relative to video t=0 (the
**first frame** the screencast produced; the video cannot show anything before it has one).
`--preview` and `--stills` runs capture no video and write none.

This is what lets the [editor's Review mode](/editor#review) map the board onto a real
video: the board's clip positions are *estimates* (a click is assumed 400ms), so without
this file the two disagree. Its `script.hash` uses the same sha256-over-the-script-file
recipe as the stills manifest, which is how the editor tells "matches the script on disk"
from "the script moved on".

```json
{
  "odrVersion": "0.2.0",
  "generatedAt": "2026-10-04T12:00:00.000Z",
  "script": { "id": "my-demo", "file": "my-demo.ts", "hash": "<sha256 of the script file>" },
  "video": { "file": "my-demo.mp4", "captureMs": 8421, "frames": 253, "fps": 30, "clampLostMs": 0 },
  "markers": [
    { "kind": "titleCard", "sceneIndex": -1, "actionIndex": -1, "startMs": 0, "endMs": 2000 },
    { "kind": "action", "sceneIndex": 0, "actionIndex": 0, "type": "open-file", "startMs": 2000, "endMs": 2530 },
    { "kind": "scene", "sceneIndex": 0, "actionIndex": -1, "startMs": 2000, "endMs": 5120 }
  ]
}
```

| Field | Meaning |
|-------|---------|
| `video.file` / `video.captureMs` | The recording this describes, and the wall-clock window the capture covered — from the first frame to the flushed tail. It is *not* the last marker's end: the video runs on past the last action, and comparing the two would report drift on every run. |
| `video.frames` / `video.fps` | Frames written to the encoder. The video's own length is `frames × 1/fps`, so these are what let a consumer check the capture against the file. |
| `video.clampLostMs` | Frames the recorder still **owes** the video: the backlog the catch-up clamp refused to send in one burst (a replay delays the screencast ack and makes Chromium *drop* frames instead), plus time skipped while the encoder's pipe was full. The clamp bounds the *burst*; the debt itself is repaid gradually — at most one frame per arriving frame — and in full when the capture flushes, so on a healthy run this reads `0` by the time the sidecar is written. Non-zero means the video is genuinely short by `clampLostMs` of time. |
| `markers[].kind` | `titleCard`, `endCard`, `scene` or `action` |
| `markers[].sceneIndex` / `actionIndex` | Where in the script the marker belongs (`-1` for cards and scene rows) |
| `markers[].type` | The action's type, for `action` markers |
| `markers[].startMs` / `endMs` | Measured milliseconds from video t=0; a scene spans everything that scene consumed |

**Written only after the final MP4 is rendered** — a sidecar must never outlive the video
it describes. It is deliberately *not* part of the cache key: a cache hit re-renders a
byte-identical raw capture, so the sidecar the original run wrote stays correct. A
recording made before this existed simply has none, and the editor labels its positions
`estimated`.

`obsidian-demo-recorder verify` checks it alongside the stills manifest — see
[CLI reference](/cli/index#verify).

## CardConfig

```typescript
{
  text: string,                  // Title text
  subtitle?: string,             // Subtitle text
  duration?: number,             // Duration in seconds (default: 3)
  background?: string,           // Background color (default: var(--background-primary) or '#1e1e2e')
  color?: string,                // Text color (default: var(--text-normal) or '#cdd6f4')
  accentColor?: string,          // Accent/title color (default: var(--text-accent) or '#cba6f7')
  fontSize?: number,             // Title font size in px (default: 48)
  fontFamily?: string,           // Font family (default: var(--font-interface) or system stack)
}
```

## BackgroundPadding

```typescript
{
  top: number,                     // Pixels above the recording
  bottom: number,                  // Pixels below the recording
  left: number,                    // Pixels to the left of the recording
  right: number,                   // Pixels to the right of the recording
}
```

Used with `--padding "top,right,bottom,left"` or when constructing a `BackgroundConfig` programmatically.

## BackgroundConfig

```typescript
{
  imagePath?: string,              // Path to desktop wallpaper image
  color?: string,                  // Solid background color (e.g. "#2d2d2d")
  shadow?: boolean,                // Window drop shadow (default: true)
  padding?: number | {             // Background padding (default: 40)
    top: number,
    bottom: number,
    left: number,
    right: number,
  },
  shadowBlur?: number,             // gblur sigma (default: 12)
  shadowOpacity?: number,          // Shadow opacity 0-1 (default: 0.45)
  shadowOffsetX?: number,          // Horizontal shadow offset px (default: 6)
  shadowOffsetY?: number,          // Vertical shadow offset px (default: 6)
}
```

## VaultConfig

```typescript
{
  files?: FileEntry[],           // Files to create
  plugin?: {                     // Local plugin to install (via --plugin-path)
    id: string,
    sourceDir: string,
  },                             // Note: community plugins are installed via setup.plugins instead
  settings?: Record<string, unknown>,
  corePlugins?: Record<string, boolean>,
}
```

## FileEntry

```typescript
{
  path: string,                  // Relative path (e.g. 'Notes/Meeting.md')
  content: string,               // File content (raw markdown)
}
```

## ObsidianSettings

```typescript
{
  themeMode?: 'light' | 'dark',  // Base theme (maps to appearance.json 'theme')
  theme?: string,                // CSS theme name (maps to appearance.json 'cssTheme')
  baseFontSize?: number,         // Base font size in pixels
  readableLineLength?: boolean,  // Constrain line length for readability
  showFrontmatter?: boolean,     // Show frontmatter in editing mode
  [key: string]: unknown,        // Any other Obsidian setting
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
files:                           # Files to create
  - path: string                 #   Relative path
    content: string              #   File content
settings:                        # Obsidian core settings
  key: value
corePlugins:                     # Core plugins (Record<string, boolean>)
  backlinks: true
  outline: false
```

Note: The vault config file provides `files`, `settings`, and `corePlugins`. Plugin installation is configured in the script's `setup` block, not in the vault config.

## Obsidian settings reference

### Appearance

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `themeMode` | string | `'dark'` | Base theme: `'light'` or `'dark'` (maps to `appearance.json` `theme`). Seeds the vault before recording; the [`theme` action](/reference/actions#theme) flips it mid-run, and the last call wins |
| `theme` | string | `'obsidian'` | CSS theme name (maps to `appearance.json` `cssTheme`). The named theme must be installed — via `setup.themes` — or the switch fails loud; a bare name pointing at nothing silently falls back to the default (that is Obsidian's behavior, so `setup.themes` exists to prevent it) |
| `baseFontSize` | number | `16` | Base font size in pixels |
| `interfaceFontSize` | number | `14` | UI font size in pixels |
| `accentColor` | string | `''` | Accent color hex |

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

Core plugins are controlled via `corePlugins: Record<string, boolean>` in the script or vault config. Set `true` to enable, `false` to disable. Plugins not listed default to enabled (Obsidian's own behavior).

Common core plugins: `file-explorer`, `global-search`, `switcher`, `graph`, `backlinks`, `outline`, `word-count`, `daily-notes`, `templates`, `command-palette`, `editor-status`, `bookmarks`, `tag-pane`, `page-preview`, `starred`, `outline`, `wiki-links`, `file-recovery`.

The `sync` plugin is always disabled by default to prevent login prompts during recording.

## CLI options reference

### Global

| Option | Description |
|--------|-------------|
| `--help` | Show help |
| `--version` | Show version |

### record

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--vault <path>` | string | — | Use an existing vault directory |
| `--vault-config <path>` | string | — | Vault config file (YAML) |
| `--plugin-path <path>` | string | — | Install plugin from local build directory — see [Plugin demo guide](/guides/plugin-demo) |
| `--obsidian-path <path>` | string | auto-detect | Path to Obsidian binary |
| `--obsidian-command <cmd>` | string | — | Custom launch command (e.g. `flatpak run md.obsidian.Obsidian`) |
| `--cdp-port <port>` | number | `9333` | CDP debugging port |
| `--fps <n>` | number | `30` | Output frame rate |
| `--resolution <WxH>` | string | `1024x640` | Output resolution (used only when the script declares no `width`/`height`) |
| `--width <px>` | number | — | Output width in pixels (overrides script and `--resolution`) |
| `--height <px>` | number | — | Output height in pixels (overrides script and `--resolution`) |
| `--output-dir <path>` | string | `./output/<id>/` | Output directory |
| `--no-cursor` | boolean | `false` | Hide the DOM cursor overlay |
| `--no-overlay` | boolean | `false` | Hide keyboard annotation overlays |
| `--screenshots` | boolean | `false` | Capture per-scene screenshots |
| `--verbose` | boolean | `false` | Show detailed logging |
| `--quiet` | boolean | `false` | Quiet mode (errors only) |
| `--plugin-timeout` | number | `30000` | Max wait for plugin load (ms) — see [Plugin demo guide](/guides/plugin-demo) |
| `--action-delay <ms>` | number | `300` | Delay after each action |
| `--scene-delay <ms>` | number | `1000` | Delay after each scene |
| `--crf <n>` | number | `23` | x264 CRF (lower = higher quality/larger file) |
| `--preset <name>` | string | `ultrafast` | x264 preset (`ultrafast` … `medium`) |
| `--background <path>` | string | — | Desktop wallpaper image behind the recording |
| `--background-color <hex>` | string | — | Solid desktop background color (e.g. `#2d2d2d`) |
| `--no-shadow` | boolean | `true` | Disable window drop shadow on background |
| `--padding <px>` | string | `40` | Background padding: one number (uniform), or comma-separated `top,right,bottom,left` or `vertical,horizontal` |
| `--no-cache` | boolean | `false` | Force re-record, ignoring cached raw and rendered output |
| `--no-frame-duplication` | boolean | `false` | Disable frame duplication |
| `--partial` | boolean | `false` | Keep partial output on failure |

### gif

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--fps <n>` | number | `12` | GIF frame rate |
| `--width <n>` | number | `800` | GIF width (height auto-scaled) |
| `--no-loop` | boolean | `false` | Disable looping |

## Environment variables

| Variable | Overrides |
|----------|-----------|
| `OBSIDIAN_PATH` | `--obsidian-path` |
| `CDP_PORT` | `--cdp-port` |
