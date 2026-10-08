# Visual editor

Preview, **author**, rehearse, and record a demo script from a **cutting-room timeline** — scenes are tracks, actions are duration-proportional clips, and the whole runtime is laid out in time.

```bash
obsidian-demo-recorder editor examples/hello-world.ts
```

This starts a localhost-only web server (default `http://127.0.0.1:9345`) and opens it in your browser. The server owns the recording pipeline and serves the timeline UI.

## Launching without a script

`obsidian-demo-recorder editor` works with no script argument. The browser opens on the **open screen** with three ways forward:

- **Recents** — the last ten scripts you opened, most recent first (persisted in `~/.obsidian-demo-recorder/editor.json`, deduped by path).
- **Browse** — a read-only, one-directory-at-a-time filesystem listing starting at the server's working directory. Directories are clickable (breadcrumb and an up button to navigate), `.ts` files that import from `obsidian-demo-recorder` get an **Open** button, other files are inert.
- **New script** — pick a directory, type a kebab-case id, and **CREATE** writes `<id>.demo.ts` from the quick-start template and opens it. Existing files are never overwritten.

All three land on the same timeline UI as a CLI-launched script, and opened scripts go through the same loader — a lossy (macro-using) script opens as a read-only preview exactly as it would otherwise.

## Build wiring

The editor UI is bundled alongside the CLI, so the documented install flow (`npm install` → `npm run build` → `npm link`) always produces a working editor. If the UI bundle is ever missing, the `editor` command refuses to start before printing any URL:

```
✗ Editor UI not built — run: npm run build:editor
```

(the HTTP route answers `500` with the same message). Run `npm run build:editor` to restore it.

## The tabs

### Vault

