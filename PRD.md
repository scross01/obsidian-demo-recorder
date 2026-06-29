# PRD: obsidian-demo-recorder

> **Status:** v0.2
> **Created:** 2026-06-27
> **Author:** Stephen Cross

---

## 1. Purpose & Vision

**obsidian-demo-recorder** is an open-source CLI tool that records scripted interactions with Obsidian and produces polished demo videos, animated GIFs, and training content.

It fills a gap: Obsidian plugin developers and content creators currently have no standardised way to create repeatable, high-quality demo recordings. The tool turns a TypeScript script into a deterministic screen recording — no manual screen capture, no video editing, no flaky keyboard macros.

**Vision:** Become the *de facto* standard for producing Obsidian demo content — plugin showcases, tutorial videos, release announcements, documentation GIFs, and training material. Eventually generalise to any Electron app.

---

## 2. Problem Statement

| Who | Pain |
|-----|------|
| **Plugin developers** | Need polished demos for README, plugin listings, and release notes. Manual recording is slow, non-repeatable, and breaks across Obsidian versions. Updating a demo after a feature change means re-recording the entire video. |
| **Content creators** | Making tutorial videos requires multiple takes, manual cursor positioning, and video editing to add annotations. Each take is slightly different, making results inconsistent. |
| **Documentation writers** | Need animated GIFs showing feature X working. Re-recording after a bug fix means starting from scratch. Maintaining a library of demo GIFs across versions is manual and error-prone. |
| **Training teams** | Enterprise Obsidian deployments need training videos. These become stale as the product evolves. Updating requires re-recording, not just editing a script. |

**Current workaround:** Record the screen manually with QuickTime/OBS, hope the cursor lands in the right place, edit in post. Not repeatable, not scriptable, not idempotent. Each recording is slightly different. Updating a demo means re-recording from scratch — there's no way to "edit" a recording and re-render.

**What changes with automation:** Scripts are the source of truth. Update a script, re-run it, get a new video with the same timing, cursor paths, and visual style. Insert a new scene into an existing script. Let AI generate a first draft, review it, then produce the final video. The demo becomes a maintainable artifact, not a one-shot recording.

---

## 3. Target Users

1. **Obsidian plugin developers** — primary audience. Want quick, repeatable demo GIFs/MP4s for their plugin's README and listing.
2. **Obsidian theme developers** — want to showcase themes with realistic content.
3. **Technical writers** — creating documentation with animated examples.
4. **Training / onboarding teams** — producing training videos for enterprise Obsidian deployments.
5. **Content creators** — YouTube/social media content about Obsidian workflows.

---

## 4. Features

### 4.1 Core Features

