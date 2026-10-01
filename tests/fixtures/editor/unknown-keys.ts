import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'unknown-keys',
  title: 'Unknown Keys',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  customMeta: { editedBy: 'hand', version: 3 },
  scenes: [
    {
      id: 's1',
      name: 'One',
      actions: [
        { type: 'wait', ms: 250 },
        { type: 'press', key: 'Enter', legacyHint: 'insert' },
      ],
      planningNotes: 'keep this',
    },
  ],
});
