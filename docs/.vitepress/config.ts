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
    // Brand: the badge is the icon form, not the mark — a filled violet tile
    // survives a tab strip where the mark's hairlines do not. The SVG follows
    // prefers-color-scheme, which is correct for a favicon (it follows the
    // browser, not this site), with PNG fallbacks for older clients.
    //
    // The 16px PNG is NOT the badge. The badge's divider and list rows are
    // 1.9 and 1.8 grid units, which at 16px are 0.95px and 0.90px and
    // antialias to a tint — measured knockout core 57% and 47% — so the badge
    // reads as a violet lozenge at that size. favicon-16 widens the divider to
    // 4.0 units and drops the rows; it holds a true hole at 16px. See
    // brand/README.md. A <link sizes> has no media query, so this one bakes
    // the light ground; the SVG above remains the scheme-aware source of truth.
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/obsidian-demo-recorder/favicon.svg' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/obsidian-demo-recorder/favicon-32.png' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/obsidian-demo-recorder/favicon-16.png' }],
    ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: '/obsidian-demo-recorder/favicon-180.png' }],
  ],

  themeConfig: {
    // The nav lockup is rendered by theme/index.ts, so the stock logo/siteTitle
    // pair is unused. siteTitle is kept as the <title> fallback.
    siteTitle: 'Demo Recorder for Obsidian',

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
          { text: 'Showcase', link: '/examples/showcase' },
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