| Feature | Description |
|---------|-------------|
| **Script DSL** | Declarative scene/action language (TypeScript) to describe what happens in the recording. |
| **CDP screencast → MP4** | Frames captured via Chrome DevTools Protocol piped to ffmpeg. No system permissions required. |
| **Frame duplication** | Corrects CDP's variable frame rate by duplicating frames during static periods — video timing matches script timing. |
| **DOM cursor overlay** | Fake cursor arrow with smooth CSS transitions, visible in the recording. Click ripple highlights (blue = left, green = right). |
| **Vault setup** | Create a fresh demo vault from a config file, or point at an existing vault. |
| **Isolated Obsidian instance** | Launches Obsidian with `--user-data-dir` for a clean, reproducible environment. |
| **CLI entry point** | `obsidian-demo-recorder record <script>` — one command to record. Install via `npm link` from GitHub. |
| **Scene-based scripts** | Scripts are sequences of named scenes, each with actions, durations, and optional narration hooks. |
| **Action types** | `type`, `press`, `click`, `right-click`, `dblclick`, `hover`, `mouse-move`, `mouse-click`, `fill`, `select`, `wait`, `wait-for`, `evaluate`, `command`, `open-file`, `focus-editor`, `overlay-show/hide`, `cursor-hide/show`, `scroll`, `scroll-to`, `screenshot`, `transition`. |
| **GIF conversion** | `obsidian-demo-recorder gif` command converts MP4 → optimised GIF with configurable FPS, width, and loop settings. |
| **Drag & drop** | `drag` action for drag-and-drop interactions — move from one element/coordinate to another. Supports element selectors and absolute coordinates. |
| **Double-click** | `dblclick` action for entering edit mode, renaming files, selecting words. |
| **Fill** | `fill` action sets input value directly (bypasses keystroke simulation) — ideal for search fields and form inputs. |
| **Select** | `select` action for dropdown/select elements. |
| **Wait-for** | `wait-for` action waits for an element to appear, text to appear, or a condition to be met — replaces fragile timeout-based waits. |
| **Scroll-to** | `scroll-to` action scrolls an element into view. |
| **Keyboard combos** | `press` supports modifier combos: `Control+Shift+P`, `Meta+e`, `Alt+Enter`. Also supports repeat: `press` + `Enter` 3 times. |
| **Script macros** | Reusable named action sequences defined once and referenced by name in any scene. |
| **Title/end card themes** | Customizable colors, fonts, background, and layout for title and end cards. |
| **Script setup block** | `setup` block in defineScript() for vault files, plugins, theme, settings, and window layout. |
| **Cross-platform keybindings** | `open-command-palette` and `open-switcher` use `Meta+` on macOS and `Control+` on Windows/Linux. |
| **Natural cursor movement** | `mouse-move`, `mouse-click`, and `move-cursor-to` support `movement: 'natural'` — quadratic bezier curve with ease-in-out timing for realistic mouse paths. Default movement style. |
| **Deferred recording** | When plugins or themes need installation via UI automation, the screencast is deferred until setup completes — viewers see only the demo, not the setup phase. |
| **Script-level vault overrides** | `setup.vault.files` lets scripts add or override vault files directly, merging with `--vault-config` file contents. |
| **YAML vault config** | Vault config files support both YAML and JSON formats. `--vault-config vault.yaml` works out of the box. |
| **Theme installation** | Install and activate community themes automatically via Obsidian's built-in theme browser UI. Listed in `setup.themes`. |
| **Recording statistics** | After recording completes, a summary shows scene count, action count, script duration, and elapsed wall-clock time. |
| **Multi-resolution CLI override** | `--width` and `--height` CLI options override the script's viewport dimensions, enabling multi-resolution output from a single script. |
| **Leveled logging** | `--quiet` (errors only), default (normal), and `--verbose` (per-action details) log levels. |

### 4.2 Obsidian-Specific Actions

| Feature | Description |
|---------|-------------|
| **open-command-palette** | Opens Obsidian's command palette (Cmd+P / Ctrl+P). |
| **open-switcher** | Opens the quick file switcher (Cmd+O / Ctrl+O). |
| **toggle-view** | Toggle between source mode and live preview / reading view. Supports explicit `mode` parameter. |
| **focus-sidebar** | Focus the left or right sidebar panel. |
| **open-panel** | Open a sidebar panel by name (backlinks, outline, tags, bookmarks, etc.). |
| **selector constants** | Runtime library of named Obsidian CSS selectors (`SELECTORS.EDITOR`, `.LEFT_SIDEBAR`, etc.) — update once when Obsidian changes, all scripts benefit. |
| **Plugin install** | Install community plugins via Obsidian's built-in UI automation. Search, install, and enable plugins as part of the setup phase. |
| **Obsidian settings preset** | Pre-configure Obsidian settings (theme, font size, readable line length) for consistent look. |

### 4.3 Helper Actions

| Feature | Description |
|---------|-------------|
| **open-and-focus** | Open a file, wait for load, and focus the editor (combines 3 actions). |
| **type-in-file** | Open a file, focus editor, and type text (combines 4 actions). |
| **move-cursor-to** | Animate cursor from current position to target (choreography helper). |

### 4.4 Configuration & Extended Features

| Feature | Description |
|---------|-------------|
| **Vault config file** | Declarative vault structure (files, content, plugin settings) in YAML or JSON. |
| **Plugin install** | Install plugins from Obsidian's community plugin catalog via UI automation, or place custom plugins manually in the vault's `.obsidian/plugins/` directory. |
| **Obsidian settings preset** | Pre-configure Obsidian settings (theme, font size, readable line length) for consistent look. |

