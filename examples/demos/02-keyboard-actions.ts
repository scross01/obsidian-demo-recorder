import { defineScript } from 'obsidian-demo-recorder';

/**
 * Demo 2: Keyboard Actions
 *
 * Actions demonstrated:
 *   - press (single key: Enter, Escape, Tab, Backspace)
 *   - press with modifier combos (Meta+p, Meta+o)
 *   - press with repeat
 *   - dblclick (double-click to select word)
 *   - open-command-palette
 *   - open-switcher
 *
 * Verification:
 *   - Single key presses produce expected results (new lines, tab indent)
 *   - Modifier combos open correct Obsidian features
 *   - repeat=N fires the key N times
 *   - dblclick selects a word in the editor
 */

export default defineScript({
  id: 'demo-keyboard-actions',
  title: 'Keyboard Actions',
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
          path: 'Meeting Notes.md',
          content: '# Meeting Notes\n\n## Agenda\n\n- Budget review\n- Timeline update\n- Action items\n\n## Notes\n\nDiscussed Q3 targets and resource allocation.\n',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
      livePreview: true,
    },
    hideLeftSidebar: true,
    hideRightSidebar: true,
    hideRibbon: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'Keyboard Actions',
    subtitle: 'press · combos · repeat · dblclick',
    duration: 3,
  },

  scenes: [
    // ── Single key presses ──
    {
      id: 'single-keys',
      name: 'Single key presses — Enter, Tab, Backspace',
      actions: [
        { type: 'overlay-show', text: 'press — Enter', duration: 2000 },
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'type', text: '# Keyboard Demo', delay: 40 },
        { type: 'press', key: 'Enter' },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'Line 1', delay: 40 },
        { type: 'press', key: 'Enter' },

        // Tab indent
        { type: 'overlay-show', text: 'press — Tab', duration: 2000 },
        { type: 'press', key: 'Tab' },
        { type: 'type', text: 'Indented item', delay: 40 },
        { type: 'press', key: 'Enter' },

        // Backspace
        { type: 'overlay-show', text: 'press — Backspace × 5', duration: 2000 },
        { type: 'type', text: 'Typo xxx', delay: 40 },
        { type: 'press', key: 'Backspace', repeat: 4 },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Modifier combos ──
    {
      id: 'modifier-combos',
      name: 'Modifier key combos — Meta+P, Meta+O',
      actions: [
        { type: 'overlay-show', text: 'press — Meta + P (Command Palette)', duration: 2500 },
        { type: 'press', key: 'Meta+p' },
        { type: 'wait', ms: 800 },
        { type: 'type', text: 'toggle', delay: 50 },
        { type: 'wait', ms: 1000 },
        { type: 'overlay-show', text: 'press — Escape (cancel)', duration: 2000 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },

        { type: 'overlay-show', text: 'press — Meta + O (Quick Switcher)', duration: 2500 },
        { type: 'press', key: 'Meta+o' },
        { type: 'wait', ms: 800 },
        { type: 'type', text: 'Meeting', delay: 50 },
        { type: 'wait', ms: 1000 },
        { type: 'overlay-show', text: 'press — Escape (cancel)', duration: 2000 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },
      ],
    },

    // ── Semantic actions: open-command-palette, open-switcher ──
    {
      id: 'semantic-shortcuts',
      name: 'Semantic actions — open-command-palette, open-switcher',
      actions: [
        { type: 'overlay-show', text: 'open-command-palette', duration: 2500 },
        { type: 'open-command-palette' },
        { type: 'wait', ms: 1000 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },

        { type: 'overlay-show', text: 'open-switcher', duration: 2500 },
        { type: 'open-switcher' },
        { type: 'wait', ms: 1000 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },
      ],
    },

    // ── Repeat count ──
    {
      id: 'repeat-count',
      name: 'Press with repeat — Arrow keys',
      actions: [
        { type: 'overlay-show', text: 'press — ArrowDown × 3 (repeat)', duration: 2500 },
        { type: 'press', key: 'Enter' },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'repeat demo:', delay: 40 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'Move up three lines then back down', delay: 40 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'Using press repeat parameter', delay: 40 },
        { type: 'wait', ms: 300 },
        { type: 'press', key: 'ArrowUp', repeat: 3 },
        { type: 'wait', ms: 600 },
        { type: 'press', key: 'ArrowDown', repeat: 3 },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Double-click ──
    {
      id: 'dblclick',
      name: 'Double-click — select word',
      actions: [
        { type: 'open-file', name: 'Meeting Notes' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },

        // Double-click on the first line to select a word
        { type: 'overlay-show', text: 'dblclick — select word in editor', duration: 2500 },
        { type: 'dblclick', selector: '.cm-line' },
        { type: 'wait', ms: 1000 },

        // Type replacement text to show the selection worked
        { type: 'overlay-show', text: 'dblclick — replace selected word', duration: 2000 },
        { type: 'type', text: 'Topics', delay: 50 },
        { type: 'wait', ms: 800 },
      ],
    },
  ],

  endCard: {
    text: 'Keyboard Actions',
    subtitle: 'press · combos · repeat · dblclick',
    duration: 2,
  },
});