Vault setup — the files written into the recording's temporary vault before the script runs. Each file is a path (relative to the vault root, `/` separators, `.md` required — directories are created automatically) and plain-text content; markdown is kept as text, never rendered in the editor. Add and remove files here; the recorder writes exactly what you type. Core plugins are configured here too — add a plugin id and toggle it; the map is written to the vault's `core-plugins.json` (unlisted plugins keep Obsidian's default, `sync` is disabled unless overridden, and any `setup.corePlugins` in the script wins at record time). Read-only (lossy) scripts show the same files without editing controls. The tab sits before Timeline for setup, but the editor still **opens on Timeline** — recording is the primary intent.

### Timeline

The default view. A row per scene on **one shared program axis**, running left to right for the whole script alongside the ruler and the transport timecode — a scene's row begins where that scene begins in the program, and each header names its absolute window (e.g. `12.1–20.6s · 8 actions`):

- Clips are sized by an **estimate** of each action's time cost (the action delay plus action-specific work) — proportions are indicative, not exact.
- Keyboard-overlay clips render inside their scene row at their absolute time.
- Waits and dead time (scene holds + inter-scene gaps) render hatched. Clicking a gap selects it with a **grey** outline (violet means "editable") and the inspector explains the gap instead of offering settings — the time comes from the scene's own hold and the inter-scene delay.
- When the script has **no cards**, a dashed **Titles** row shows "+ title card" and "+ end card" slots in place of the row; when only one card exists, the missing one shows as a dashed slot at the start (or after the last scene) of the Titles row. Clicking a slot adds a card with default text and a 2 s duration and opens its sub-tab in the inspector; the `×` on a card clip removes it. Both go through the same model path as the inspector's fields.
- Click a clip to edit its action in the inspector (see [Authoring](#authoring)).
- The amber playhead is **one continuous line** through every row — and the lane's line sits at the same x — so the program reads as a single thing. Scrubbing anywhere on the board maps to the same program time; the bottom-center transport jumps to the start/end and shows the absolute program timecode.
- **Zoom**: the tab strip's `− / +` stepper halves/doubles px-per-second (26.5–424 px/s around the 106 px/s default), and **Ctrl/Cmd + wheel** — or a trackpad pinch — zooms the board around the pointer on the Timeline tab. The ruler re-spaces its labels (1 s, 2 s, 5 s…) so they never overlap, and clips, the measurement lane, the playhead, scrubbing and drag-to-retime all follow the zoom.
- The header shows the estimated **TOTAL** runtime and the script's output dimensions/fps.

- **Close** — the header's close control returns to the open screen without restarting the CLI; unsaved changes prompt a confirm, an active run must be stopped first, and read-only (lossy) scripts can be closed too.
- **Preview** — beside RECORD in the header bar and the transport: runs the script against real Obsidian with cursor, overlays, and title cards at real pacing, but no capture (`record --preview`). Preview works on read-only scripts too, streams its log into the Runs view, and leaves no output artifacts.

Scripts that aren't pure data — macros, helper functions, template literals, spreads, any identifier reference in the `defineScript({...})` literal — load as a **read-only preview** with a banner naming the first offending line. Recording still works, and the save path refuses them server-side too: the editor never writes a script it could not load back identically.

### Review

**Review** plays a recording against the board with one shared playhead. It is a *mode* of the Timeline tab, not a fourth tab: the player is pinned above the scene rows and the rows scroll independently underneath, so the whole script stays readable while the video plays. The player — and its "No recording to review" empty state — is part of the **Timeline tab only**: switch to Output or Runs and it disappears; the Output and Runs tabs always render without it. Read-only (lossy) scripts get the same player and all three tabs.

- Toggle it with **REVIEW** in the header. The button is disabled until the script's output directory contains a recording.
- **Both directions.** Click an action clip and the video seeks to where that action really began; press play and the playhead advances with the video, highlighting the active clip and scrolling its scene row into view. Dragging the board's playhead scrubs the video; dragging the video's own scrubber moves the board's.
- **Prev / next action** buttons (in the strip under the player) step the video one action boundary at a time — the fastest way to inspect a single beat.
- **Newest take loads automatically**, with a picker for any other recording in the directory (GIFs are listed but not reviewable: they have no seekable timeline).
- A finished **RECORD** switches straight into Review on the take it just wrote.

**Four timing states**, shown as a chip in the strip. The honest one is the point:

| State | Meaning |
|---|---|
| `exact timing` | The recording carries a `timeline.json` sidecar, so clip positions are the **measured** spans from that run. |
| `estimated` | No sidecar — the recording predates it, or it was a `--stills` run. Clip positions are the board's estimates and will not line up exactly. |
| `timing drift` | The sidecar's total and the video's real duration disagree by more than two frames. The numbers are reported, never quietly rescaled. Hovering the chip names the cause when the recording admitted to one — time it could not catch up on after a stall is a different problem from an unexplained gap. |
| `script changed` | The script on disk no longer matches the one that was recorded. The mapping is kept as recorded and flagged, so you can still watch what happened. |

Clips on the board always stay on their **estimated** layout: drag-reorder and drag-to-retime are computed from those numbers, and geometry that shifted under the pointer would make the editor worse. The mismatch between the playhead and the clips is the diagnostic, not a defect.

Read-only (macro/impure) scripts get the board too — as a **read-only** timeline with no add/delete affordances — since those are the hardest to debug otherwise.

#### The measurement lane

Once a recording with timing data exists, a **RECORDED** lane appears under the ruler: the whole program as one strip, drawn on the same axis as the rows. Blocks are the title card, each scene and the end card; hatched blocks labelled in mono (`gap 1.3s`) are **measured** dead time — the stretches no action covered, including the tail of a scene that ran well past its last action, and the lead-in and encoder tail around the recording. Under them, one tick per action marks where it really started; a tick turns **amber** when that start ran more than 250 ms later than the board's estimate, and hovering it reports the action's type, start, duration and drift. Clicking a block or a tick seeks the video there.

It is an overlay, never a re-layout: the scene rows keep their estimated geometry on the shared program axis, so a lane block sits directly above the row it describes and the mismatch between the measured span and the estimated clips is exactly the diagnosis. The lane appears only when a `timeline.json` sidecar is present, and its header stub names the timing state — `real timing`, `timing drift`, or `script changed since this take`, which dims the lane so it cannot be mistaken for authoritative.

### Runs

Run history for the script's output directory, plus the live view while a recording is in progress: the pipeline's log streams into the page as it happens, and **Stop** terminates the run.

### Output

Per-run **Output** gallery: everything the script produced, stills and recordings together. Recording cards (MP4/WebM with a real frame as the thumbnail via the `#t=0.5` fragment, GIFs animated) sit above the stills grid; a card carrying `earlier recording` was written by an older take and the latest run did not touch it. Clicking a still opens the enlarged view (Esc / click-outside / ×; focus returns); clicking a recording opens it **playing** in the same lightbox. Still cards keep the id, FRESH / STALE / MISSING badge and capture metadata from the [stills manifest](/cli/) (`manifest.json`).

### Source

The generated TypeScript, with syntax highlighting. The **whole file is editable** (imports and helpers included) — **Apply** round-trips your text through the same pipeline the record-time loader uses: purity analysis, the real loader, and model validation all run server-side before anything is written, so a broken edit is refused with the exact error and nothing changes. Apply is disabled until the text differs from the last loaded source, and a file changed on disk (another save, an outside edit) refuses the apply with a 409, same as the model save.

Note that a model save regenerates the file with generated imports and helpers — codegen owns that boilerplate, so hand-written structure around `defineScript` does not survive a SAVE. Read-only (lossy) scripts show the source without the editor.

## Authoring

Pure-data scripts are editable end to end. **SAVE** regenerates the whole TypeScript file.

### Forms

The inspector shows a schema-driven form organized by **tabs — Script / Scene / Action**. Selecting a clip opens its Action tab; clicking the **Scene** tab then edits the scene that action belongs to (the same jump works from the Scene tab back to the action). With nothing selected, only the Script tab (script meta: stills, dimensions) is available. The Script tab is grouped by **sub-tabs — General** (id, title, format, size, fps), then **Title card** and **End card** (all card fields); each card sub-tab carries **remove card**, which clears every card setting at once. Select-style fields offer exactly the values the [action reference](/reference/actions) lists; nested objects (`offset`, `drag.from/to`, `padding`, `settings`) are JSON textareas with inline parse errors. Required fields left empty show an inline error, and the server refuses the save until they are filled.

The panel docks on the **right** by default; the tab strip's **Right / Bottom** toggle docks it at the bottom of the page instead, where the fields lay out in columns. The choice is remembered per browser. In both placements the tabs behave identically, and the floating transport stays above the board, clear of the panel.

### Drag to arrange

- **Clips** drag horizontally to reorder within a scene track, and across scene tracks to move between scenes. While dragging, the receiving row tints and a violet rule marks the exact insertion slot — the same computation the drop uses, so the line cannot disagree with where the clip lands.
- **Scenes** reorder by dragging their track-header rows up and down — anywhere on the row starts a drag (the grip is the affordance); the row's buttons keep working.
- **Clip edges retime**: drag a clip's right edge to change its time-bearing field (`wait.ms`, `delay`, `timeout`, `duration`) with a live mono readout; drags snap to the toggleable **1 s grid**. Card edges retime the card duration, and card clips carry a `×` to remove the card — or use the card sub-tab's **remove card** button, which also reaches a card the board cannot draw (duration 0).
- The inspector's move buttons (single chevron = within track, double chevron = across scenes) relocate a clip; they are real buttons, so they are keyboard-accessible.
- **+ act** appends an action to a scene; **+ add scene** appends a scene; duplicate/delete live in the inspector. Duplicated screenshots get a unique kebab-case `-copy` id — the same stable-id rules `record` enforces.

### Saving

**SAVE** posts the full model to the server, which regenerates the TypeScript file:

- The emitted source is **prettier-clean and idiomatic** — property order follows the type declarations, unknown keys are emitted verbatim after the known ones, and saving with no edits produces a byte-identical file.
- Before writing, the server **loads the generated script back and compares it to what you saw on screen** — a mismatch refuses the save rather than shipping a lossy file.
- If the file changed on disk since you loaded it, the save is refused with **409 — file changed on disk** and a dialog offers to reload.
- Unknown keys (anything not in the schema) surface as a JSON drawer; remove them or **keep as-is — emitted verbatim**.

The boundary is deliberate: macros and code nodes are never editable in v1 — a script the editor cannot represent exactly is a script it will not write.

## Recording from the editor

The **RECORD** button (header and transport) spawns the same pipeline as `obsidian-demo-recorder record <script>` — Obsidian launches, the screencast runs, the MP4 and stills manifest land in the script's output directory. Tick **stills-only run** in the Runs tab to record screenshots without video. One run at a time; a second concurrent request is refused.

## Options

- `--port <n>` — the editor's HTTP port (default `9345`; a busy port falls back to a free one and prints the real URL).
- `--output-dir <dir>` — the directory holding this script's recordings, instead of `output/<script-name>/`. It applies to the script given at launch, **and** to recordings started from the editor's RECORD button, so what you see is always what was just recorded. Opening a different script from the browser falls back to `output/<script-name>/` for that script. The same value [`record --output-dir`](/cli/index#record) takes.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--port <n>` | number | `9345` | HTTP port; if busy, a free port is chosen and the actual URL is printed |

## Security

The server binds to **`127.0.0.1` only** — it is a local authoring tool, not a network service. File serving is restricted to the script's output directory (and `output/` when launched without a script); path-traversal attempts are rejected.
