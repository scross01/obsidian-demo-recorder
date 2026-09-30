// Nested default: module.default.default — the loader's unwrap path
// (v.default when v has no `scenes`).
const script = {
  id: 'nested',
  title: 'nested',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [{ id: 's1', name: 'nested scene', actions: [] }],
};

export default { default: script };
