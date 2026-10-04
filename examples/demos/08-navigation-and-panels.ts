import { defineScript, macros } from 'obsidian-demo-recorder';

/**
 * Demo 8: Navigation & Panels
 *
 * Actions demonstrated:
 *   - open-file (open by basename)
 *   - open-switcher (quick file switcher)
 *   - open-command-palette
 *   - command (execute Obsidian command by ID)
 *   - toggle-view (source ↔ preview)
 *   - focus-sidebar (toggle left/right sidebar)
 *   - open-panel (backlinks, outline, graph)
 *   - scroll (up/down with amount)
 *   - drag (coordinate-to-coordinate with steps)
 *   - fill (set input value directly)
 *   - open-and-focus (compound helper)
 *   - macros (reusable action sequences)
 *   - SELECTORS (named CSS selector constants)
 *
 * Verification:
 *   - Files open correctly by basename
 *   - Switcher and command palette open and close
 *   - View mode toggles between source and preview
 *   - Sidebars toggle and panels open
 *   - Scrolling moves content up/down
 *   - Drag interactions complete
 *   - Macros expand to correct action sequences
 *   - SELECTORS resolve to valid DOM elements
 */

const openNote = (name: string) => [
  { type: 'open-file' as const, name },
  { type: 'wait' as const, ms: 500 },
  { type: 'focus-editor' as const },
];

const typeLine = (text: string) => [
  { type: 'type' as const, text, delay: 35 },
  { type: 'press' as const, key: 'Enter' as const },
];