### 4.5 Future / Experimental

| Feature | Description |
|---------|-------------|
| **TTS narration** | Generate voiceover from script narration text (edge-tts / OpenAI TTS). |
| **Subtitle/caption generation** | Auto-generate SRT subtitles from narration text. |
| **Overlay annotations** | Callout boxes with arrows pointing to specific UI elements. |
| **Scene-level scripts** | Record scenes as independent scripts, stitch together in post-production. |
| **Hot reload** | Watch mode: re-record when script or vault files change. |
| **Baseline snapshots** | Compare recordings against a baseline to detect visual regressions. |
| **General Electron support** | Extend beyond Obsidian to any Electron app via CDP. |
| **Interactive mode** | Record live interactions and export as a replayable script. |
| **Diff recordings** | Record "before" and "after" to show what changed in a release. |

---

## 5. Architecture

```
obsidian-demo-recorder/
├── src/
│   ├── cli/              # CLI entry point (commander/yargs)
│   ├── harness/          # Obsidian launch, CDP session, ffmpeg pipe
│   ├── runner/           # Script executor (scene → action → Playwright)
│   ├── cursor/           # DOM cursor overlay + click highlights
│   ├── overlay/          # Keyboard annotation overlays
│   ├── vault/            # Vault setup from config or existing path
│   ├── script/           # Script types, loader (TS), validator
│   └── utils/            # Sleep, HTTP helpers, regex cache
├── templates/            # Default vault config templates
├── docs/
│   ├── SCRIPTING.md      # Full scripting reference
│   ├── VAULT-CONFIG.md   # Vault configuration reference
│   └── EXAMPLES.md       # Example scripts
└── bin/
    └── obsidian-demo-recorder  # CLI shim
```

### Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **Recording method** | CDP `Page.startScreencast` → ffmpeg | No system permissions needed. Works on macOS/Linux/Windows. Page-only capture (no desktop). |
| **Frame timing** | Frame duplication in real-time | Fixes CDP's variable frame rate without post-processing. Simpler than timestamp-based reconstruction. |
| **Script format** | TypeScript only | Full programmatic power. Target users are plugin developers who already know TS. YAML adds parser complexity without proportional value. |
| **Script execution** | tsx (esbuild) | User scripts run via tsx as child processes. `defineScript()` import resolves from tool's dependencies. |
| **Cursor system** | DOM overlay (CSS + SVG) | Visible in CDP screencast. Smooth transitions via CSS. No OS-level cursor needed. |
| **Isolation** | `--user-data-dir` per run | Clean Obsidian state. No interference with user's real vault. |
| **Output** | MP4 (libx264) + optional GIF | MP4 for quality/size. GIF for READMEs and web. |

---

## 6. CLI Interface

```bash
# Record a TypeScript script
obsidian-demo-recorder record scripts/my-plugin-demo.ts

# Record with an existing vault
obsidian-demo-recorder record scripts/demo.ts --vault ~/my-vault

# Record with a vault config (creates fresh vault)
obsidian-demo-recorder record scripts/demo.ts --vault-config vault.yaml

# Convert to GIF
obsidian-demo-recorder gif output/my-plugin-demo/my-plugin-demo.mp4

# Validate a script without recording
obsidian-demo-recorder validate scripts/demo.ts

# Check environment and prerequisites
obsidian-demo-recorder doctor

# Show help
obsidian-demo-recorder --help
```

### CLI Options

