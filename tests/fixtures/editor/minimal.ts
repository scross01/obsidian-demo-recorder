import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'minimal',
  title: 'Minimal',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [{ id: 's1', name: 'Scene one', actions: [{ type: 'wait', ms: 500 }] }],
});
