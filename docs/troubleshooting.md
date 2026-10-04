# Troubleshooting

Common issues and how to fix them.

## Prerequisites

### "obsidian not found"

The tool can't find the Obsidian binary.

```
✗ obsidian not found at /Applications/Obsidian.app
   → Set OBSIDIAN_PATH or install Obsidian
```

**Fix:** Set the path explicitly:
```bash
obsidian-demo-recorder record demo.ts --obsidian-path /path/to/Obsidian.app/Contents/MacOS/Obsidian
```

Or set the environment variable:
```bash
export OBSIDIAN_PATH=/path/to/Obsidian.app/Contents/MacOS/Obsidian
```

### "ffmpeg not found"

ffmpeg is required for video encoding.

```bash
# macOS
brew install ffmpeg

# Ubuntu/Debian
sudo apt install ffmpeg

# Arch
sudo pacman -S ffmpeg
```

### "CDP port already in use"

Another Obsidian instance or process is using the debugging port.

```bash
# Check what's using port 9333
lsof -i tcp:9333

# Kill it
lsof -ti tcp:9333 | xargs kill
```

Or use a different port:
```bash
obsidian-demo-recorder record demo.ts --cdp-port 9334
```

## Recording Issues

### "Obsidian CDP not available after 60000ms"

Obsidian took too long to start. Possible causes:
- Obsidian is already running (close it first)
- The vault path doesn't exist
- Obsidian is showing a dialog that needs dismissal

**Fix:** Close all Obsidian windows and try again. If the issue persists, increase the timeout or check that Obsidian launches correctly.

### "Plugin not loaded"

The plugin you're trying to demo hasn't loaded in time.

**Fix:** Add a wait-for action after launching:
```typescript
{
  type: 'wait-for',
  fn: '() => !!window.app?.plugins?.plugins?.["my-plugin"]',
  timeout: 30000,
}
```

### Plugin staged but not loaded (Obsidian 1.13+)

**Symptom:** Your `--plugin-path` plugin (or a community-catalog plugin) was
staged into the vault — `community-plugins.json` lists it, the manifest and
`main.js` are in place — but its features are absent from the demo: code fences
render raw, its commands are missing, its views never appear. Before plan 036,
ODR even printed `✓ Plugin loaded` without checking anything.

**Cause:** Obsidian 1.13+ added a localStorage gate (`enable-plugin-<appId>`)
that decides whether `loadPlugin` actually loads. Staging the files and
enabling the plugin in `community-plugins.json` is no longer sufficient; with
the gate unset, `loadPlugin` is a silent no-op.

**What ODR does now:** After launch (and before the title card, so it never
appears in the recording), ODR verifies every expected plugin (`--plugin-path`
plus the script's community plugins) is present in `app.plugins.plugins`. If
one isn't, it sets the gate at runtime and calls `loadPlugin`, then verifies
again. A plugin that still didn't load fails the run with its id:

```
✗ Script failed: Plugin "my-plugin" was staged but did not load. Verify the
build contains manifest.json + main.js and that Obsidian is 1.13+ compatible
(the enable-plugin gate is set at runtime; see docs/troubleshooting.md).
```

**If you see that error, check:**
- The staged directory contains a built `manifest.json` + `main.js` (ODR uses the directory's basename as the plugin id — it must match the manifest `id`).
- The plugin builds and loads on your Obsidian version (`minAppVersion` in its manifest).
- `window.app.plugins.plugins` in the app (e.g. via an `evaluate` action run with `--verbose`) to see what actually loaded.

### Cursor doesn't appear

The DOM cursor is hidden or not injected.

**Fix:** Ensure you haven't disabled it:
```bash
# Don't use --no-cursor if you want the cursor visible
obsidian-demo-recorder record demo.ts
```

Or check that your script doesn't have `cursor-hide` without a matching `cursor-show`.

### Video is shorter/longer than expected

Frame duplication handles timing, but if actions complete too fast or too slow:

**Fix:** Add explicit waits:
```typescript
// Too fast? Add waits between actions
{ type: 'wait', ms: 500 }

// Too slow? Check for wait-for timeouts or long delays
```

Global pacing: `--action-delay <ms>` (default 300) after each action and `--scene-delay <ms>` (default 1000) after each scene — prefer these over hand-placed `wait` actions for uniform pacing.

### "File not found: My Note"

The `open-file` action can't find the file.

**Fix:** Ensure the file exists in your vault config:
```yaml
files:
  - path: My Note.md
    content: '# My Note'
```

Or check the filename matches exactly (case-sensitive, no `.md` extension in the action).

## Script Issues

### TypeScript compilation errors

Your script has syntax errors.

**Fix:** Run validation first:
```bash
obsidian-demo-recorder validate demo.ts
```

Common issues:
- Missing semicolons
- Unclosed strings
- Wrong import path (`from 'obsidian-demo-recorder'`)

### "evaluate" actions fail silently

JavaScript in `evaluate` runs in the browser context, not Node.js.

**Fix:** Remember:
- No TypeScript syntax (`as`, type annotations)
- No Node.js APIs (`fs`, `path`)
- Access Obsidian via `window.app`
- Return values for debugging

```typescript
// ❌ Wrong — TypeScript syntax
{ type: 'evaluate', fn: 'window.app as any' }

// ✅ Correct — plain JavaScript
{ type: 'evaluate', fn: 'JSON.stringify(Object.keys(window.app))' }
```

## Performance

### Recording is slow

CDP screencast + ffmpeg is CPU-intensive.

**Fix:**
- Use lower resolution: `--width 800 --height 500` (`--resolution` is ignored when the script declares `width`/`height`)
- Use lower FPS for GIFs: `--fps 15`
- Close other applications

Per-step screenshots are opt-in (`--screenshots`, default off) — nothing to disable.

### Large output files

MP4 files can be large at high resolution/FPS.

**Fix:** Convert to GIF with optimized settings:
```bash
obsidian-demo-recorder gif output/demo/demo.mp4 --width 800 --fps 12
```
