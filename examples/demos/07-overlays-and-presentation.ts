import { defineScript } from 'obsidian-demo-recorder';

/**
 * Demo 7: Overlays & Presentation
 *
 * Actions demonstrated:
 *   - overlay-show with text (auto-styled key names)
 *   - overlay-show with custom duration
 *   - overlay-hide (manual dismiss)
 *   - overlay-show is non-blocking (actions run while overlay is visible)
 *   - titleCard (full-screen intro with text, subtitle, duration, colors)
 *   - endCard (full-screen outro)
 *   - cursor-hide (hide cursor for distraction-free scenes)
 *   - cursor-show (restore cursor)
 *   - transition (fade, cut, dissolve)
 *   - screenshot (capture named state)
 *
 * Verification:
 *   - Overlays appear at bottom-center with styled key badges
 *   - Overlays auto-hide after duration
 *   - overlay-hide dismisses immediately
 *   - Title/end cards show full-screen with custom styling
 *   - Cursor hides/shows correctly
 *   - Transitions pause for specified duration
 *   - Screenshots are captured (--screenshots flag)
 */

export default defineScript({
  id: 'demo-overlays-presentation',
  title: 'Overlays & Presentation',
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
    text: 'Overlays & Presentation',
    subtitle: 'overlay · titleCard · endCard · cursor · transition',
    duration: 3,
    accentColor: '#89b4fa',
  },

  scenes: [
    // ── Overlay with styled key names ──
    {
      id: 'overlay-keys',
      name: 'Overlay — auto-styled keyboard badges',
      actions: [
        { type: 'overlay-show', text: 'Ctrl + Shift + P', duration: 2500 },
        { type: 'wait', ms: 3000 },
        { type: 'overlay-show', text: 'Meta + O', duration: 2500 },
        { type: 'wait', ms: 3000 },
        { type: 'overlay-show', text: 'Alt + Enter', duration: 2500 },
        { type: 'wait', ms: 3000 },
      ],
    },

    // ── Overlay is non-blocking: actions run while overlay is visible ──
    {
      id: 'overlay-non-blocking',
      name: 'Overlay — non-blocking (actions run while overlay shows)',
      actions: [
        { type: 'overlay-show', text: 'Type while overlay is visible', duration: 4000 },
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'type', text: 'This text appears while the overlay is still showing!', delay: 40 },
        { type: 'overlay-show', text: 'Cursor moves under the overlay', duration: 3000 },
        { type: 'move-cursor-to', x: 200, y: 200 },
        { type: 'wait', ms: 500 },
        { type: 'move-cursor-to', x: 600, y: 400 },
        { type: 'wait', ms: 500 },
        { type: 'overlay-show', text: 'Click happens immediately', duration: 3000 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'Next line typed right away.', delay: 40 },
        { type: 'wait', ms: 1500 },
      ],
    },

    // ── Overlay with plain text ──
    {
      id: 'overlay-plain',
      name: 'Overlay — plain text labels',
      actions: [
        { type: 'overlay-show', text: 'Step 1: Open a note', duration: 2000 },
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 500 },
        { type: 'overlay-show', text: 'Step 2: Start typing', duration: 2000 },
        { type: 'type', text: 'Overlay demo content', delay: 40 },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Styled overlay caption (plan 101) ──
    {
      id: 'overlay-styled',
      name: 'Overlay — styled caption for emphasis',
      actions: [
        {
          type: 'overlay-show',
          text: 'Just type TODO',
          duration: 2500,
          style: { fontSize: 28, color: '#ffffff', background: '#7c3aed' },
        },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Manual overlay-hide ──
    {
      id: 'overlay-manual-hide',
      name: 'Overlay — manual dismiss with overlay-hide',
      actions: [
        { type: 'overlay-show', text: 'This stays until overlay-hide', duration: 10000 },
        { type: 'wait', ms: 2000 },
        { type: 'overlay-hide' },
        { type: 'wait', ms: 1000 },
        { type: 'overlay-show', text: 'overlay-hide dismissed the previous one', duration: 2000 },
        { type: 'wait', ms: 2500 },
      ],
    },

    // ── Cursor visibility ──
    {
      id: 'cursor-visibility',
      name: 'Cursor — hide and show',
      actions: [
        { type: 'overlay-show', text: 'cursor visible (default)', duration: 2000 },
        { type: 'move-cursor-to', x: 512, y: 320 },
        { type: 'wait', ms: 1500 },

        { type: 'overlay-show', text: 'cursor-hide', duration: 2000 },
        { type: 'cursor-hide' },
        { type: 'wait', ms: 2000 },

        { type: 'overlay-show', text: 'cursor-show — cursor restored', duration: 2000 },
        { type: 'cursor-show' },
        { type: 'move-cursor-to', x: 300, y: 200 },
        { type: 'wait', ms: 1500 },
      ],
    },

    // ── Transitions (visual fades via evaluate) ──
    {
      id: 'transitions',
      name: 'Transitions — visual fade effects',
      actions: [
        { type: 'overlay-show', text: 'transition — fade to black', duration: 2000 },
        { type: 'wait', ms: 2000 },
        {
          type: 'evaluate',
          fn: `(() => {
            const fade = document.createElement('div');
            fade.id = 'odr-fade';
            fade.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:999998;background:#000;opacity:0;transition:opacity 1s ease-in-out;';
            document.body.appendChild(fade);
            requestAnimationFrame(() => { fade.style.opacity = '1'; });
            return 'Fade overlay applied';
          })()`,
          description: 'Fade to black overlay',
        },
        { type: 'wait', ms: 1500 },
        {
          type: 'evaluate',
          fn: `(() => {
            const fade = document.getElementById('odr-fade');
            if (fade) {
              fade.style.transition = 'opacity 0.8s ease-in-out';
              fade.style.opacity = '0';
              setTimeout(() => fade.remove(), 1000);
            }
            return 'Fade out applied';
          })()`,
          description: 'Fade back in from black',
        },
        { type: 'wait', ms: 1500 },
        { type: 'overlay-show', text: 'transition — crossfade highlight', duration: 2000 },
        { type: 'wait', ms: 2000 },
        {
          type: 'evaluate',
          fn: `(() => {
            const highlight = document.createElement('div');
            highlight.id = 'odr-crossfade';
            highlight.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:999998;background:linear-gradient(135deg,#89b4fa,#cba6f7);opacity:0;transition:opacity 1.2s ease-in-out;';
            document.body.appendChild(highlight);
            requestAnimationFrame(() => { highlight.style.opacity = '0.8'; });
            setTimeout(() => {
              highlight.style.opacity = '0';
              setTimeout(() => highlight.remove(), 1500);
            }, 2000);
            return 'Crossfade overlay applied';
          })()`,
          description: 'Crossfade highlight effect',
        },
        { type: 'wait', ms: 3500 },
      ],
    },

    // ── Screenshots ──
    {
      id: 'screenshots',
      name: 'Screenshots — capture named states',
      actions: [
        { type: 'overlay-show', text: 'screenshot — capture current state', duration: 2500 },
        { type: 'type', text: '\n\nCaptured at this exact moment.', delay: 40 },
        { type: 'wait', ms: 500 },
        { type: 'screenshot', name: 'typing-state' },
        { type: 'wait', ms: 1000 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'After screenshot was taken.', delay: 40 },
        { type: 'screenshot', name: 'after-more-typing' },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],

  endCard: {
    text: 'Overlays & Presentation',
    subtitle: 'overlay · titleCard · endCard · cursor · transition',
    duration: 2,
    accentColor: '#89b4fa',
  },
});
