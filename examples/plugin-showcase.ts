import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'plugin-showcase',
  title: 'Plugin Feature Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'Plugin Showcase', subtitle: 'Demonstrating advanced actions', duration: 3 },
  scenes: [
    {
      id: 'open-and-type',
      name: 'Open a note and type',
      actions: [
        { type: 'open-file', name: 'Untitled' },
        { type: 'type', text: '\n\nThis is a demo recording.', delay: 30 },
        { type: 'wait', ms: 500 },
      ],
    },
    {
      id: 'commands-and-panels',
      name: 'Commands and panels',
      actions: [
        { type: 'open-command-palette' },
        { type: 'wait', ms: 300 },
        { type: 'press', key: 'Escape' },
        { type: 'open-panel', panel: 'backlink' },
        { type: 'wait', ms: 500 },
        { type: 'focus-sidebar', side: 'right' },
        { type: 'wait', ms: 300 },
      ],
    },
    {
      id: 'overlays-and-scroll',
      name: 'Overlays and scrolling',
      actions: [
        { type: 'overlay-show', text: 'Ctrl+S to save', duration: 2 },
        { type: 'wait', ms: 2500 },
        { type: 'overlay-hide' },
        { type: 'screenshot', name: 'demo-state' },
      ],
    },
  ],
  endCard: { text: 'Plugin Showcase', subtitle: 'Built with obsidian-demo-recorder', duration: 3 },
});
