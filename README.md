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

## CLI commands

| Command | Description |
|---------|-------------|
| `record <script>` | Record a demo script to MP4 |
| `gif <input>` | Convert MP4 to GIF |
| `validate <script>` | Validate a demo script schema |
| `doctor` | Check prerequisites (Node, Obsidian, ffmpeg, Playwright) |

## Documentation

See the [full docs site](https://scross01.github.io/obsidian-demo-recorder/) for detailed API reference, action types, and configuration guides.
