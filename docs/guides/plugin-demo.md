# Guide: Record a demo of your plugin

Record a demo of **your local plugin build** — the pre-release loop: build, record, review, repeat.

## When to use this

- **This guide (`--plugin-path`)** — you have a plugin repo on disk and want the recording to run *your build* (pre-release testing, README assets for an unreleased version). The tool copies the directory into an isolated temp vault and registers it.
- **`setup.plugins` in your script** — you need a *community* plugin installed by ID from Obsidian's catalog as part of the scripted setup. See [Plugins](/vault/plugins).

## Prerequisites

- The recorder installed (see [Installation](/installation)) and `obsidian-demo-recorder` on your PATH.
- In **your plugin repo**: a build that produces `.obsidian/plugins/<your-id>/main.js` + `manifest.json` (typically `npm run build` or your bundler's equivalent).

## Minimal command

```bash
obsidian-demo-recorder record demo.ts \
  --plugin-path .obsidian/plugins/my-plugin \
  --plugin-timeout 60000
```

| Flag | What it does |
|------|--------------|
| `--plugin-path <dir>` | Copies the directory into the isolated temp vault and registers it in `app.json` — the recording sees exactly this build. |
| `--plugin-timeout <ms>` | Max wait for install/enable (default `30000`). Raise it for cold starts, slow disks, or large plugins. |

## Script sketch

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'my-plugin-demo',
  title: 'My Plugin',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [
    {
      id: 'showcase',
      name: 'Open a note and use the plugin',
      actions: [
        { type: 'open-file', name: 'Demo Note' },
        { type: 'wait', ms: 500 },
        { type: 'click', selector: '.my-plugin-trigger' },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],
});
```

`import … from 'obsidian-demo-recorder'` (the bare package name) is the portable form — the loader resolves it for any script, from any directory. See `examples/plugin-showcase.ts` in the repo for a fuller showcase.

## Rebuilds and the recording cache

::: tip Rebuilds invalidate the cache automatically
The recording cache fingerprints your plugin directory (relative paths, sizes, mtimes) in addition to the script text. Rebuilding `main.js` in place changes the fingerprint, so the next `record` run **re-records automatically** — no flags needed.
:::

Use `--no-cache` only when you want to force a re-record with nothing changed (e.g. after switching Obsidian themes outside the script):

```bash
obsidian-demo-recorder record demo.ts --plugin-path .obsidian/plugins/my-plugin --no-cache
```

## Troubleshooting

- **Install/enable times out** → raise `--plugin-timeout` (e.g. `60000` or `90000`).
- **Plugin not active in the recording** → make sure `manifest.json` sits next to `main.js` in the `--plugin-path` directory; Obsidian only registers complete plugin folders.
- **Trust / restricted-mode dialogs** → the harness dismisses these automatically before recording; if something still blocks, run `obsidian-demo-recorder doctor` first and see [Troubleshooting](/troubleshooting).
