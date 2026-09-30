import { defineScript } from 'obsidian-demo-recorder';

/**
 * Demo 3: Mouse Actions
 *
 * Actions demonstrated:
 *   - click (selector-based with automatic cursor glide)
 *   - right-click (green highlight)
 *   - hover (cursor moves without clicking)
 *   - mouse-click (absolute coordinates, left vs right button)
 *   - Click highlight animations (blue = left, green = right)
 *
 * Verification:
 *   - Cursor glides to element then clicks with blue ripple
 *   - Right-click shows green ripple highlight
 *   - hover moves cursor without triggering a click
 *   - mouse-click at coordinates works with both buttons
 *   - Click highlights animate correctly (ripple + dot)
 */

export default defineScript({
  id: 'demo-mouse-actions',
  title: 'Mouse Actions',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  setup: {
    vault: {
      files: [
        {
          path: 'Tasks.md',
          content: '# Tasks\n\n- [ ] Review pull request\n- [ ] Update documentation\n- [ ] Deploy to staging\n- [ ] Send release notes\n',
        },
        {
          path: 'Notes.md',
          content: '# Notes\n\nSome general notes and observations.\n\n## Ideas\n\n- Improve onboarding flow\n- Add dark mode toggle\n- Keyboard shortcut cheatsheet\n',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
    },
    hideRightSidebar: true,
    hideRibbon: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'Mouse Actions',
    subtitle: 'click · right-click · hover · mouse-click',
    duration: 3,
  },

  scenes: [
    // ── Click on a task checkbox ──
    {
      id: 'click-checkbox',
      name: 'Click — task checkbox (blue highlight)',
      actions: [
        { type: 'open-file', name: 'Tasks' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'overlay-show', text: 'click — task checkbox (blue highlight)', duration: 2500 },
        { type: 'click', selector: '.task-list-item-checkbox' },
        { type: 'wait', ms: 800 },
        { type: 'click', selector: '.task-list-item-checkbox' },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Right-click on editor ──
    {
      id: 'right-click',
      name: 'Right-click — context menu (green highlight)',
      actions: [
        { type: 'overlay-show', text: 'right-click — green highlight', duration: 2500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 200 },
        { type: 'right-click', selector: '.cm-editor' },
        { type: 'wait', ms: 1500 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },
      ],
    },

    // ── Hover over editor elements ──
    {
      id: 'hover',
      name: 'Hover — cursor moves without clicking',
      actions: [
        { type: 'overlay-show', text: 'hover — no click', duration: 2500 },
        { type: 'hover', selector: '.task-list-item-checkbox' },
        { type: 'wait', ms: 1000 },
        { type: 'hover', selector: '.cm-content' },
        { type: 'wait', ms: 1000 },
        { type: 'hover', selector: '.cm-editor' },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── mouse-click at coordinates ──
    {
      id: 'mouse-click-coords',
      name: 'mouse-click — absolute coordinates, left and right',
      actions: [
        { type: 'overlay-show', text: 'mouse-click — left button at (512, 200)', duration: 2500 },
        { type: 'mouse-click', x: 512, y: 200, button: 'left' },
        { type: 'wait', ms: 1000 },

        { type: 'overlay-show', text: 'mouse-click — right button at (512, 320)', duration: 2500 },
        { type: 'mouse-click', x: 512, y: 320, button: 'right' },
        { type: 'wait', ms: 1500 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 500 },
      ],
    },
  ],

  endCard: {
    text: 'Mouse Actions',
    subtitle: 'click · right-click · hover · mouse-click',
    duration: 2,
  },
});
