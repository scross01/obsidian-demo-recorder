import { defineScript, SELECTORS } from 'obsidian-demo-recorder';

/**
 * Showcase 3 — Weekly review (wide frame)
 *
 * A project dashboard reviewed at the end of the week. Recorded at
 * 1280×800 to show the tool handles non-default resolutions — the
 * seeded dashboard (table, status callout, task list) fills the frame.
 *
 * Features exercised:
 *   - 1280×800 resolution
 *   - scroll through seeded content; cursor choreography (hide while
 *     scrolling, return for clicks)
 *   - toggle-view — reading mode renders the table and callout
 *   - open-command-palette (⌘ P) + search + Escape — show, don't execute
 *   - dblclick to select a word in source mode
 *
 * Run it:
 *   obsidian-demo-recorder record examples/showcase/03-weekly-review.ts
 */

export default defineScript({
  id: 'showcase-weekly-review',
  title: 'Weekly Review',
  format: 'mp4',
  width: 1280,
  height: 800,
  fps: 30,

  setup: {
    vault: {
      files: [
        {
          path: 'Dashboard.md',
          content: [
            '---',
            'week: 41',
            '---',
            '',
            '> [!summary] Status: on track',
            '> 6 of 8 tasks done. Two follow-ups carried into next week.',
            '',
            '## Workstreams',
            '',
            '| Workstream | Owner | Status |',
            '| ---------- | ----- | ------ |',
            '| Pricing page | Sam | In review |',
            '| Onboarding emails | Ana | Shipped |',
            '| Docs refresh | You | In progress |',
            '| Launch post | You | Not started |',
            '',
            '## Carried over',
            '',
            '- [x] Collect testimonials',
            '- [x] Book usability sessions',
            '- [ ] Rewrite the hero copy',
            '- [ ] Trim the changelog',
            '',
            '## Reading',
            '',
            'The review ritual is borrowed from [[Weekly Review|last week]] — same three questions, new numbers.',
            '',
          ].join('\n'),
        },
        {
          path: 'Weekly Review.md',
          content: [
            '1. What shipped?',
            '2. What stalled?',
            '3. What is the one thing next week?',
            '',
          ].join('\n'),
        },
      ],
    },
    settings: {
      themeMode: 'dark',
      spellcheck: false,
      readableLineLength: false,
    },
    hideStatusBar: true,
    hideLeftSidebar: true,
    hideRightSidebar: true,
  },

  titleCard: { text: 'Weekly review', subtitle: 'One dashboard, every project', duration: 2.5 },

  scenes: [
    // ── Scene 1: Scroll the dashboard, cursor tucked away ──
    {
      id: 'scroll',
      name: 'Scroll through the dashboard',
      actions: [
        { type: 'open-file', name: 'Dashboard' },
        { type: 'wait-for', selector: SELECTORS.ACTIVE_EDITOR },
        { type: 'focus-editor' },
        { type: 'wait', ms: 400 },

        { type: 'cursor-hide' },
        { type: 'overlay-show', text: 'Scroll the dashboard', duration: 1800, step: 1, total: 4 },
        { type: 'scroll', selector: SELECTORS.ACTIVE_EDITOR, direction: 'down' },
        { type: 'wait', ms: 600 },
        { type: 'scroll', selector: SELECTORS.ACTIVE_EDITOR, direction: 'down' },
        { type: 'wait', ms: 900 },
        { type: 'scroll', selector: SELECTORS.ACTIVE_EDITOR, direction: 'up', amount: 5 },
        { type: 'cursor-show' },
        { type: 'wait', ms: 500 },
      ],
    },

    // ── Scene 2: Reading mode — the dashboard renders ──
    {
      id: 'rendered',
      name: 'Toggle to reading mode',
      actions: [
        { type: 'overlay-show', text: 'Ctrl E — reading mode', duration: 1800, step: 2, total: 4 },
        { type: 'toggle-view', mode: 'preview' },
        { type: 'wait-for', selector: SELECTORS.PREVIEW_VIEW, timeout: 5000 },
        { type: 'wait', ms: 700 },
        // Scope to the reading view — the hidden source view renders its own
        // invisible copies of tables and checkboxes.
        { type: 'hover', selector: '.markdown-reading-view table' },
        { type: 'wait', ms: 1400 },
        // Scope to the reading view — the hidden source-view container also
        // renders checkboxes, and its copies are invisible.
        { type: 'click', selector: '.markdown-reading-view .task-list-item-checkbox' },
        { type: 'wait', ms: 700 },
      ],
    },

    // ── Scene 3: The command palette ──
    // Ends with the palette STILL OPEN. It used to press Escape here, which
    // landed the scene on exactly the frame scene 2 had finished on — 0.02% of
    // pixels different, which verify:showcase's scene-progression assertion
    // (added 2026-10-04) caught. The palette closing is now scene 4's first
    // beat, so the cut lands on something the viewer has not seen.
    {
      id: 'palette',
      name: 'Open the command palette',
      actions: [
        { type: 'overlay-show', text: '⌘ P — every command', duration: 1800, step: 3, total: 4 },
        { type: 'open-command-palette' },
        { type: 'wait-for', selector: SELECTORS.PROMPT_INPUT, timeout: 3000 },
        { type: 'type', text: 'theme', delay: 55 },
        { type: 'wait', ms: 1400 },
      ],
    },

    // ── Scene 4: Source mode — select a word ──
    {
      id: 'source',
      name: 'Select a word in source mode',
      actions: [
        // Close the palette scene 3 left open (see note there).
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },
        { type: 'toggle-view', mode: 'source' },
        { type: 'wait-for', selector: SELECTORS.SOURCE_VIEW, timeout: 5000 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 400 },
        {
          type: 'overlay-show',
          text: 'Double-click selects a word',
          duration: 1800,
          step: 4,
          total: 4,
        },
        // Target a line that HAS TEXT. `SELECTORS.EDITOR_LINE` resolves
        // visible-first `.first()`, and this note's first visible line is blank
        // (measured) — so the double-click selected nothing and the scene
        // promised a word it never produced. Caught by the assertion below.
        { type: 'dblclick', text: 'Status: on track' },
        { type: 'wait', ms: 1200 },

        // Assert the beat landed: the scene promises "Double-click selects a
        // word", so a selection must actually exist. A dblclick that landed on
        // the wrong line — or on a hidden duplicate, the failure mode plan 052
        // documented — records cleanly and demonstrates nothing.
        {
          type: 'wait-for',
          fn: '() => (window.getSelection()?.toString() ?? \'\').trim().length > 0',
          timeout: 5000,
        },
      ],
    },
  ],

  endCard: { text: 'obsidian-demo-recorder', subtitle: 'Script. Record. Share.', duration: 2.5 },
});