export default defineScript({
  id: 'demo-navigation-panels',
  title: 'Navigation & Panels',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  macros: { openNote, typeLine },

  setup: {
    vault: {
      files: [
        {
          path: 'Projects.md',
          content:
            '## Active\n\n- Alpha: redesign homepage\n  - Status: In progress\n  - Due: March 15\n  - Team: Design + Frontend\n- Beta: API migration\n  - Status: Planning\n  - Due: April 1\n  - Team: Backend\n- Gamma: mobile app\n  - Status: Research\n  - Due: Q2\n  - Team: Full Stack\n\n## Completed\n\n- Delta: auth overhaul\n  - Completed: January 10\n- Epsilon: CI/CD pipeline\n  - Completed: February 5\n- Zeta: monitoring dashboard\n  - Completed: February 20\n\n## Backlog\n\n- Update documentation\n- Performance audit\n- Security review\n- Accessibility audit\n- Load testing\n',
        },
        {
          path: 'Ideas.md',
          content:
            'Brainstorming notes and future plans.\n\n## Features\n\n- Dark mode improvements\n- Keyboard shortcut overlay\n- Plugin marketplace\n\n## Research\n\n- Performance benchmarks\n- User feedback analysis\n',
        },
        {
          path: 'Daily.md',
          content:
            'A journal for daily entries.\n\n## Today\n\n- Morning standup\n- Code review session\n- Afternoon planning\n',
        },
        {
          path: 'Links Demo.md',
          content:
            'This note demonstrates [[Projects|wiki links]] and navigation.\n\n## References\n\n- See [[Ideas]] for brainstorming\n- Check [[Daily]] for journal entries\n',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
    },
    hideLeftSidebar: true,
    hideRightSidebar: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'Navigation & Panels',
    subtitle: 'open-file · switcher · panels · scroll · drag · macros',
    duration: 3,
  },

  scenes: [
    // ── open-file ──
    {
      id: 'open-file',
      name: 'open-file — open notes by basename',
      actions: [
        { type: 'overlay-show', text: 'open-file — open by name', duration: 2500 },
        { type: 'open-file', name: 'Projects' },
        { type: 'wait', ms: 1000 },
        { type: 'open-file', name: 'Ideas' },
        { type: 'wait', ms: 1000 },
        { type: 'open-file', name: 'Daily' },
        { type: 'wait', ms: 1500 },
      ],
    },

    // ── open-switcher ──
    {
      id: 'open-switcher',
      name: 'open-switcher — quick file switcher',
      actions: [
        { type: 'overlay-show', text: 'open-switcher — quick file switcher', duration: 2500 },
        { type: 'open-switcher' },
        { type: 'wait', ms: 800 },
        { type: 'type', text: 'Links', delay: 60 },
        { type: 'wait', ms: 1000 },
        { type: 'press', key: 'Enter' },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── toggle-view ──
    {
      id: 'toggle-view',
      name: 'toggle-view — source ↔ preview',
      actions: [
        { type: 'overlay-show', text: 'toggle-view — switch to preview', duration: 2500 },
        { type: 'toggle-view', mode: 'preview' },
        { type: 'wait', ms: 1500 },

        { type: 'overlay-show', text: 'toggle-view — switch to source', duration: 2500 },
        { type: 'toggle-view', mode: 'source' },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── focus-sidebar ──
    {
      id: 'focus-sidebar',
      name: 'focus-sidebar — toggle sidebar panels',
      actions: [
        { type: 'overlay-show', text: 'focus-sidebar — toggle left sidebar', duration: 2500 },
        { type: 'focus-sidebar' },
        { type: 'wait', ms: 1500 },

        { type: 'overlay-show', text: 'focus-sidebar — toggle right sidebar', duration: 2500 },
        { type: 'focus-sidebar', side: 'right' },
        { type: 'wait', ms: 1500 },
      ],
    },

    // ── open-panel ──
    {
      id: 'open-panels',
      name: 'open-panel — backlinks, outline, graph',
      actions: [
        { type: 'overlay-show', text: 'open-panel — backlinks', duration: 2500 },
        { type: 'open-panel', panel: 'backlink' },
        { type: 'wait', ms: 1500 },

        { type: 'overlay-show', text: 'open-panel — outline', duration: 2500 },
        { type: 'open-panel', panel: 'outline' },
        { type: 'wait', ms: 1500 },

        { type: 'overlay-show', text: 'open-panel — graph', duration: 2500 },
        { type: 'open-panel', panel: 'localgraph' },
        { type: 'wait', ms: 2000 },
      ],
    },

    // ── scroll ──
    {
      id: 'scroll',
      name: 'scroll — up and down with amount',
      actions: [
        { type: 'open-file', name: 'Projects' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 300 },

        { type: 'overlay-show', text: 'scroll — down (default amount)', duration: 2500 },
        { type: 'scroll', selector: '.cm-editor', direction: 'down' },
        { type: 'wait', ms: 800 },
        { type: 'scroll', selector: '.cm-editor', direction: 'down' },
        { type: 'wait', ms: 800 },

        { type: 'overlay-show', text: 'scroll — up (amount: 3)', duration: 2500 },
        { type: 'scroll', selector: '.cm-editor', direction: 'up', amount: 3 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── macros ──
    {
      id: 'macros',
      name: 'macros — reusable action sequences',
      actions: [
        { type: 'overlay-show', text: 'macros — openNote + typeLine helpers', duration: 2500 },
        ...macros(openNote, 'Daily'),
        ...macros(typeLine, 'Morning standup'),
        ...macros(typeLine, 'Code review session'),
        ...macros(typeLine, 'Afternoon planning'),
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── open-and-focus ──
    {
      id: 'open-and-focus',
      name: 'open-and-focus — compound helper action',
      actions: [
        { type: 'overlay-show', text: 'open-and-focus — open + wait + focus', duration: 2500 },
        { type: 'open-and-focus', name: 'Projects' },
        { type: 'type', text: ' // updated', delay: 40 },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── command ──
    {
      id: 'command',
      name: 'command — execute Obsidian command by ID',
      actions: [
        { type: 'overlay-show', text: 'command — execute Obsidian command by ID', duration: 2500 },
        { type: 'command', id: 'app:toggle-preview' },
        { type: 'wait', ms: 1500 },
        { type: 'command', id: 'editor:toggle-source' },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── drag ──
    {
      id: 'drag',
      name: 'drag — drag from coordinates to coordinates',
      actions: [
        { type: 'overlay-show', text: 'drag — coordinates with custom steps', duration: 2500 },
        { type: 'drag', from: { x: 300, y: 300 }, to: { x: 700, y: 300 }, steps: 20 },
        { type: 'wait', ms: 1000 },
        { type: 'overlay-show', text: 'drag — return path', duration: 2500 },
        { type: 'drag', from: { x: 700, y: 300 }, to: { x: 300, y: 400 }, steps: 30 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── fill (distinct from type) ──
    {
      id: 'fill-command',
      name: 'fill — set input value directly (no keystrokes)',
      actions: [
        {
          type: 'overlay-show',
          text: 'fill — instant value set, no keystroke simulation',
          duration: 2500,
        },
        { type: 'open-command-palette' },
        { type: 'wait', ms: 500 },
        {
          type: 'fill',
          selector: '.prompt-input',
          text: 'backlinks: Toggle backlinks',
        },
        { type: 'wait', ms: 1500 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },
      ],
    },
  ],

  endCard: {
    text: 'Navigation & Panels',
    subtitle: 'open-file · switcher · panels · scroll · drag · macros',
    duration: 2,
  },
});
