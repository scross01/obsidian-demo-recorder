import { defineScript } from 'obsidian-demo-recorder';

/**
 * Demo 5: Wait & Synchronization
 *
 * Actions demonstrated:
 *   - wait (explicit millisecond pause)
 *   - wait-for selector (wait for DOM element to appear)
 *   - wait-for text (wait for text content to appear)
 *   - wait-for fn (wait for JavaScript condition)
 *   - scroll-to (scroll element into view)
 *
 * Verification:
 *   - wait pauses for the exact specified duration
 *   - wait-for selector proceeds when element appears (or times out)
 *   - wait-for text proceeds when text content appears
 *   - wait-for fn proceeds when JS condition returns truthy
 *   - scroll-to brings off-screen elements into view
 */

export default defineScript({
  id: 'demo-wait-and-sync',
  title: 'Wait & Synchronization',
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
          path: 'Long Note.md',
          content: Array.from(
            { length: 40 },
            (_, i) =>
              `## Section ${i + 1}\n\nThis is the content of section ${i + 1}. Each section contains important information that requires scrolling to reach.\n`,
          ).join('\n'),
        },
        {
          path: 'Data View.md',
          content:
            '| Item | Status | Priority |\n|------|--------|----------|\n| Alpha | Active | High |\n| Beta | Pending | Medium |\n| Gamma | Complete | Low |\n',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
    },
    hideRightSidebar: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'Wait & Sync',
    subtitle: 'wait · wait-for · scroll-to',
    duration: 3,
  },

  scenes: [
    // ── Explicit wait ──
    {
      id: 'explicit-wait',
      name: 'wait — explicit millisecond pauses',
      actions: [
        { type: 'overlay-show', text: 'wait — 500ms pause', duration: 2000 },
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'type', text: 'Short pause...\n', delay: 40 },
        { type: 'wait', ms: 500 },
        { type: 'overlay-show', text: 'wait — 2000ms pause', duration: 2000 },
        { type: 'wait', ms: 2000 },
        { type: 'type', text: 'Longer pause complete.\n', delay: 40 },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── wait-for selector ──
    {
      id: 'wait-for-selector',
      name: 'wait-for selector — wait for DOM element',
      actions: [
        { type: 'overlay-show', text: 'wait-for selector — wait for prompt input', duration: 2500 },
        { type: 'press', key: 'Meta+p' },
        {
          type: 'wait-for',
          selector: '.prompt-input',
          timeout: 5000,
        },
        { type: 'wait', ms: 500 },
        { type: 'type', text: 'graph', delay: 50 },
        { type: 'wait', ms: 1000 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },
      ],
    },

    // ── wait-for text ──
    {
      id: 'wait-for-text',
      name: 'wait-for text — wait for text content to appear',
      actions: [
        { type: 'overlay-show', text: 'wait-for text — wait for typed content', duration: 2500 },
        { type: 'focus-editor' },
        { type: 'type', text: 'Searching for this text\n', delay: 40 },
        {
          type: 'wait-for',
          text: 'Searching for this text',
          timeout: 5000,
        },
        { type: 'overlay-show', text: 'Text found! Proceeding...', duration: 1500 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── wait-for fn ──
    {
      id: 'wait-for-fn',
      name: 'wait-for fn — wait for JavaScript condition',
      actions: [
        {
          type: 'overlay-show',
          text: 'wait-for fn — JS condition: editor has content',
          duration: 2500,
        },
        { type: 'focus-editor' },
        { type: 'press', key: 'End' },
        { type: 'type', text: '\nConditional wait test passed!\n', delay: 40 },
        {
          type: 'wait-for',
          fn: '() => document.querySelector(".cm-content")?.textContent?.includes("Conditional wait test passed")',
          timeout: 5000,
        },
        { type: 'overlay-show', text: 'Condition met! Content verified.', duration: 1500 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── scroll-to ──
    {
      id: 'scroll',
      name: 'scroll-to — scroll element into view',
      actions: [
        { type: 'overlay-show', text: 'scroll — scroll to bottom of long note', duration: 2500 },
        { type: 'open-file', name: 'Long Note' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 300 },
        { type: 'scroll', selector: '.cm-scroller', direction: 'down' },
        { type: 'scroll', selector: '.cm-scroller', direction: 'down' },
        { type: 'scroll', selector: '.cm-scroller', direction: 'down' },
        { type: 'scroll', selector: '.cm-scroller', direction: 'down' },
        { type: 'wait', ms: 1000 },

        { type: 'overlay-show', text: 'scroll — back to top', duration: 2500 },
        { type: 'scroll', selector: '.cm-scroller', direction: 'up' },
        { type: 'scroll', selector: '.cm-scroller', direction: 'up' },
        { type: 'scroll', selector: '.cm-scroller', direction: 'up' },
        { type: 'scroll', selector: '.cm-scroller', direction: 'up' },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],

  endCard: {
    text: 'Wait & Sync',
    subtitle: 'wait · wait-for · scroll-to',
    duration: 2,
  },
});
