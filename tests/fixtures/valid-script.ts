import { defineScript } from '../../src/index.js';

export default defineScript({
  id: 'valid-fixture',
  title: 't',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [{ id: 's1', name: 'one', actions: [{ type: 'wait', ms: 10 }] }],
});
