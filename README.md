# obsidian-demo-recorder

Record scripted Obsidian interactions to MP4/GIF.

## Prerequisites

- **Node.js 22+**
- **ffmpeg** — `brew install ffmpeg` (macOS) or your platform equivalent
- **Obsidian** — installed and runnable

## Install

```bash
git clone https://github.com/scross01/obsidian-demo-recorder.git
cd obsidian-demo-recorder
npm install
npm run build
npm link
```

This installs two names for the same binary:

```bash
obsidian-demo-recorder record demo.ts   # canonical
odr record demo.ts                      # shortcut — identical flags
```

## Quick start

Create a demo script:

```typescript
// demo.ts
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'demo',
  title: 'My Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'My Demo', duration: 3 },
  scenes: [
    {
      id: 'scene-1',
      name: 'Type something',
      actions: [
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'type', text: 'Hello from obsidian-demo-recorder!', delay: 50 },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],
  endCard: { text: 'Done', duration: 2 },
});
```

Record it:

```bash
obsidian-demo-recorder record demo.ts
```

Runnable examples live in `examples/` and import the package by name (like your own scripts would) — build and link first (see [Installation](#install)), then:

```bash
obsidian-demo-recorder record examples/showcase/01-morning-planning.ts
```

Two tiers: [`examples/showcase/`](examples/showcase) holds four finished, publishable demos (morning planning, research capture, weekly review, and the recorder touring itself) — copy one and make it yours. [`examples/demos/`](examples/demos) is the action-by-action reference, and the [`examples/`](examples) root has utility examples (macros, YAML vault config, stills/verify).

Prefer to see what you scripted? `obsidian-demo-recorder editor examples/hello-world.ts` opens a visual editor at `http://127.0.0.1:9345` — a cutting-room timeline of your scenes and actions, a stills gallery with FRESH/STALE badges, and a RECORD button that runs the same pipeline. Launch with no script at all and pick one in the browser — recents, filesystem browse, or a new starter script — see [docs/editor.md](docs/editor.md).

## CLI commands

| Command | Description |
|---------|-------------|
| `record <script>` | Record a demo script to MP4 |
| `gif <input>` | Convert MP4 to GIF |
| `validate <script>` | Validate a demo script schema |
| `doctor` | Check prerequisites (Node, Obsidian, ffmpeg, Playwright) |

## Testing

```bash
npm test                 # unit suite — no Obsidian or display required
ODR_E2E=1 npm run test:e2e   # real recording E2E: needs Obsidian + ffmpeg + `npm run build`; ~1 min; not part of npm test
```

`npm run test:e2e` without `ODR_E2E=1` runs zero tests and exits 0 (safe to invoke anywhere).

## Documentation

See the [full docs site](https://scross01.github.io/obsidian-demo-recorder/) for detailed API reference, action types, and configuration guides.