| Option | Description | Default |
|--------|-------------|---------|
| `--vault <path>` | Use an existing vault directory | (creates temp vault) |
| `--vault-config <path>` | Vault config file (YAML/JSON) to generate a fresh vault | — |
| `--plugin-path <path>` | Install plugin from local build directory | — |
| `--obsidian-path <path>` | Path to Obsidian binary | auto-detect |
| `--obsidian-command <cmd>` | Custom launch command (e.g. `flatpak run md.obsidian.Obsidian`) | — |
| `--cdp-port <port>` | CDP debugging port | 9333 |
| `--fps <n>` | Output frame rate | 30 |
| `--resolution <WxH>` | Output resolution | 1024x640 |
| `--width <px>` | Output width in pixels (overrides script and `--resolution`) | — |
| `--height <px>` | Output height in pixels (overrides script and `--resolution`) | — |
| `--output-dir <path>` | Output directory | `./output/<script-name>/` |
| `--no-cursor` | Hide the DOM cursor overlay | false |
| `--no-overlay` | Hide keyboard annotation overlays | false |
| `--screenshots` | Capture per-step screenshots | false |
| `--verbose` | Detailed logging (per-action details) | false |
| `--quiet` | Quiet mode (errors only) | false |
| `--plugin-timeout <ms>` | Max wait for plugin load (ms) | `30000` |
| `--frame-duplication` | Duplicate frames for correct timing | `true` |
| `--no-frame-duplication` | Disable frame duplication | `false` |
| `--partial` | Keep partial output on failure | false |

---

## 7. Scripting DSL

