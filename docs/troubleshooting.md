# Troubleshooting

Common issues and how to fix them.

## Prerequisites

### "obsidian not found"

The tool can't find the Obsidian binary.

```
❌ obsidian not found at /Applications/Obsidian.app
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
- Use lower resolution: `--resolution 800x500`
- Use lower FPS for GIFs: `--fps 15`
- Close other applications

Per-step screenshots are opt-in (`--screenshots`, default off) — nothing to disable.

### Large output files

MP4 files can be large at high resolution/FPS.

**Fix:** Convert to GIF with optimized settings:
```bash
obsidian-demo-recorder gif output/demo/demo.mp4 --width 800 --fps 12
```
