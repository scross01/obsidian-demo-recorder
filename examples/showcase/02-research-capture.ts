import { defineScript, SELECTORS } from 'obsidian-demo-recorder';

/**
 * Showcase 2 — Research capture (light theme)
 *
 * This demo runs in LIGHT mode on purpose: the recorder's chrome
 * (cards, keyboard overlays, cursor) resolves through Obsidian's theme
 * variables, so it follows the vault's look. Pair it with demo 01 (dark)
 * to show both worlds.
 *
 * The story: capture a source, link it, and let backlinks do the work.
 *
 * Features exercised:
 *   - setup.settings.themeMode: 'light'
 *   - type with wikilinks and tags (+ waiting out the link suggestion popup)
 *   - toggle-view → hover on the rendered link (natural cursor arc)
 *   - open-panel (backlinks) + focus-sidebar + natural mouse-move
 *   - click on a rendered link (deliberately NOT right-click: macOS serves
 *     that menu natively, so it is never captured)
 *
 * Run it:
 *   obsidian-demo-recorder record examples/showcase/02-research-capture.ts
 */

export default defineScript({
  id: 'showcase-research-capture',
  title: 'Research Capture',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  setup: {
    vault: {
      files: [
        {
          path: 'Sources/Zettelkasten primer.md',
          content: [
            'Atomic notes, linked densely, beat perfectly filed folders.',
            '',
            '- [ ] Rewrite the summary in my own words',
            '',
          ].join('\n'),
        },
        {
          path: 'Research/Literature notes.md',
          content: [
            '---',
            'tags: [research]',
            '---',
            '',
            'A landing pad for highlights from sources — see [[Zettelkasten primer|the primer]].',
            '',
            '#research #workflow',
            '',
          ].join('\n'),
        },
        {
          path: 'Research/Interview transcript.md',
          content: ['“I stopped using folders entirely once backlinks clicked.”', ''].join('\n'),
        },
      ],
    },
    settings: {
      themeMode: 'light',
      spellcheck: false,
      readableLineLength: false,
    },
    hideStatusBar: true,
    hideLeftSidebar: true,
    hideRightSidebar: false, // demo 02 opens the backlinks panel
  },

  titleCard: { text: 'Research capture', subtitle: 'Links, tags, and backlinks', duration: 2.5 },

  scenes: [
    // ── Scene 1: Capture highlights into the literature note ──
    {
      id: 'capture',
      name: 'Capture a highlight with links and tags',
      actions: [
        { type: 'open-file', name: 'Literature notes' },
        { type: 'wait-for', selector: SELECTORS.ACTIVE_EDITOR },
        { type: 'focus-editor' },
        { type: 'wait', ms: 400 },

        { type: 'overlay-show', text: 'Capture the quote', duration: 1800 },
        {
          type: 'type',
          text: '> “I stopped using folders entirely once backlinks clicked.”',
          delay: 28,
        },
        { type: 'press', key: 'Enter' },
        { type: 'wait', ms: 400 },

        { type: 'overlay-show', text: 'Link your thinking', duration: 1800 },
        { type: 'type', text: 'From ', delay: 35 },
        { type: 'type', text: '[[Zettelkasten primer|the primer]]', delay: 55 },
        { type: 'wait', ms: 500 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: '#research #interviews', delay: 45 },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Scene 2: See the links rendered ──
    {
      id: 'rendered',
      name: 'Hover the rendered link',
      actions: [
        { type: 'toggle-view', mode: 'preview' },
        { type: 'wait-for', selector: SELECTORS.PREVIEW_VIEW, timeout: 5000 },
        { type: 'wait', ms: 500 },

        { type: 'overlay-show', text: 'Links are first-class', duration: 1800 },
        { type: 'hover', selector: SELECTORS.INTERNAL_LINK },
        { type: 'wait', ms: 1400 },
        { type: 'wait', ms: 400 },
      ],
    },

    // ── Scene 3: Backlinks panel — open a linked note from it ──
    // Deliberately NOT a right-click: on macOS the context menu is native OS
    // chrome, so it never reaches the screencast (see docs: right-click).
    {
      id: 'backlinks',
      name: 'Open backlinks and follow a link',
      actions: [
        { type: 'overlay-show', text: 'Backlinks — automatic', duration: 1800 },
        { type: 'open-panel', panel: 'backlink' },
        { type: 'wait-for', selector: SELECTORS.BACKLINK_PANEL, timeout: 5000 },
        { type: 'mouse-move', selector: SELECTORS.RIGHT_SIDEBAR, movement: 'natural' },
        { type: 'wait', ms: 1200 },

        { type: 'overlay-show', text: 'Follow a link — no context menu needed', duration: 2000 },
        { type: 'click', selector: '.markdown-reading-view .internal-link' },
        { type: 'wait', ms: 1200 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 400 },
      ],
    },
  ],

  endCard: {
    text: 'obsidian-demo-recorder',
    subtitle: 'Links, tags, and backlinks',
    duration: 2.5,
  },
});