### 7.1 TypeScript Script

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'my-plugin-demo',
  title: 'My Plugin — Feature Showcase',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  // Optional: pre-recording setup
  setup: {
    plugins: ['dataview', 'templater'],
    themes: ['Minimal'],
    settings: { themeMode: 'dark', readableLineLength: true, spellcheck: false },
    hideLeftSidebar: true,
    hideRightSidebar: true,
    hideRibbon: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'My Plugin',
    subtitle: 'Amazing features for Obsidian',
    duration: 3,
  },

  scenes: [
    {
      id: 'open-file',
      name: 'Open a note with tasks',
      actions: [
        { type: 'open-file', name: 'My Notes' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
      ],
    },
    {
      id: 'type-tasks',
      name: 'Type some tasks',
      actions: [
        { type: 'type', text: 'TODO Buy groceries', delay: 40 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'DOING Write report', delay: 40 },
        { type: 'press', key: 'Enter' },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],

  endCard: {
    text: 'My Plugin',
    subtitle: 'Install from Community Plugins',
    duration: 3,
  },
});
```

### 7.2 Complete Action Reference

| Action | Parameters | Description |
|--------|-----------|-------------|
| `type` | `text`, `delay?`, `selector?` | Type text with per-character delay. Optional selector to click first. |
| `press` | `key`, `repeat?` | Press a keyboard key. Supports modifier combos (`Control+Shift+P`) and repeat count. |
| `click` | `selector`, `offset?` | Click an element. Cursor glides to it. |
| `right-click` | `selector`, `offset?` | Right-click an element. Shows green ripple. |
| `dblclick` | `selector`, `offset?` | Double-click an element (enter edit mode, select word). |
| `hover` | `selector` | Move cursor to element without clicking. |
| `mouse-move` | `x?`, `y?`, `selector?`, `offset?`, `steps?`, `movement?`, `duration?` | Move cursor to absolute coordinates or element. Supports natural bezier movement. |
| `mouse-click` | `x`, `y`, `button?`, `movement?`, `duration?` | Click at absolute coordinates. Supports natural bezier movement. |
| `fill` | `selector`, `text` | Set an input element's value directly (bypasses keystroke simulation). |
| `select` | `selector`, `value` | Select an option in a `<select>` or custom dropdown element. |
| `drag` | `from`, `to`, `steps?` | Drag from one element/coordinate to another. Supports selectors and `{x, y}` coordinates. |
| `wait` | `ms` | Pause for N milliseconds. |
| `wait-for` | `selector?` / `text?` / `fn?`, `timeout?` | Wait for an element to appear, text to show, or a JS condition to be true. |
| `evaluate` | `fn`, `description?` | Run arbitrary JavaScript in the page context. |
| `command` | `id` | Execute an Obsidian command by ID. |
| `open-file` | `name` | Open a file in the editor by basename. |
| `focus-editor` | — | Click the active editor to focus it. |
| `scroll` | `selector`, `direction`, `amount?` | Scroll an element up or down. |
| `scroll-to` | `selector` | Scroll an element into view. |
| `overlay-show` | `text`, `duration?` | Show a keyboard annotation overlay. |
| `overlay-hide` | — | Hide the annotation overlay. |
| `cursor-hide` | — | Hide the DOM cursor. |
| `cursor-show` | — | Show the DOM cursor. |
| `screenshot` | `name` | Capture a named screenshot. |
| `transition` | `style`, `duration?` | Scene transition marker. Informational — pauses for `duration` seconds. Use `wait` for simple pauses. |
| | | |
| **Obsidian-specific** | | |
| `open-command-palette` | — | Open Obsidian's command palette (Cmd+P / Ctrl+P). |
| `open-switcher` | — | Open the quick file switcher (Cmd+O / Ctrl+O). |
| `toggle-view` | `mode?` | Toggle source/preview. Optional `mode` to set explicitly (`'source'` or `'preview'`). |
| `focus-sidebar` | `side?` | Focus left or right sidebar (default: left). |
| `open-panel` | `panel` | Open a sidebar panel (backlinks, outline, tags, bookmarks, graph, search). |
| | | |
| **Helpers** | | |
| `open-and-focus` | `name` | Open a file, wait for it to load, and focus the editor (combines 3 actions). |
| `type-in-file` | `name`, `text`, `delay?` | Open a file, focus editor, and type text (combines 4 actions). |
| `move-cursor-to` | `selector` / `{x, y}` | Animate cursor from current position to target (choreography helper). |

---

## 8. Vault Configuration

### 8.1 Fresh Vault (via config)

```yaml
# vault.yaml
files:
  - path: Notes/My Note.md
    content: |
      # My Note

      TODO Write the quarterly report
      DOING Review pull requests
      DONE Deploy v2.0

  - path: Projects/Active.md
    content: |
      # Active Projects

      TODO Prepare presentation
      TODO Update documentation

settings:
  readableLineLength: true
  spellcheck: false

corePlugins:
  sync: false
  backlinks: true
```

### 8.2 Existing Vault

```bash
npx obsidian-demo-recorder record demo.ts --vault ~/my-obsidian-vault
```

The tool copies the vault to a temp directory to avoid modifying the original.

---

## 9. Competitive Landscape

### 9.1 Direct Competitors — Demo Recording Tools

| Tool | Approach | Strengths | Weaknesses | OSS? |
|------|----------|-----------|------------|------|
| **VHS (charmbracelet/vhs)** | Declarative tape-file DSL → terminal GIF/MP4. `npx vhs demo.tape` | Best UX model: script → recording. Clean DSL, GIF/MP4 output. | Terminal only — no GUI/Electron support. | ✅ |
| **Argo** | Playwright scripts → demo videos with AI voiceover, subtitles, zoom. `npx @argo-video/cli demo` | Closest competitor: Playwright → video. AI voiceover, cursor overlay, zoom effects, background music. | Web-only (not Electron). No Obsidian-specific actions. Requires AI API keys for voiceover. | ✅ |
| **makedemo** | AI + Playwright: navigates websites automatically, produces MP4. | Zero scripting needed — AI explores for you. | Unpredictable output. Web-only, not Electron. Slow. | ✅ |
| **KoCreator** | Two-phase: Playwright screenshots + narration → video assembly. | Decouples capture from production. Good for narrated demos. | Requires separate Playwright script. Manual narration files. Complex pipeline. | ✅ |
| **HowdyGo** | Browser extension: click through app, edit steps, export GIF/interactive demo. | Interactive demos + GIF export, step-by-step editing. | SaaS (paid). Browser-only, not Electron. | ❌ SaaS |
| **ngram** | Screen recording → AI generates scripted, branded demo. | AI-powered branding and editing. | SaaS. Not for Electron apps. | ❌ SaaS |

### 9.2 Adjacent — Screen Recording Libraries

| Tool | Approach | Strengths | Weaknesses | OSS? |
|------|----------|-----------|------------|------|
| **puppeteer-screen-recorder** | CDP `Page.startScreencast` → ffmpeg MP4. npm package. | MP4 output, CDP capture, follows navigation. Updated Oct 2024. | Puppeteer-only (not Playwright). No script DSL — manual API only. No cursor overlay. | ✅ |
| **playwright-video** | CDP screencast → ffmpeg. `saveVideo(page, path)` API. | Simple API, MP4 output. | **Unmaintained** (2020, last publish). Compatibility issues with modern Playwright. | ✅ |
| **Playwright built-in video** | `browser.newContext({ recordVideo })` → WebM. | Native, zero-config, full API. | WebM only (needs ffmpeg→MP4). Designed for test artifacts, not polished demos. | ✅ |
| **Screenwire** | Native Electron recorder: ScreenCaptureKit (macOS) + WASAPI (Windows). | No node-gyp, native APIs. | New/unproven. Requires OS screen recording permissions. No scripting. | ✅ |
| **screencapturekit** (npm) | macOS ScreenCaptureKit Node.js wrapper. | Native performance, macOS-optimized. | macOS only. Requires permissions. No scripting. | ✅ |

### 9.3 Adjacent — Code Generation Tools

| Tool | Approach | Relevance |
|------|----------|-----------|
| **Playwright Codegen** | Records browser interactions → generates Playwright test code. | Great for *creating* scripts from manual interaction. Produces code, not video. |
| **Chrome DevTools Recorder** | Records flows → JSON format → replay via puppeteer-replay. | JSON step objects (type/target/offset) — good model for DSL design. |
| **Puppeteer Recorder** | Chrome extension → generates Puppeteer scripts from recordings. | Similar concept — record once, replay as video. |

### 9.4 Obsidian-Specific Tools

**None found.** No dedicated tool exists for recording Obsidian demos. The community uses:
- **CDP testing** (Obsidian + `--remote-debugging-port`) — validated approach for automation.
- **Manual recording** (QuickTime/OBS) — current workaround for demo videos.
- **desktopCapturer** (Electron plugin API) — attempted by users but blocked by Obsidian's security model (`getDisplayMedia()` throws `NotSupportedError`).

### 9.5 npm Packages Discovered

| Package | Purpose | Status |
|---------|---------|--------|
| `puppeteer-screen-recorder` | CDP → MP4 | Active (Oct 2024) |
| `playwright-video` | CDP → MP4 | **Unmaintained** (2020) |
| `screencapturekit` | macOS native recording | Active |
| `gif-capture` | — | Does not exist |
| `demo-fairy` | — | Does not exist |
| `makedemo` | AI demo generator | Active |

### 9.6 Key Differentiators — Why This Tool is Unique

**obsidian-demo-recorder** is the only tool that combines:

1. **Obsidian-native** — understands Obsidian commands, vault structure, plugin lifecycle, sidebar views. No other tool targets Obsidian.
2. **Scriptable DSL** — full TypeScript scripting (not manual recording). VHS is closest but terminal-only.
3. **Repeatable** — idempotent vault setup + deterministic actions = same output every time.
4. **Production-quality output** — MP4/GIF with correct timing (frame duplication), cursor visibility, click highlights, overlays.
5. **Zero-config** — `obsidian-demo-recorder record demo.ts` just works.
6. **No system permissions** — CDP screencast needs no screen recording permissions on macOS.
7. **Obsidian-specific actions** — first-class `open-command-palette`, `toggle-view`, `open-panel`, `focus-sidebar`, `open-switcher`.
8. **Compound helpers** — `open-and-focus`, `type-in-file`, `move-cursor-to` reduce boilerplate.
9. **Script macros** — reusable action sequences defined once, used everywhere.

**No existing tool covers all nine.** The closest are:
- **VHS** (same philosophy, terminal-only) — closest in UX and concept
- **Argo** (Playwright → demo video with AI voiceover) — closest in approach
- **puppeteer-screen-recorder** (CDP → MP4, but no DSL, no Obsidian support)
- **KoCreator** (screenshots → video, but complex pipeline)

### 9.7 Technical Insights from Research

1. **CDP `Page.startScreencast` is the proven approach** — used by puppeteer-screen-recorder, Playwright video, and our own system. Industry standard.
2. **Storybook CSF format** is the best model for the scripting DSL — default export = config, named exports = scenes, play functions = automation steps.
3. **cosmiconfig** is the industry standard for CLI config loading — supports JSON, YAML, TOML, JS/TS modules. (Used for vault config files only.)
4. **tsup** is the recommended bundler for TypeScript CLIs — zero-config, handles shebang, ESM/CJS.
5. **Commander.js** preferred over yargs for TypeScript CLIs — cleaner types, simpler API.
6. **Two-phase approach** (capture → produce) is popular for narrated demos — KoCreator and Purple Owl use this pattern.
7. **Frame duplication** (our innovation) is not used by any existing tool — competitive advantage.

---

## 10. Technical Decisions

### 10.1 Recording Pipeline

```
Script (TypeScript)
    ↓
SceneRunner (Playwright actions)
    ↓
Obsidian (Electron app via CDP)
    ↓
Page.startScreencast (CDP) → PNG frames
    ↓
Frame duplication (timing correction)
    ↓
ffmpeg (image2pipe → libx264 MP4)
    ↓
Output: MP4 (+ optional GIF conversion)
```

### 10.2 Why CDP Screencast (not other methods)

| Method | Verdict |
|--------|---------|
| **CDP `Page.startScreencast`** | ✅ Chosen. No system permissions, page-only capture, works everywhere. |
| **`screencapture` (macOS)** | ❌ Requires accessibility permissions, macOS-only, captures full window including chrome. |
| **`ffmpeg avfoundation`** | ❌ Captures entire desktop, not just the app. |
| **`page.screenshot()` interval** | ❌ Too CPU-heavy at 30fps, causes flickering. |
| **Electron `desktopCapturer`** | ❌ Requires modifying the app or using a fork. |

### 10.3 Script Validation (Pre-flight Checks)

Before recording, the tool validates:

1. **Script syntax** — TypeScript compiles without errors.
2. **Obsidian binary exists** — at configured path or auto-detected.
3. **ffmpeg installed** — required for video encoding.
4. **CDP port available** — no other process using the configured port.
5. **Vault config valid** — file paths, content encoding, plugin references.

Fail fast with clear error messages:
```
❌ Script validation failed:

  1. obsidian not found at /Applications/Obsidian.app
     → Set OBSIDIAN_PATH or install Obsidian

  2. ffmpeg not found in PATH
     → Install: brew install ffmpeg

  3. Plugin build artifacts missing
     → Run: npm run build
     → Or skip with: --no-build
```

---

## 11. Roadmap

### v0.1 — Base Framework MVP ✅

- [x] Extract from TODOseq into independent npm package
- [x] CLI with commander.js
- [x] `obsidian-demo-recorder` bin entry (via `npm link`)
- [x] Script validation (pre-flight checks)
- [x] TypeScript script loader with `defineScript()` (via tsx)
- [x] CDP screencast → ffmpeg pipeline
- [x] Frame duplication for correct timing (with `--no-frame-duplication` opt-out)
- [x] DOM cursor overlay with click highlights
- [x] Keyboard annotation overlays
- [x] Basic action types: `type`, `press`, `click`, `right-click`, `hover`, `mouse-move`, `mouse-click`, `wait`, `wait-for`, `evaluate`, `command`, `open-file`, `focus-editor`, `scroll`, `screenshot`
- [x] Advanced action types: `dblclick`, `fill`, `select`, `drag`, `scroll-to`
- [x] `press` with modifier combos and repeat count
- [x] Obsidian-specific actions: `open-command-palette`, `open-switcher`, `toggle-view`, `focus-sidebar`, `open-panel`
- [x] Vault setup from config or existing path
- [x] Isolated Obsidian instance with `--user-data-dir`
- [x] Error recovery with partial video support (`--partial`)
- [x] `obsidian-demo-recorder doctor` pre-flight checks
- [x] README with quick start guide
- [x] Standardize cursor element ID (`odr-cursor`)
- [x] Standardize import path (`obsidian-demo-recorder`)

### v0.2 — Core Features (General Release)

- [x] Script macros (reusable action sequences)
- [x] `obsidian-demo-recorder` selector constants library
- [x] Title/end card customization (colors, fonts, layout)
- [x] GIF conversion command
- [ ] Multi-resolution recording
- [x] Vault config file format (YAML)
- [x] Plugin install from Obsidian community catalog (via UI automation) or manual placement
- [x] `--vault` flag for existing vaults
- [x] Obsidian settings preset (theme, font, layout)
- [x] Script `setup` block for pre-recording configuration
- [x] Helper actions: `open-and-focus`, `type-in-file`, `move-cursor-to`
- [x] Cross-platform keybindings for Obsidian actions
- [x] `wait-for` with text matching
- [x] `drag` with coordinate support
- [x] `click` and `dblclick` with offset support
- [x] Multi-resolution recording (`--width`/`--height` CLI override)

### v1.0 — Directional Roadmap

- [ ] TTS narration integration
- [ ] Subtitle/caption generation
- [ ] Hot reload (watch mode)
- [ ] Baseline snapshot comparison
- [ ] General Electron app support (experimental)
- [ ] Interactive record mode (record → export script)

---

## 12. Open Questions

1. **How to handle flaky Obsidian startup?** — Plugin load times vary. Need robust retry/wait logic in the harness.
2. **Mobile recording?** — CDP works over USB debugging on Android. iOS is locked down. Low priority.
3. **Pricing model?** — Fully open source (MIT). No SaaS component. Community-driven.
4. **npm scope?** — `@obsidian-demo-recorder/recorder` or `obsidian-demo-recorder`? Leaning unscoped for discoverability.
5. **Script compilation strategy?** — Use `tsx` to run user scripts as child processes. User writes `import { defineScript } from 'obsidian-demo-recorder'` — tsx resolves this from the tool's installed dependencies. The script's default export is the VideoScript object.
6. **Multi-window support?** — Some demos require multiple Obsidian windows (e.g., showing sync between devices). Low priority but worth designing for.
7. **Element timeout defaults?** — Should `wait-for` have a default timeout (e.g., 10s) or fail immediately if element not found? Default timeout is more forgiving.

---

## 13. Error Recovery

Recording failures are handled gracefully:

1. **Script action fails** (selector not found, timeout exceeded):
   - Stop CDP screencast
   - Flush ffmpeg stdin (saves partial video if any frames were captured)
   - Kill Obsidian process
   - Report the failed action with context

2. **Obsidian crashes or CDP disconnects**:
   - Detect disconnection via CDP session event
   - Stop ffmpeg gracefully
   - Report the error with last successful action

3. **ffmpeg fails** (encoding error, disk full):
   - Capture ffmpeg stderr
   - Report the encoding error with ffmpeg's output
   - Keep any partial output file

**Partial video:**
When a script fails, any frames already captured are saved. The user can choose to keep the partial video for debugging:
```bash
obsidian-demo-recorder record demo.ts --partial
```

---

## 14. Competitive Analysis — Lessons Learned

### What VHS does well (that we should adopt)

| VHS Feature | Our Equivalent | Status |
|-------------|---------------|--------|
| **One-line-per-command syntax** | Our action-based DSL | ✅ Similar philosophy |
| **Repeat counts** (`Enter 3`) | `press` with `repeat` param | ✅ Implemented |
| **Wait for pattern** (`Wait /regex/`) | `wait-for` with `text` / `fn` param | ✅ Implemented |
| **Source include** (`Source other.tape`) | Script `import` / macros | ✅ Implemented |
| **Record mode** (`vhs record`) | `obsidian-demo-recorder record --interactive` | 📋 Planned v1.0 |
| **Themes** (`Set Theme`) | Title card themes | ✅ Implemented |
| **Publish** (`vhs publish`) | GitHub Pages deployment | 📋 Planned v1.0 |
| **Clipboard** (`Copy`/`Paste`) | Not needed (Obsidian handles internally) | ❌ N/A |

### Key differentiators vs competitors

1. **Only tool targeting Obsidian** — no competition in the Obsidian-specific demo recording space
2. **DOM cursor overlay** — unique approach visible in CDP screencast (no other tool does this)
3. **Frame duplication** — industry-first timing correction for CDP screencast
4. **Script macros** — reusable action sequences (VHS has `Source`, we have `macros`)
5. **Obsidian-specific actions** — first-class `open-command-palette`, `toggle-view`, etc.
6. **Compound helpers** — `open-and-focus`, `type-in-file` reduce script verbosity
