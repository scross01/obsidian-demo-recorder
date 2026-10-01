import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'empty-containers',
  title: 'Empty Containers',
  format: 'mp4',
  width: 512,
  height: 512,
  fps: 30,
  settings: {},
  scenes: [
    { id: 'empty', name: 'Empty', actions: [], narration: '' },
    { id: 'negatives', name: 'Negatives', actions: [{ type: 'mouse-click', x: -10, y: -20 }] },
  ],
});
