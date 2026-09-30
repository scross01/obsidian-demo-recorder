// Bare-specifier resolution: the loader registers a resolver so
// `obsidian-demo-recorder` resolves from any cwd. Guarded by
// `it.runIf(dist/index.js exists)` — requires `npm run build` first;
// plan 008's CI runs build before test so this test is live there.
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'bare-specifier',
  title: 'bare',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [],
});
