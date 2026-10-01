import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'cards-and-setup',
  title: 'Cards & Setup',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: {
    text: 'The Demo',
    subtitle: 'recorded live',
    duration: 2,
    background: '#111114',
    color: '#e4e4e7',
    accentColor: '#a78bfa',
    fontSize: 64,
    fontFamily: 'ui-monospace',
  },
  endCard: { text: 'Thanks', duration: 1.5 },
  stills: { mode: 'with-video', scale: 2 },
  corePlugins: { fileExplorer: true },
  settings: {
    theme: 'moonstone',
    themeMode: 'light',
    baseFontSize: 16,
    readableLineLength: false,
    showFrontmatter: true,
  },
  setup: {
    vault: {
      files: [
        { path: 'Welcome.md', content: '# Welcome\n\n- item one\n- item two\n' },
        { path: 'Demo/Notes.md', content: 'body text' },
      ],
    },
    themes: ['moonstone'],
    plugins: ['obsidian-demo-plugin'],
    pluginSettings: { 'obsidian-demo-plugin': { enabled: true } },
    corePlugins: { graph: false },
    windowSize: { width: 1024, height: 640 },
    hideRibbon: true,
    hideStatusBar: true,
  },
  scenes: [{ id: 's1', name: 'One', actions: [{ type: 'open-file', name: 'Welcome' }] }],
});
