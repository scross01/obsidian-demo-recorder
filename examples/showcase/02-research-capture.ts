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
 *   - highlight (element spotlight, plan 054) on the backlinks panel
 *   - click a BACKLINK entry inside that panel (deliberately NOT right-click:
 *     macOS serves that menu natively, so it is never captured)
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
        // Two more notes exist for ONE reason: scene 3 opens the backlinks
        // panel on Literature notes, and without these it renders "No
        // backlinks found. 0" — a valid recording that demonstrates nothing.
        // A backlink is an INBOUND link, so the existing notes could not produce
        // one: Literature notes links OUT to the primer, and nothing linked
        // back. These two cover both halves of the panel:
        {
          // → "Linked mentions": a real [[link]] back. This is what makes the
          //   panel say 1 instead of 0.
          path: 'Research/Reading list.md',
          content: [
            'Start with the interview excerpts collected in [[Literature notes]].',
            '',
            '- [ ] Fold the Zettelkasten passage into the summary',
            '- [ ] Tag the workflow quotes',
            '',
          ].join('\n'),
        },
        {
          // → "Unlinked mentions": the name in plain prose, no brackets. Shows
          //   Obsidian noticing a mention that is not a link yet.
          path: 'Sources/Loose threads.md',
          content: [
            'Still to fold into Literature notes before the write-up:',
            '',
            '- The folder-taxonomy rant',
            '- Who actually owns the migration',
            '',
          ].join('\n'),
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

        { type: 'overlay-show', text: 'Capture the quote', duration: 1800, step: 1, total: 5 },
        {
          type: 'type',
          text: '> “I stopped using folders entirely once backlinks clicked.”',
          delay: 28,
        },
        { type: 'press', key: 'Enter' },
        { type: 'wait', ms: 400 },

        { type: 'overlay-show', text: 'Link your thinking', duration: 1800, step: 2, total: 5 },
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

        { type: 'overlay-show', text: 'Links are first-class', duration: 1800, step: 3, total: 5 },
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
        { type: 'overlay-show', text: 'Backlinks — automatic', duration: 1800, step: 4, total: 5 },
        { type: 'open-panel', panel: 'backlink' },
        { type: 'wait-for', selector: SELECTORS.BACKLINK_PANEL, timeout: 5000 },
        { type: 'mouse-move', selector: SELECTORS.RIGHT_SIDEBAR, movement: 'natural' },
        { type: 'wait', ms: 1200 },

        // "Look here" — the spotlight the overlay cannot do: the overlay
        // narrates at the bottom of the frame, so pointing at a specific
        // control needs an element-anchored ring.
        { type: 'highlight', selector: SELECTORS.BACKLINK_PANEL, duration: 1600 },
        { type: 'wait', ms: 700 },

        {
          type: 'overlay-show',
          text: 'Follow the backlink — no context menu needed',
          duration: 2000,
          step: 5,
          total: 5,
        },
        // The click lands INSIDE the backlinks panel, not in the note body, so
        // the narration is literally true: this is what following a backlink
        // means. Measured against this build — the entry is a
        // `div.tree-item.search-result`, not an <a>, and the panel holds two
        // `.backlink-pane` sections (linked + unlinked), so this needs
        // plan 052's visible-first rule to avoid the hidden one.
        { type: 'click', selector: '.backlink-pane .search-result' },
        // Assert the story actually landed. Every other check in this demo is
        // shape; without this, clicking the wrong link (as this scene once did,
        // targeting a link in the note body) still produced a valid recording
        // that verify:showcase happily passed. A failing wait-for takes the
        // run's exit code with it, so the harness notices.
        {
          type: 'wait-for',
          selector: '.workspace-tab-header.is-active:has-text("Reading list")',
          timeout: 5000,
        },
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
