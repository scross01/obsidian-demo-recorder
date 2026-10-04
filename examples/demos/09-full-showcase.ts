import { defineScript, macros, SELECTORS } from 'obsidian-demo-recorder';

/**
 * Demo 9: Full Showcase
 *
 * A comprehensive demo combining most features into a realistic workflow.
 * Demonstrates how all the pieces work together to create a polished
 * demo video for an Obsidian plugin or workflow.
 *
 * Features exercised:
 *   - setup (vault files, settings, sidebar config)
 *   - titleCard / endCard (custom colors)
 *   - Macros (openNote, typeTask)
 *   - SELECTORS constants
 *   - open-file, focus-editor, open-switcher, open-command-palette
 *   - type, press (combos, repeat), fill
 *   - click, hover, dblclick
 *   - mouse-move (natural + linear), move-cursor-to
 *   - toggle-view (source/preview)
 *   - open-panel, focus-sidebar
 *   - scroll, scroll-to
 *   - overlay-show, overlay-hide
 *   - cursor-hide, cursor-show
 *   - wait, wait-for (selector, text)
 *   - evaluate (DOM queries, conditional logic)
 *   - screenshot, transition
 *   - Natural vs linear mouse movement
 */

const openNote = (name: string) => [
  { type: 'open-file' as const, name },
  { type: 'wait' as const, ms: 400 },
  { type: 'focus-editor' as const },
  { type: 'wait' as const, ms: 200 },
];

const typeTask = (text: string) => [
  { type: 'type' as const, text: `TODO ${text}`, delay: 35 },
  { type: 'press' as const, key: 'Enter' as const },
];

