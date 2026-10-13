# CLI Reference

## Invocation

Every command below works under either name — they are the same binary:

```bash
obsidian-demo-recorder record demo.ts   # the package name, always available
odr record demo.ts                      # shortcut, same binary, same flags
```

`odr` is a convenience alias only. The project name `obsidian-demo-recorder`
is never shortened, and `ODR` is not used as a name anywhere in the product.

## Commands

### record

Record a script to MP4.

```bash
obsidian-demo-recorder record <script> [options]
```

| Argument | Description |
|----------|-------------|
| `<script>` | Path to a `.ts` script file |

### gif

Convert an MP4 to optimised GIF.

```bash
obsidian-demo-recorder gif <input> [options]
```

| Argument | Description |
|----------|-------------|
| `<input>` | Path to an MP4 file |

### validate

Validate a script without recording.

```bash
obsidian-demo-recorder validate <script>
```

Loads the script through the real loader (surfacing TypeScript compilation errors) and checks its basic shape — a script `id` and at least one scene. Action-level errors (unknown action types, unresolvable targets) surface at record time.

### review

Open a recording synced to its script timeline in the browser.

```bash
obsidian-demo-recorder review <script> [options]
```

Starts the same editor server as [`editor`](#editor) and opens the browser at `#review`, which lands you straight in [Review mode](/editor#review) with the newest recording loaded — no clicking through the board to find it. The script argument is **required**: with no script there is no output directory to review, so the command would have nothing to say.

Before starting anything it resolves the output directory (`--output-dir`, else `output/<script-name>/`) and prints it, so the directory being reviewed is never a mystery:

- **No recording there** → `✗ No recording to review in <dir>` plus the `record` command that fixes it, exit `1`, and **no browser opens**. The shortcut's real value is not opening an empty player. A directory holding only the `.raw.mp4` cache capture counts as no recording.
- **Recording found** → one line per take (name, size, mtime), then the timing state from [`verify`'s sidecar check](#verify): `exact (timeline.json)`, `estimates only`, `the script changed since this recording`, or `the sidecar's video is gone`. Every one of those is a warning, not a gate — you can always review a recording whose script no longer matches.

A script that no longer parses is **not** a reason to refuse: the video is the artefact under discussion, so the command warns and opens anyway.

Options: `--port <n>` and `--output-dir <dir>`, both shared with `editor`.

### verify

Check recorded assets are still current — the stills manifest and the timing sidecar.

```bash
obsidian-demo-recorder verify <script> [options]
```

Reads the [stills manifest](/reference/config) in the output directory, re-hashes every recorded still against the files on disk, and reports one line per still:

- `✓ FRESH <id> (<file>)` — file exists, hash matches
- `! STALE <id> (<file>)` — file exists, hash differs
- `✗ MISSING <id> (<file>)` — file is gone

followed by a `N fresh, M stale, K missing` summary. Exit code is `0` when every still is fresh and `1` when anything is stale or missing (CI-usable). A missing or unparseable manifest reports `✗ No manifest found in <outputDir> — run the script first` and exits `1`. A changed script prints a `! script changed since manifest was written` header but does not change per-still statuses or the exit code — the per-still hashes are the contract.

It then checks the **timing sidecar** ([`timeline.json`](/reference/config#timing-sidecar)) as a second artifact, using the same three words plus one neutral state:

- `✓ FRESH timeline (<video>)` — the script hash matches and the video it names is present
- `! STALE timeline (<video>)` — the script changed since the sidecar was written
- `✗ MISSING timeline (<video>)` — the sidecar's video is gone
- `— no timing sidecar (<dir>/timeline.json)` — no sidecar here. **Not a failure**: recordings made before the sidecar existed, and every `--stills` run, have none.

The sidecar counts toward the summary and the exit code, with one deliberate asymmetry: a changed script leaves a *still* `FRESH` (the bytes on disk are still what the script produced — whether you still want them is a human judgement) but makes the *sidecar* `STALE`, because a sidecar is a claim about what the script did, and a changed script makes that claim false.

### doctor

Check prerequisites and environment.

```bash
obsidian-demo-recorder doctor
```

Opens with the [branded header](#branded-header).

### editor

Open the [visual script editor](/editor) — a localhost web app with the cutting-room timeline, stills review, and run control.

```bash
obsidian-demo-recorder editor [script] [options]
```

With `--output-dir`, the editor serves that directory instead of `output/<script-name>/` **and** passes the same flag to the recordings it spawns — otherwise RECORD would write to the default directory while the editor displayed yours, and you would review a stale take forever. The override applies to the script given at launch; opening a different script from the browser falls back to `output/<script-name>/` for that script, because a board for one script beside another script’s recordings is a silent mismatch.

Starts an HTTP server bound to `127.0.0.1` (default port `9345`; if busy a free port is chosen and the actual URL is printed), opens the browser, and serves the timeline/stills/runs UI for the given script. The script argument is optional: with no script, the browser opens on the open screen where you can pick a recent script, browse the filesystem, or create a new starter script (see [Visual editor](/editor)). If the editor UI bundle is missing, the command fails fast with `✗ Editor UI not built — run: npm run build:editor` before printing a URL. The RECORD button spawns the same pipeline as `record`; the stills badges reuse the `verify` hash comparison. Pure-data scripts are editable — SAVE regenerates the TypeScript file with a load-back round-trip check. See [Visual editor](/editor).

Full action list: [Actions reference](/reference/actions).

The launch banner is the [branded header](#branded-header).

### cache

Manage the community plugin/theme **asset cache** — release assets (plugin `main.js`/`manifest.json`/`styles.css`, theme `theme.css`) stored under `~/.cache/obsidian-demo-recorder/` (`ODR_CACHE_DIR` overrides the location).

```bash
obsidian-demo-recorder cache list [--kind plugins|themes]
obsidian-demo-recorder cache fetch <plugins|themes> <id-or-name>
obsidian-demo-recorder cache update [<plugins|themes> <id-or-name>]
obsidian-demo-recorder cache remove <plugins|themes> <id-or-name> [--version <tag>]
```

- `list` — a plain-text table of what is stored: kind, key, tag, resolution, size, age.
- `fetch` — resolve a plugin (by id or name) or theme (by name) against Obsidian's community index and download its **latest** release assets into the cache.
- `update` — re-check every `latest` entry against GitHub, download new tags, and delete the superseded tag directories. Entries pinned with a `version` in the script are never touched.
- `remove` — delete a key's cached tag(s); `--version <tag>` removes only that tag. An unknown key fails loud with `nothing cached for <kind>/<key> — run odr cache list`.

Layout: `<cache>/<kind>/<key>/<tag>/` holds the asset files plus a `.odr-cache-meta.json` written **last** — a directory without its meta file is an interrupted write and counts as a miss, re-downloaded rather than trusted. During recording the cache is best-effort (an unwritable cache costs one warning line and falls back to the network, never a failed run); this command is the fail-loud surface for managing the store.

Note `record --no-cache` is unrelated: it forces a re-record of the video/stills cache and does not read or write this asset store.

### Branded header

`doctor`, `--help` and the `editor` launch open with the product's mark, drawn in
terminal glyphs:

```
╭─┬─╮ ──────────────────────
│≡│▶│ Obsidian Demo Recorder
╰─┴─╯ ──────────────────────
```

Colour needs a 256-colour terminal (`TERM` containing `256color`, or
`COLORTERM=truecolor`): the icon and "Demo Recorder" render in brand violet,
the rules in grey, and "Obsidian" stays in your terminal's default foreground.
On a 16-colour terminal the block is **deliberately uncoloured** — the nearest
16-colour purple is unreadable (1.77:1 on a dark ground), so the default
foreground does the work instead. No colour is emitted at all when `NO_COLOR`
is set, when output is not a terminal, or when `TERM` is `dumb` or unset, so
piped output stays `grep`-clean.

The box glyphs are box-drawing characters and need a UTF-8 locale; where the
locale is not UTF-8 the same block renders in pure ASCII:

```
+-+-+  ----------------------
|=|>|  Obsidian Demo Recorder
+-+-+  ----------------------
```

### Options

### record options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--vault <path>` | string | — | Use an existing vault directory |
| `--vault-config <path>` | string | — | Vault config file (YAML) |
| `--plugin-path <path>` | string | — | Install plugin from local build directory — see [Plugin demo guide](/guides/plugin-demo) |
| `--obsidian-path <path>` | string | auto-detect | Path to Obsidian binary |
| `--obsidian-command <cmd>` | string | — | Custom launch command (e.g. `flatpak run md.obsidian.Obsidian`) |
| `--cdp-port <port>` | number | `9333` | CDP debugging port |
| `--fps <n>` | number | `30` | Output frame rate |
| `--resolution <WxH>` | string | `1024x640` | Output resolution (fallback — the script's own `width`/`height` win) |
| `--width <px>` | number | — | Output width in pixels (overrides script and `--resolution`) |
| `--height <px>` | number | — | Output height in pixels (overrides script and `--resolution`) |
| `--output-dir <path>` | string | `./output/<id>/` | Output directory |
| `--no-cursor` | boolean | `false` | Hide the DOM cursor overlay |
| `--no-overlay` | boolean | `false` | Hide keyboard annotation overlays |
| `--screenshots` | boolean | `false` | Capture per-scene screenshots |
| `--stills` | boolean | `false` | Stills-only mode: capture screenshots without video (no ffmpeg) |
| `--stills-scale <n>` | number | `1` | Device scale factor for stills (overrides script `stills.scale`) |
| `--preview` | boolean | `false` | Preview mode: run the script against real Obsidian with cursor, overlays, and title cards at real pacing — but no capture (no video, no stills, no cache writes, no output artifacts). Beats `--stills` when both are passed. |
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

For smaller files prefer `--preset medium` (encode time up, size often 3–5× down); defaults preserve historical output.

### gif options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--fps <n>` | number | `12` | GIF frame rate |
| `--width <n>` | number | `800` | GIF width (height auto-scaled) |
| `--no-loop` | boolean | `false` | Disable looping |

### verify options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--output-dir <path>` | string | `./output/<script-name>/` | Directory containing `manifest.json` and `timeline.json` |

### editor options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--port <n>` | number | `9345` | HTTP port; if busy, a free port is chosen and the actual URL is printed |
| `--output-dir <dir>` | string | `output/<script-name>/` | Directory holding this script’s recordings — the same value `record --output-dir` takes, and it also redirects recordings started from the editor’s RECORD button |

## Examples

```bash
# Record a TypeScript script
obsidian-demo-recorder record examples/plugin-showcase.ts

# Record with an existing vault
obsidian-demo-recorder record examples/demos/01-text-input.ts --vault ~/MyVault

# Record at 60fps in full HD
obsidian-demo-recorder record examples/demos/01-text-input.ts --fps 60 --resolution 1920x1080

# Convert to GIF
obsidian-demo-recorder gif output/demo/demo.mp4

# Validate without recording
obsidian-demo-recorder validate examples/demos/01-text-input.ts

# Check stills manifest freshness (exit 1 if anything is stale or missing)
obsidian-demo-recorder verify examples/stills-showcase.ts --output-dir output/stills

# Preview and record from the visual editor (localhost web app)
obsidian-demo-recorder editor examples/hello-world.ts

# Check environment
obsidian-demo-recorder doctor

# Verbose logging
obsidian-demo-recorder record examples/demos/01-text-input.ts --verbose

# Record with desktop wallpaper background and window shadow
obsidian-demo-recorder record examples/demos/01-text-input.ts --background ~/wallpapers/desert.png --padding 60

# Record on a solid color desktop background without shadow
obsidian-demo-recorder record examples/demos/01-text-input.ts --background-color "#1e1e2e" --no-shadow

# Asymmetric padding: more space on bottom for captions
obsidian-demo-recorder record examples/demos/01-text-input.ts --background-color "#1e1e2e" --padding "20,40,60,40"
```

## Environment variables

| Variable | Overrides |
|----------|-----------|
| `OBSIDIAN_PATH` | `--obsidian-path` |
| `CDP_PORT` | `--cdp-port` |
| `ODR_NO_BRAND` | Disables the branded header entirely (glyphs and colour) |
| `ODR_CACHE_DIR` | Community asset-cache location (default `~/.cache/obsidian-demo-recorder`) — see [`cache`](#cache) |
| `NO_COLOR` | Disables ANSI colour in CLI chrome (header renders uncoloured) |

## Caching

Recording uses a **two-tier cache** to avoid redundant work. A raw capture (`.raw.mp4`) is
always saved alongside the final video, even when no background is active — so you can
switch background modes without re-recording from Obsidian.

- **Recording hash** — hashes the script content, fps, resolution, vault/plugin settings.
  Stored in `.cache-recording-hash`.
- **Render hash** — hashes the recording hash plus background/shadow/padding settings.
  Stored in `.cache-render-hash`.
- **Stills hash** — used by `--stills` runs instead of the video tiers: hashes the script
  content plus stills settings and capture inputs (vault/plugin fingerprints, Obsidian
  identity, pacing, overlay flags). Stored in `.cache-stills-hash`; a hit requires every
  stable-id still's file to exist. Video runs never read or write it, and stills runs never
  touch the video hashes. A stills-cache hit also skips rewriting `manifest.json` — the
  existing manifest remains the live record.

With `--stills`, screenshot actions that declare a stable `id` must resolve to existing
files for a cache hit — scripts whose screenshots have no `id` are never served from the
stills cache.

Cache states:

| Cache state | What it skips | What runs |
|-------------|---------------|-----------|
| Both match | Everything | Output returned immediately |
| Only recording matches | Obsidian launch, script execution | Re-render (or copy) from `.raw.mp4` with updated render settings |
| Neither matches | — | Full pipeline: Obsidian → raw capture → render pass |

Use `--no-cache` to force a full re-record.

The community plugin/theme **asset cache** (downloaded release assets under `~/.cache/obsidian-demo-recorder/`) is a separate store, managed by [`odr cache`](#cache) — it neither reads nor writes the recording hashes above.

## Output structure

```
output/
└── my-demo/
    ├── my-demo.mp4              # Final video (with background/shadow if configured)
    ├── my-demo.raw.mp4          # Raw capture (always created, used for cache re-renders)
    ├── my-demo.gif              # If converted
    ├── .cache-recording-hash    # Recording hash (script + settings)
    ├── .cache-render-hash       # Render hash (recording hash + render settings)
    ├── .cache-stills-hash       # Stills hash (stills-only runs; never touched by video runs)
    ├── manifest.json            # Stills manifest (written by any run that captured stills)
    ├── timeline.json            # Timing sidecar (plan 061): measured per-action spans
    ├── 001-open-file.png        # Screenshots (if --screenshots)
    ├── 002-type-tasks.png
    ├── 003-sidebar.png
    └── dashboard.png            # Stable-id screenshot ({ type: 'screenshot', id: 'dashboard' })
```
