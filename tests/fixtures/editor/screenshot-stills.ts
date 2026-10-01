import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'screenshot-stills',
  title: 'Screenshot Stills',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  stills: { mode: 'only', scale: 2 },
  setup: {
    vault: {
      files: [
        {
          path: 'Showcase.md',
          content: '# Stills showcase\n\n- A seeded task list\n- For element clips\n',
        },
      ],
    },
  },
  scenes: [
    {
      id: 'captures',
      name: 'Capture stills',
      actions: [
        { type: 'open-file', name: 'Showcase' },
        { type: 'wait-for', selector: '.cm-editor' },
        { type: 'open-panel', panel: 'backlink' },
        { type: 'wait-for', selector: '.backlink-pane' },
        { type: 'screenshot', name: 'dashboard', id: 'dashboard-full' },
        {
          type: 'screenshot',
          name: 'note editor',
          id: 'note-editor',
          selector: '.cm-editor',
          padding: 8,
          format: 'webp',
          quality: 90,
        },
      ],
    },
  ],
});
