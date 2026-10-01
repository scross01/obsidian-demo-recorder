# Visual editor

Preview, rehearse, and record a demo script from a **cutting-room timeline** — scenes are tracks, actions are duration-proportional clips, and the whole runtime is laid out in time.

```bash
obsidian-demo-recorder editor examples/hello-world.ts
```

This starts a localhost-only web server (default `http://127.0.0.1:9345`) and opens it in your browser. The server owns the recording pipeline; the browser page is a static app with no server-side rendering.

## The tabs

### Timeline

The default view. A track per scene (plus a **Titles** track when the script has a title or end card, and one **overlay track** when the script shows keyboard overlays):

- Clips are sized by an **estimate** of each action's time cost (the action delay plus action-specific work) — proportions are indicative, not exact.
- Waits and dead time (scene holds + inter-scene gaps) render hatched.
- Click a clip to inspect its action in the right-hand inspector (read-only in this release).
- The amber playhead scrubs with the pointer; the bottom-center transport jumps to the start/end and shows the timecode.
- The header shows the estimated **TOTAL** runtime and the script's output dimensions/fps.

Scripts that aren't pure data — macros, helper functions, template literals, spreads, any identifier reference in the `defineScript({...})` literal — load as a **read-only preview** with a banner naming the first offending line. Recording still works.

### Stills

Per-run gallery of everything the script captured, read from the [stills manifest](/cli/) (`manifest.json`). Each card carries the stable id, format, pixel dimensions, density, and clip selector, plus a **FRESH / STALE / MISSING** badge computed by the same hash comparison as `obsidian-demo-recorder verify`.

### Runs

Run history for the script's output directory, plus the live view while a recording is in progress: the pipeline's log streams into the page as it happens, and **Stop** terminates the run.

## Recording from the editor

The **RECORD** button (header and transport) spawns the same pipeline as `obsidian-demo-recorder record <script>` — Obsidian launches, the screencast runs, the MP4 and stills manifest land in the script's output directory. Tick **stills-only run** in the Runs tab to record screenshots without video. One run at a time; a second concurrent request is refused.

## Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--port <n>` | number | `9345` | HTTP port; if busy, a free port is chosen and the actual URL is printed |

## Security

The server binds to **`127.0.0.1` only** — it is a local authoring tool, not a network service. File serving is restricted to the script's output directory (and `output/` when launched without a script); path-traversal attempts are rejected.
