# Example: Getting Started

A minimal script that types a few lines and captures the result.

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'getting-started',
  title: 'Getting Started with Demo Recorder',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  titleCard: {
    text: 'Demo Recorder',
    subtitle: 'Script. Record. Share.',
    duration: 2,
  },

  scenes: [
    {
      id: 'type-tasks',
      name: 'Type some tasks',
      actions: [
        { type: 'open-file', name: 'My Note' },
        { type: 'wait', ms: 300 },
        { type: 'focus-editor' },
        { type: 'type', text: '## Agenda

', delay: 40 },
        { type: 'type', text: 'TODO Buy groceries
', delay: 40 },
        { type: 'type', text: 'DOING Write the report
', delay: 40 },
        { type: 'type', text: 'DONE Deploy v2.0', delay: 40 },
        { type: 'wait', ms: 1500 },
      ],
    },
  ],

  endCard: {
    text: 'Demo Recorder',
    subtitle: 'github.com/scross01/obsidian-demo-recorder',
    duration: 2,
  },
});
```

**Record it:**

```bash
obsidian-demo-recorder record getting-started.ts
```

**What you get:** A 9-second MP4 showing a title card, typed tasks with visible cursor, and an end card.
