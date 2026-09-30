import { defineScript } from 'obsidian-demo-recorder';

/**
 * YAML vault config example.
 *
 * Instead of an inline config, create a config.yaml file alongside this script:
 *
 * ```yaml
 * # config.yaml
 * files:
 *   - path: "Getting Started.md"
 *     content: "# Getting Started\n\nWelcome to the demo!"
 *   - path: "Notes/Demo.md"
 *     content: "## Demo Content\n\nThis note was created by the demo script."
 *
 * settings:
 *   theme: dark
 *   baseFontSize: 16
 *   readableLineLength: true
 * ```
 *
 * Run with:
 *   obsidian-demo-recorder record yaml-config-demo.ts --vault-config config.yaml
 *
 * JSON equivalent (config.json):
 * ```json
 * {
 *   "files": [
 *     { "path": "Getting Started.md", "content": "# Getting Started\n\nWelcome to the demo!" }
 *   ],
 *   "settings": {
 *     "theme": "dark",
 *     "baseFontSize": 16
 *   }
 * }
 * ```
 */
export default defineScript({
  id: 'yaml-config-demo',
  title: 'YAML Config Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'YAML Config', subtitle: '--vault-config with YAML support', duration: 3 },
  scenes: [
    {
      id: 'show-files',
      name: 'Open vault files',
      actions: [
        { type: 'open-file', name: 'Getting Started' },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],
  endCard: { text: 'YAML Config Demo', duration: 2 },
});
