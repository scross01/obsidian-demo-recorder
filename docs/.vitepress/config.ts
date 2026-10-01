import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'Demo Recorder for Obsidian',
  description: 'Script, record, and produce polished demo videos for Obsidian plugins and workflows.',
  base: '/obsidian-demo-recorder/',
  lastUpdated: true,
  cleanUrls: true,
  // docs/DESIGN.md: dark is the canonical system; the appearance toggle
  // opens in dark and lets readers flip to the light theme (docs/DESIGN.md
  // → Colors → Light theme).
  appearance: 'dark',
  srcExclude: ['DESIGN.md'],

  markdown: {
    config(md) {
      // Assistive tech: alert-style containers carry role="note" in the
      // server-rendered HTML (no client JS needed). VitePress registers
      // container rules before user config runs, so we wrap them here.
      for (const name of ['tip', 'info', 'warning', 'danger', 'note', 'caution', 'important']) {
        const key = `container_${name}_open`;
        const orig = md.renderer.rules[key];
        md.renderer.rules[key] = (tokens, idx, options, env, self) => {
          const html = orig
            ? orig(tokens, idx, options, env, self)
            : self.renderToken(tokens, idx, options);
          if (tokens[idx].nesting !== 1 || html.includes('role=')) return html;
          return html.replace(/^<([a-zA-Z-]+)/, '<$1 role="note"');
        };
      }
    },
  },

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/obsidian-demo-recorder/logo.svg' }],
  ],

  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'Demo Recorder',

    nav: [
      { text: 'Guide', link: '/getting-started' },
      { text: 'Scripting', link: '/scripting/' },
      { text: 'Vault Config', link: '/vault/' },
      { text: 'Examples', link: '/examples/getting-started' },
      { text: 'Editor', link: '/editor' },
      { text: 'Reference', link: '/reference/actions' },
    ],

    sidebar: [
      {
        text: 'Introduction',
        items: [
          { text: 'Why obsidian-demo-recorder?', link: '/' },
          { text: 'Installation', link: '/installation' },
          { text: 'Getting Started', link: '/getting-started' },
        ],
      },
      {
        text: 'Scripting',
        collapsed: false,
        items: [
          { text: 'Overview', link: '/scripting/' },
          { text: 'Actions', link: '/scripting/actions' },
          { text: 'Scenes', link: '/scripting/scenes' },
          { text: 'Cursor & Mouse', link: '/scripting/cursor' },
          { text: 'Selector Constants', link: '/scripting/selectors' },
          { text: 'Overlays & Annotations', link: '/scripting/overlays' },
          { text: 'Timing & Transitions', link: '/scripting/timing' },
        ],
      },
      {
        text: 'Vault Configuration',
        collapsed: false,
        items: [
          { text: 'Overview', link: '/vault/' },
          { text: 'Files & Content', link: '/vault/files' },
          { text: 'Plugins', link: '/vault/plugins' },
          { text: 'Themes & Settings', link: '/vault/themes' },
        ],
      },
      {
        text: 'CLI',
        items: [
          { text: 'Reference', link: '/cli/' },
        ],
      },
      {
        text: 'Editor',
        collapsed: false,
        items: [
          { text: 'Visual editor', link: '/editor' },
        ],
      },
      {
        text: 'Examples',
        collapsed: false,
        items: [
          { text: 'Getting Started', link: '/examples/getting-started' },
          { text: 'Plugin Showcase', link: '/examples/plugin-showcase' },
          { text: 'Tutorial Video', link: '/examples/tutorial-video' },
          { text: 'Advanced Techniques', link: '/examples/advanced' },
          { text: 'Plugin Demo Guide', link: '/guides/plugin-demo' },
        ],
      },
      {
        text: 'Reference',
        collapsed: false,
        items: [
          { text: 'Actions', link: '/reference/actions' },
          { text: 'Configuration', link: '/reference/config' },
          { text: 'Obsidian Reference', link: '/obsidian-reference' },
        ],
      },
      {
        text: 'Help',
        items: [
          { text: 'Troubleshooting', link: '/troubleshooting' },
        ],
      },
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/scross01/obsidian-demo-recorder' },
    ],

    search: {
      provider: 'local',
    },

    editLink: {
      pattern: 'https://github.com/scross01/obsidian-demo-recorder/edit/main/docs/:path',
      text: 'Edit this page on GitHub',
    },

    footer: {
      message: 'Released under the MIT License.',
      copyright: '© 2026 Stephen Cross',
    },
  },
});
