# Getting Started

Record your first Obsidian demo in under 5 minutes.

::: tip Record from your plugin project
You can write and record scripts directly from your plugin project directory — no need to copy files or install `obsidian-demo-recorder` as a dependency.

```bash
cd ~/Development/my-plugin
obsidian-demo-recorder record scripts/demo.ts --plugin-path .obsidian/plugins/my-plugin
```
:::

## 1. Create a script

Create a file called `hello.ts`:

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'hello',
  title: 'Hello Obsidian',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  titleCard: {
    text: 'Hello Obsidian',
    subtitle: 'Your first demo recording',
    duration: 2,
  },

  scenes: [
    {
      id: 'type-note',
      name: 'Type a note',
      actions: [
        { type: 'open-file', name: 'My Note' },
        { type: 'wait', ms: 300 },
        { type: 'focus-editor' },
        { type: 'type', text: '# Meeting Notes\n\n', delay: 30 },
        { type: 'type', text: 'TODO Prepare agenda\n', delay: 30 },
        { type: 'type', text: 'TODO Book conference room\n', delay: 30 },
        { type: 'type', text: 'DOING Write summary', delay: 30 },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],

  endCard: {
    text: 'Hello Obsidian',
    subtitle: 'Demo Recorder for Obsidian',
    duration: 2,
  },
});
```

## 2. Record

```bash
obsidian-demo-recorder record hello.ts
```

This will:
1. Create a temporary vault with a blank `My Note.md`
2. Launch an isolated Obsidian instance
3. Play back the script actions
4. Record the output via CDP screencast
5. Save the video to `output/hello/hello.mp4`

## 3. Watch

```bash
open output/hello/hello.mp4
```

Or convert to GIF for your README:

```bash
obsidian-demo-recorder gif output/hello/hello.mp4
```

## What just happened?

The tool:

- **Launched Obsidian** with `--user-data-dir` pointing at a fresh temporary vault
- **Connected via CDP** (Chrome DevTools Protocol) — the same protocol used for browser automation
- **Injected a DOM cursor** — the white arrow you see moving on screen
- **Replayed your actions** — typing, waiting, opening files — exactly as scripted
- **Captured frames** via `Page.startScreencast`, piped to ffmpeg
- **Duplicated frames** during static periods to maintain correct timing
- **Produced an MP4** at 30fps with accurate duration

## Next steps

- [Scripting overview](/scripting/) — learn the full DSL
- [Vault configuration](/vault/) — set up plugins, themes, and files
- [Examples](/examples/getting-started) — more complete scripts
