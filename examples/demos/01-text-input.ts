import { defineScript } from 'obsidian-demo-recorder';

/**
 * Demo 1: Text Input & Typing
 *
 * Actions demonstrated:
 *   - type (with delay variations: natural 50ms, fast 30ms, slow 80ms)
 *   - fill (instant value set, no keystroke simulation)
 *   - type-in-file (compound helper: open + focus + type)
 *   - overlay-show / overlay-hide (feature labels)
 *
 * Verification:
 *   - Characters appear one at a time with visible cursor
 *   - Different typing speeds are clearly distinguishable
 *   - fill sets the value instantly without per-character animation
 *   - type-in-file opens the file and begins typing automatically
 */

export default defineScript({
  id: 'demo-text-input',
  title: 'Text Input & Typing',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  setup: {
    vault: {
      files: [
        {
          path: 'Untitled.md',
          content: '',
        },
        {
          path: 'Quick Note.md',
          content: '',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
    },
    hideLeftSidebar: true,
    hideRightSidebar: true,
    hideRibbon: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'Text Input',
    subtitle: 'type · fill · type-in-file',
    duration: 3,
  },

  scenes: [
    // ── Natural typing (default 50ms) ──
    {
      id: 'type-natural',
      name: 'Type action — natural speed (50ms)',
      actions: [
        { type: 'overlay-show', text: 'type — delay 50ms (natural)', duration: 2500 },
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'type', text: '# Task List\n\n', delay: 50 },
        { type: 'type', text: 'Buy groceries\n', delay: 50 },
        { type: 'type', text: 'Write quarterly report', delay: 50 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Fast typing (30ms) ──
    {
      id: 'type-fast',
      name: 'Type action — fast speed (30ms)',
      actions: [
        { type: 'overlay-show', text: 'type — delay 30ms (fast)', duration: 2500 },
        { type: 'press', key: 'Enter' },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'Review pull requests\n', delay: 30 },
        { type: 'type', text: 'Ship v2.0 release\n', delay: 30 },
        { type: 'type', text: 'Update documentation', delay: 30 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Slow typing (80ms) ──
    {
      id: 'type-slow',
      name: 'Type action — slow speed (80ms)',
      actions: [
        { type: 'overlay-show', text: 'type — delay 80ms (slow, deliberate)', duration: 2500 },
        { type: 'press', key: 'Enter' },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'Plan next sprint', delay: 80 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── fill action ──
    {
      id: 'fill-demo',
      name: 'Fill action — instant value set',
      actions: [
        { type: 'overlay-show', text: 'fill — instant value, no keystrokes', duration: 2500 },
        { type: 'open-command-palette' },
        { type: 'wait', ms: 500 },
        {
          type: 'fill',
          selector: '.prompt-input',
          text: 'backlinks: Toggle backlinks',
        },
        { type: 'wait', ms: 2000 },
        { type: 'press', key: 'Escape' },
      ],
    },

    // ── type-in-file helper ──
    {
      id: 'type-in-file',
      name: 'type-in-file helper — compound action',
      actions: [
        { type: 'overlay-show', text: 'type-in-file — open + focus + type', duration: 2500 },
        {
          type: 'type-in-file',
          name: 'Quick Note',
          text: 'This was typed with type-in-file.\n',
          delay: 40,
        },
        { type: 'wait', ms: 500 },
        {
          type: 'type-in-file',
          name: 'Quick Note',
          text: 'It combines open-file, focus-editor, and type.',
          delay: 40,
        },
        { type: 'wait', ms: 1500 },
      ],
    },
  ],

  endCard: {
    text: 'Text Input',
    subtitle: 'type · fill · type-in-file',
    duration: 2,
  },
});