export default defineScript({
  id: 'demo-full-showcase',
  title: 'Full Feature Showcase',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  macros: { openNote, typeTask },

  setup: {
    vault: {
      files: [
        {
          path: 'My Tasks.md',
          content: '',
        },
        {
          path: 'Project Notes.md',
          content:
            'Planning and design documents for the project.\n\n## Goals\n\n- Ship v2.0 by end of quarter\n- Improve onboarding experience\n- Add keyboard shortcut support\n\n## Timeline\n\n| Phase | Duration | Status |\n|-------|----------|--------|\n| Design | 2 weeks | ✅ Done |\n| Build | 4 weeks | 🔄 Active |\n| Test | 2 weeks | ⏳ Pending |\n| Launch | 1 week | ⏳ Pending |\n',
        },
        {
          path: 'README.md',
          content:
            'A sample vault for demonstrating obsidian-demo-recorder features.\n\n## Features\n\n- Task management with keyword syntax\n- Wiki-style [[Project Notes|internal links]]\n- Rich markdown with tables, callouts, and code blocks\n\n> [!tip] Pro Tip\n> Use the quick switcher (Cmd+O) to jump between notes.\n',
        },
        {
          path: 'Ideas.md',
          content:
            'Random thoughts and inspiration.\n\n## Feature Ideas\n\n- Cursor trail effects\n- Slide transitions\n- Audio narration support\n\n## Research\n\n- [ ] Compare with Loom\n- [ ] Review OBS Studio integration\n- [ ] Explore WebRTC streaming\n',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
      showFrontmatter: false,
    },
    hideStatusBar: true,
    hideLeftSidebar: false, // Part 5 moves the cursor across the left sidebar
    hideRightSidebar: false,
  },

  titleCard: {
    text: 'obsidian-demo-recorder',
    subtitle: 'Full Feature Showcase',
    duration: 3,
    accentColor: '#cba6f7',
  },

  scenes: [
    // ── Part 1: File Navigation & Typing ──
    {
      id: 'navigation-and-typing',
      name: 'Part 1 — File navigation and typing',
      actions: [
        { type: 'overlay-show', text: 'open-file + type + press', duration: 2500 },
        { type: 'wait', ms: 1000 },
        ...macros(openNote, 'My Tasks'),
        ...macros(typeTask, 'Review pull requests'),
        ...macros(typeTask, 'Update documentation'),
        ...macros(typeTask, 'Write release notes'),
        ...macros(typeTask, 'Deploy to staging'),
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Part 2: Quick Switcher ──
    {
      id: 'quick-switcher',
      name: 'Part 2 — Quick switcher navigation',
      actions: [
        { type: 'overlay-show', text: 'open-switcher — quick file switcher', duration: 2500 },
        { type: 'open-switcher' },
        { type: 'wait', ms: 600 },
        {
          type: 'wait-for',
          selector: '.prompt-input',
          timeout: 3000,
        },
        { type: 'type', text: 'Project', delay: 50 },
        { type: 'wait', ms: 800 },
        { type: 'press', key: 'Enter' },
        {
          type: 'wait-for',
          selector: SELECTORS.ACTIVE_EDITOR,
          timeout: 5000,
        },
        { type: 'wait', ms: 500 },
      ],
    },

    // ── Part 3: View Toggling ──
    {
      id: 'view-toggle',
      name: 'Part 3 — Source ↔ Preview toggle',
      actions: [
        { type: 'overlay-show', text: 'toggle-view — preview mode', duration: 2500 },
        { type: 'toggle-view', mode: 'preview' },
        { type: 'wait', ms: 1500 },
        { type: 'overlay-show', text: 'toggle-view — source mode', duration: 2500 },
        { type: 'toggle-view', mode: 'source' },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Part 4: Panel Navigation ──
    {
      id: 'panels',
      name: 'Part 4 — Sidebar panels',
      actions: [
        { type: 'overlay-show', text: 'open-panel — outline', duration: 2500 },
        { type: 'open-panel', panel: 'outline' },
        { type: 'wait', ms: 1500 },
        { type: 'overlay-show', text: 'open-panel — backlinks', duration: 2500 },
        { type: 'open-panel', panel: 'backlink' },
        { type: 'wait', ms: 1500 },
      ],
    },

    // ── Part 5: Cursor Movement Styles ──
    {
      id: 'cursor-movement',
      name: 'Part 5 — Natural vs linear cursor movement',
      actions: [
        { type: 'overlay-show', text: 'mouse-move — natural (bezier curve)', duration: 2500 },
        { type: 'mouse-move', selector: SELECTORS.LEFT_SIDEBAR, movement: 'natural' },
        { type: 'wait', ms: 600 },
        { type: 'mouse-move', selector: SELECTORS.EDITOR, movement: 'natural' },
        { type: 'wait', ms: 600 },
        {
          type: 'mouse-move',
          selector: SELECTORS.RIGHT_SIDEBAR,
          movement: 'natural',
          duration: 500,
        },
        { type: 'wait', ms: 1000 },

        { type: 'overlay-show', text: 'mouse-move — linear (straight line)', duration: 2500 },
        { type: 'mouse-move', selector: SELECTORS.LEFT_SIDEBAR, movement: 'linear' },
        { type: 'wait', ms: 600 },
        { type: 'mouse-move', selector: SELECTORS.EDITOR, movement: 'linear' },
        { type: 'wait', ms: 600 },
        { type: 'mouse-move', selector: SELECTORS.RIGHT_SIDEBAR, movement: 'linear' },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Part 6: Click Interactions ──
    {
      id: 'click-interactions',
      name: 'Part 6 — Click, hover, and checkbox interactions',
      actions: [
        { type: 'open-file', name: 'Ideas' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 500 },
        { type: 'toggle-view', mode: 'source' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 300 },

        { type: 'overlay-show', text: 'click — toggle task checkboxes', duration: 2500 },
        { type: 'click', selector: '.task-list-item-checkbox' },
        { type: 'wait', ms: 600 },
        { type: 'click', selector: '.task-list-item-checkbox' },
        { type: 'wait', ms: 600 },

        { type: 'overlay-show', text: 'hover — cursor without clicking', duration: 2500 },
        { type: 'hover', selector: SELECTORS.INTERNAL_LINK },
        { type: 'wait', ms: 1500 },

        { type: 'overlay-show', text: 'dblclick — select word', duration: 2500 },
        { type: 'dblclick', selector: '.cm-line' },
        { type: 'wait', ms: 1000 },

        {
          type: 'overlay-show',
          text: 'click — reading-mode link (blue highlight)',
          duration: 2500,
        },
        { type: 'toggle-view', mode: 'preview' },
        { type: 'wait', ms: 900 },
        { type: 'click', selector: '.markdown-reading-view .internal-link' },
        { type: 'wait', ms: 1200 },
        { type: 'toggle-view', mode: 'source' },
        { type: 'wait', ms: 600 },
      ],
    },

    // ── Part 7: Scrolling ──
    {
      id: 'scrolling',
      name: 'Part 7 — Scroll and scroll-to',
      actions: [
        { type: 'open-file', name: 'Project Notes' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 300 },

        { type: 'overlay-show', text: 'scroll — down through content', duration: 2500 },
        { type: 'scroll', selector: SELECTORS.ACTIVE_EDITOR, direction: 'down' },
        { type: 'wait', ms: 500 },
        { type: 'scroll', selector: SELECTORS.ACTIVE_EDITOR, direction: 'down' },
        { type: 'wait', ms: 500 },
        { type: 'scroll', selector: SELECTORS.ACTIVE_EDITOR, direction: 'down' },
        { type: 'wait', ms: 1000 },

        { type: 'overlay-show', text: 'scroll — up (amount: 5)', duration: 2500 },
        { type: 'scroll', selector: SELECTORS.ACTIVE_EDITOR, direction: 'up', amount: 5 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Part 8: JavaScript Evaluate ──
    {
      id: 'evaluate',
      name: 'Part 8 — evaluate for custom DOM interaction',
      actions: [
        { type: 'overlay-show', text: 'evaluate — read page state', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const editor = document.querySelector('.cm-content');
            if (!editor) return 'no editor';
            const text = editor.textContent || '';
            const wordCount = text.split(/\\s+/).filter(Boolean).length;
            return wordCount + ' words in editor';
          })()`,
          description: 'Count words in active editor',
        },
        { type: 'wait', ms: 1500 },

        { type: 'overlay-show', text: 'evaluate — inject visual element', duration: 2500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const badge = document.createElement('div');
            badge.textContent = '✨ Showcased';
            badge.style.cssText = 'position:fixed;top:12px;right:12px;z-index:99999;background:linear-gradient(135deg,#cba6f7,#89b4fa);color:#1e1e2e;padding:6px 14px;border-radius:16px;font-size:13px;font-weight:600;font-family:system-ui;box-shadow:0 2px 8px rgba(0,0,0,0.3);';
            document.body.appendChild(badge);
            setTimeout(() => badge.remove(), 4000);
            return 'Badge injected';
          })()`,
          description: 'Inject status badge',
        },
        { type: 'wait', ms: 2500 },
      ],
    },

    // ── Part 9: Cursor Control ──
    {
      id: 'cursor-control',
      name: 'Part 9 — cursor-hide/show, overlay-hide',
      actions: [
        { type: 'overlay-show', text: 'cursor-hide — distraction-free moment', duration: 2000 },
        { type: 'cursor-hide' },
        { type: 'wait', ms: 2000 },
        { type: 'cursor-show' },
        { type: 'wait', ms: 300 },

        { type: 'overlay-show', text: 'This overlay stays until dismissed', duration: 10000 },
        { type: 'wait', ms: 2000 },
        { type: 'overlay-hide' },
        { type: 'wait', ms: 500 },
        { type: 'overlay-show', text: 'overlay-hide dismissed the previous one', duration: 2000 },
        { type: 'wait', ms: 2500 },
      ],
    },

    // ── Part 10: Transition & Screenshot ──
    {
      id: 'transition-screenshot',
      name: 'Part 10 — transition and screenshot',
      actions: [
        { type: 'overlay-show', text: 'transition — fade', duration: 2000 },
        { type: 'wait', ms: 2500 },
        { type: 'transition', style: 'fade', duration: 1 },

        { type: 'open-file', name: 'README' },
        { type: 'wait', ms: 500 },
        { type: 'overlay-show', text: 'screenshot — capture final state', duration: 2500 },
        { type: 'screenshot', name: 'showcase-final' },
        { type: 'wait', ms: 1500 },
      ],
    },
  ],

  endCard: {
    text: 'obsidian-demo-recorder',
    subtitle: 'Script. Record. Share.',
    duration: 3,
    accentColor: '#cba6f7',
  },
});
