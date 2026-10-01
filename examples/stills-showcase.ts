import { defineScript } from 'obsidian-demo-recorder';

/**
 * Stills showcase (plan 031): the docs-screenshot pipeline in one script.
 *
 * Stills-only mode captures deterministic PNG/WebP assets without recording
 * video — no ffmpeg required:
 *
 *   npm run dev -- record examples/stills-showcase.ts --output-dir output/stills
 *
 * `stills.scale: 2` requests 2× density (the docs convention). If the
 * Obsidian/Electron build ignores the device-metrics override, the run falls
 * back to 1× with a loud warning — never a silently wrong-density file.
 *
 * The manifest story (plan 032): every run that captures stills also writes
 * `manifest.json` next to them — per still the stable id, file name, format,
 * pixel dimensions, density, clip selector, and a sha256 of the file bytes.
 * A docs pipeline treats that file as the contract: read it, re-hash each
 * still, and compare against the recorded `sha256` to detect stale assets
 * before publishing (or just run `verify`):
 *
 *   obsidian-demo-recorder verify examples/stills-showcase.ts --output-dir output/stills
 *
 * Exit code 0 means every still is FRESH; any STALE/MISSING exits 1.
 */
export default defineScript({
  id: 'stills-showcase',
  title: 'Stills Showcase',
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
        // A stock-vault panel so the full still has something beside the editor
        { type: 'open-panel', panel: 'backlink' },
        { type: 'wait-for', selector: '.backlink-pane' },
        // Full-viewport still → dashboard-full.png
        { type: 'screenshot', name: 'dashboard', id: 'dashboard-full' },
        // Element clip with padding, modern format → note-editor.webp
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
