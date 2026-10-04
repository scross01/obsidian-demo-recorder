import { defineScript, macros, SELECTORS } from 'obsidian-demo-recorder';

/**
 * Showcase 1 — Morning planning
 *
 * A finished, publishable demo: a user plans their day in a daily note,
 * jumps to a project note with the quick switcher, and completes two
 * tasks in reading mode.
 *
 * Features exercised:
 *   - setup (seeded vault, dark theme, chrome reduced to the editor)
 *   - titleCard / endCard (default chrome — violet accent comes from the theme)
 *   - open-file, focus-editor, type (natural typing delay)
 *   - overlay-show (short step narration, bottom-center)
 *   - open-switcher + wait-for + type + press (quick switcher flow)
 *   - toggle-view (reading mode renders checkboxes and callouts)
 *   - click (blue ripple = left click)
 *
 * Run it:
 *   obsidian-demo-recorder record examples/showcase/01-morning-planning.ts
 *
 * Prefer to see it first?
 *   obsidian-demo-recorder record examples/showcase/01-morning-planning.ts --preview
 */

const typeItem = (text: string) => [
  { type: 'type' as const, text, delay: 45 },
  { type: 'press' as const, key: 'Enter' as const },
];

export default defineScript({
  id: 'showcase-morning-planning',
  title: 'Morning Planning',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  setup: {
    vault: {
      files: [
        {
          path: 'Daily Notes/2026-10-05.md',
          content: [
            '---',
            'type: daily',
            'date: 2026-10-05',
            '---',
            '',
            '## Agenda',
            '',
            '',
            '## Notes',
            '',
            '> [!tip] Start with the hardest task',
            '> Momentum before noon beats motivation after lunch.',
            '',
          ].join('\n'),
        },
        {
          path: 'Projects/Website Redesign.md',
          content: [
            '---',
            'status: active',
            'due: 2026-11-14',
            '---',
            '',
            '> [!summary] This week',
            '> Finish the pricing page and review the hero copy.',
            '',
            '## Tasks',
            '',
            '- [ ] Pricing page wireframes',
            '- [ ] Hero copy second draft',
            '- [ ] Collect testimonials',
            '- [ ] Book usability sessions',
            '',
            '## Notes',
            '',
            'Discussed the pricing tiers with design — [[2026-10-05]] has the follow-ups.',
            '',
          ].join('\n'),
        },
        {
          path: 'Projects/Launch Checklist.md',
          content: [
            '## Open items',
            '',
            '- [ ] Draft announcement post',
            '- [ ] Update the changelog',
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

  titleCard: { text: 'Morning planning', subtitle: 'obsidian-demo-recorder', duration: 2.5 },

  scenes: [
    // ── Scene 1: Open the daily note and type the agenda ──
    {
      id: 'agenda',
      name: 'Type the agenda in the daily note',
      actions: [
        { type: 'open-file', name: '2026-10-05' },
        { type: 'wait-for', selector: SELECTORS.ACTIVE_EDITOR },
        { type: 'focus-editor' },
        { type: 'wait', ms: 400 },

        { type: 'overlay-show', text: 'Plan the day', duration: 2000, step: 1, total: 4 },
        ...macros(typeItem, 'Draft the launch announcement'),
        ...macros(typeItem, 'Review pricing page copy'),
        ...macros(typeItem, '1:1 with Sam at 2pm'),
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Scene 2: Quick switcher to the project note ──
    {
      id: 'switch-to-project',
      name: 'Jump to the project with the quick switcher',
      actions: [
        { type: 'overlay-show', text: '⌘ O — quick switcher', duration: 2000, step: 2, total: 4 },
        { type: 'open-switcher' },
        { type: 'wait-for', selector: SELECTORS.PROMPT_INPUT, timeout: 3000 },
        { type: 'type', text: 'Website', delay: 60 },
        { type: 'wait', ms: 700 },
        { type: 'press', key: 'Enter' },
        { type: 'wait-for', selector: SELECTORS.ACTIVE_EDITOR, timeout: 5000 },
        { type: 'wait', ms: 600 },
      ],
    },

    // ── Scene 3: Complete tasks in reading mode ──
    {
      id: 'complete-tasks',
      name: 'Complete tasks in reading mode',
      actions: [
        { type: 'overlay-show', text: 'Click to complete', duration: 2000, step: 3, total: 4 },
        { type: 'toggle-view', mode: 'preview' },
        { type: 'wait-for', selector: SELECTORS.PREVIEW_VIEW, timeout: 5000 },
        { type: 'wait', ms: 500 },

        // Two DIFFERENT checkboxes. These used to both target the bare
        // `.task-list-item-checkbox`, so plan 052's visible-first `.first()`
        // resolved the same box twice — check, then uncheck. The scene narrated
        // "Click to complete" and completed nothing, which produced a perfectly
        // valid recording. Caught by the end-state assertion below, not by
        // watching the video.
        //
        // `:nth-of-type`, not `:has-text()`: the click path also resolves the
        // selector with DOM `querySelectorAll` inside page.evaluate, and
        // `:has-text()` is a Playwright engine feature rather than CSS — it
        // throws there. nth-of-type is plain CSS and works on both sides.
        // Measured on this note: 1 → "Pricing page wireframes", 2 → "Hero copy
        // second draft", each visible and each toggling independently.
        // Scoped to the reading view: Obsidian keeps the hidden source-view
        // container mounted and its checkboxes are invisible.
        {
          type: 'click',
          selector:
            '.markdown-reading-view .task-list-item:nth-of-type(1) .task-list-item-checkbox',
        },
        { type: 'wait', ms: 700 },
        {
          type: 'click',
          selector:
            '.markdown-reading-view .task-list-item:nth-of-type(2) .task-list-item-checkbox',
        },
        { type: 'wait', ms: 900 },

        {
          type: 'overlay-show',
          text: 'Everything renders — callouts, links, checkboxes',
          duration: 2500,
          step: 4,
          total: 4,
        },
        { type: 'wait', ms: 2000 },

        // Assert the beat landed. The scene promises "Click to complete", so at
        // least one checkbox in the READING view must actually be checked — a
        // click that missed, or hit the hidden source-view duplicate, still
        // produces a valid recording that says nothing. Shape checks in
        // verify:showcase cannot see this; a failing wait-for takes the run's
        // exit code with it, which they do check.
        {
          type: 'wait-for',
          fn: '() => document.querySelectorAll(\'.markdown-reading-view .task-list-item-checkbox:checked\').length > 0',
          timeout: 5000,
        },
      ],
    },
  ],

  endCard: { text: 'obsidian-demo-recorder', subtitle: 'Script. Record. Share.', duration: 2.5 },
});
