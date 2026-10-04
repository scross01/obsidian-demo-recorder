import { defineScript, SELECTORS } from 'obsidian-demo-recorder';

/**
 * Showcase 4 — The recorder tour (this video is a script)
 *
 * The tool demos itself: the presentation craft is the subject. Cursor
 * choreography, scene transitions, and element-clipped stills — all from
 * one script, one run.
 *
 * Features exercised:
 *   - cursor-hide / cursor-show (choreography around quiet moments)
 *   - transition (cut → dissolve) between notes
 *   - screenshot with a `selector` element clip — stills land next to the
 *     video (stills: { mode: 'with-video' })
 *   - overlay narration and default chrome cards
 *
 * Run it:
 *   obsidian-demo-recorder record examples/showcase/04-recorder-tour.ts
 *
 * The stills written by this run are verified with:
 *   obsidian-demo-recorder verify examples/showcase/04-recorder-tour.ts
 */

export default defineScript({
  id: 'showcase-recorder-tour',
  title: 'The Recorder Tour',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  // Video AND stills from one run — the callout clip becomes a doc asset.
  stills: { mode: 'with-video' },

  setup: {
    vault: {
      files: [
        {
          path: 'Announcement.md',
          content: [
            'Scripted demos, every time identical, in your vault\u2019s own theme.',
            '',
            '> [!tip] Deterministic by design',
            '> The same script records the same video — no re-takes.',
            '',
          ].join('\n'),
        },
        {
          path: 'Changelog.md',
          content: [
            '## 2.0',
            '',
            '- Preview mode: rehearse without recording',
            '- Stills manifest with `verify`',
            '- Branded CLI header',
            '',
          ].join('\n'),
        },
        {
          // Scene 1 types into this note with `focus-editor position:'end'`,
          // so the caret lands at the end of the document instead of wherever
          // the focus click mapped to. Typing into Announcement.md without it
          // can land inside the callout below and demote it.
          path: 'Scratch.md',
          content: ['Notes from today\u2019s run:', '', 'Take 4 looked good.', ''].join('\n'),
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

  titleCard: { text: 'obsidian-demo-recorder', subtitle: 'This video is a script', duration: 2.5 },

  scenes: [
    // ── Beat 1: The cursor is DOM, not a mouse ──
    {
      id: 'cursor',
      name: 'Cursor choreography',
      actions: [
        { type: 'open-file', name: 'Scratch' },
        { type: 'wait-for', selector: SELECTORS.ACTIVE_EDITOR },
        // `position` picks where the caret lands before the typing below —
        // without it the caret follows the focus click and can land inside a
        // callout, silently demoting it to a blockquote.
        { type: 'focus-editor', position: 'end' },
        { type: 'wait', ms: 300 },

        { type: 'overlay-show', text: 'The cursor is DOM — not a screen mouse', duration: 2200 },
        { type: 'type', text: 'Every take is identical.', delay: 40 },
        { type: 'wait', ms: 900 },

        { type: 'overlay-show', text: 'Hide it for quiet moments…', duration: 1800 },
        { type: 'cursor-hide' },
        { type: 'wait', ms: 1600 },
        { type: 'cursor-show' },
        { type: 'overlay-show', text: '…and back when it matters', duration: 1800 },
        { type: 'wait', ms: 1600 },

        // Assert the typing landed. The overlay above types "Every take is
        // identical" into a seeded callout, and the whole point of
        // `focus-editor position:'end'` (plan 051) is that the caret must not
        // land inside the callout and demote it to a blockquote. That demotion
        // is NOT caught here — the text is present either way, and the
        // source-view callout class is Obsidian-version-specific, so a selector
        // for it would be fragile. Asserting the text is the robust half; the
        // callout-survives property still needs watching by eye.
        {
          type: 'wait-for',
          fn: '() => document.querySelector(\'.cm-content\')?.textContent?.includes(\'Every take is identical\') ?? false',
          timeout: 5000,
        },
      ],
    },

    // ── Beat 2: Transitions between notes ──
    {
      id: 'transitions',
      name: 'Scene transitions',
      actions: [
        { type: 'overlay-show', text: 'Transitions: cut, dissolve, fade', duration: 2000 },
        { type: 'transition', style: 'cut', duration: 0.5 },
        { type: 'open-file', name: 'Changelog' },
        { type: 'wait-for', selector: SELECTORS.ACTIVE_EDITOR },
        { type: 'wait', ms: 800 },

        { type: 'transition', style: 'dissolve', duration: 1 },
        { type: 'open-file', name: 'Announcement' },
        { type: 'wait-for', selector: SELECTORS.ACTIVE_EDITOR },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Beat 3: Stills from the same run ──
    {
      id: 'stills',
      name: 'Element-clipped stills',
      actions: [
        { type: 'toggle-view', mode: 'preview' },
        { type: 'wait-for', selector: SELECTORS.PREVIEW_VIEW, timeout: 5000 },
        // Reading mode paints sections progressively — give the callout a beat
        // to lay out before clipping it (measured: ~1 s on this build).
        { type: 'wait', ms: 1200 },

        { type: 'overlay-show', text: 'Video and stills from one script', duration: 2000 },
        {
          type: 'screenshot',
          name: 'callout clip',
          id: 'callout-clip',
          // Scope to the reading view — the hidden source view renders its
          // own invisible callout, which .first() would otherwise pick.
          selector: '.markdown-reading-view .callout',
          padding: 8,
          format: 'webp',
          quality: 90,
        },
        { type: 'wait', ms: 1600 },
      ],
    },
  ],

  endCard: { text: 'obsidian-demo-recorder', subtitle: 'Script. Record. Share.', duration: 2.5 },
});
