import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'hello-world',
  title: 'Hello World',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'obsidian-demo-recorder', subtitle: 'Script. Record. Share.', duration: 2 },
  scenes: [
    {
      id: 'type-hello',
      name: 'Type hello world',
      actions: [
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'type', text: 'Hello, World!', delay: 50 },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],
  endCard: { text: 'obsidian-demo-recorder', subtitle: 'github.com/scross01/obsidian-demo-recorder', duration: 2 },
});
