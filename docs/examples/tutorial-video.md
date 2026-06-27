# Example: Tutorial Video

A longer script with keyboard overlays, scene transitions, and narrated steps — suitable for a YouTube tutorial.

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'tutorial',
  title: 'Getting Started with Dataview',
  format: 'mp4',
  width: 1280,
  height: 800,
  fps: 30,

  setup: {
    plugins: ['dataview'],
    theme: 'obsidian',
    settings: {
      readableLineLength: true,
      hideLeftSidebar: true,
    },
  },

  titleCard: {
    text: 'Getting Started with Dataview',
    subtitle: 'Query your notes like a database',
    duration: 3,
  },

  scenes: [
    // Step 1: Open the vault
    {
      id: 'step1-open',
      name: 'Open the daily note',
      duration: 2,
      actions: [
        { type: 'overlay-show', text: 'Step 1: Open your daily note', duration: 2000 },
        { type: 'open-file', name: 'Daily Note' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
      ],
    },

    // Step 2: Type a Dataview query
    {
      id: 'step2-query',
      name: 'Type a Dataview query',
      duration: 2,
      actions: [
        { type: 'overlay-show', text: 'Step 2: Write a query', duration: 2000 },
        { type: 'type', text: '```dataview
', delay: 30 },
        { type: 'type', text: 'TABLE status, due
', delay: 30 },
        { type: 'type', text: 'FROM #project
', delay: 30 },
        { type: 'type', text: 'WHERE status != "done"
', delay: 30 },
        { type: 'type', text: 'SORT due asc
', delay: 30 },
        { type: 'type', text: '```', delay: 30 },
        { type: 'wait', ms: 2000 },
      ],
    },

    // Step 3: Toggle to reading mode
    {
      id: 'step3-preview',
      name: 'Switch to reading mode',
      duration: 3,
      actions: [
        { type: 'overlay-show', text: 'Ctrl + E → Toggle preview', duration: 2000 },
        { type: 'press', key: 'Control+e' },
        { type: 'wait', ms: 1500 },
      ],
    },
  ],

  endCard: {
    text: 'Dataview Plugin',
    subtitle: 'docs.obsidian.md/Plugins/Dataview',
    duration: 3,
  },
});
```

**Key features demonstrated:**
- Keyboard overlays showing shortcuts
- Wider resolution for tutorial content
- Reading mode toggle (Ctrl+E)
- Longer durations for reading time
- Multiple instructional steps
