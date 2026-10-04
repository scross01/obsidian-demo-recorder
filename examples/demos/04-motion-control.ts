import { defineScript } from 'obsidian-demo-recorder';

/**
 * Demo 4: Motion Control
 *
 * Actions demonstrated:
 *   - mouse-move to coordinates (default natural movement)
 *   - mouse-move with movement: 'linear' (straight line, constant speed)
 *   - mouse-move with movement: 'natural' (bezier curve, ease-in-out)
 *   - mouse-move with steps parameter (smoothness control)
 *   - mouse-move with duration parameter (speed control)
 *   - mouse-move to selector (element-based targeting)
 *   - mouse-move with offset (position within element)
 *   - move-cursor-to with selector and movement styles
 *   - move-cursor-to with coordinates and duration
 *
 * Verification:
 *   - Natural movement shows curved path with acceleration/deceleration
 *   - Linear movement shows straight line at constant speed
 *   - Higher steps = smoother movement
 *   - Longer duration = slower, more deliberate movement
 *   - Selector targeting resolves to element center
 *   - Offset positioning lands at specified position within element
 */

export default defineScript({
  id: 'demo-motion-control',
  title: 'Motion Control',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  setup: {
    vault: {
      files: [
        {
          path: 'Demo.md',
          content:
            'This file demonstrates cursor motion control.\n\n## Natural vs Linear\n\nObserve the difference between curved and straight cursor paths.\n',
        },
      ],
    },
    settings: {
      spellcheck: false,
      readableLineLength: false,
    },
    hideLeftSidebar: false,
    hideRightSidebar: true,
    hideStatusBar: true,
  },

  titleCard: {
    text: 'Motion Control',
    subtitle: 'mouse-move · move-cursor-to · linear vs natural',
    duration: 3,
  },

  scenes: [
    // ── Steps control ──
    {
      id: 'steps-control',
      name: 'Steps parameter — smoothness control',
      actions: [
        { type: 'open-file', name: 'Demo' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'wait', ms: 300 },

        // Few steps = jerky
        { type: 'overlay-show', text: 'mouse-move — steps 5 (jerky)', duration: 2500 },
        { type: 'mouse-move', x: 800, y: 300, steps: 5, movement: 'linear' },
        { type: 'wait', ms: 800 },
        { type: 'mouse-move', x: 200, y: 200, steps: 5, movement: 'linear' },
        { type: 'wait', ms: 800 },

        // Many steps = smooth
        { type: 'overlay-show', text: 'mouse-move — steps 30 (smooth)', duration: 2500 },
        { type: 'mouse-move', x: 800, y: 400, steps: 30, movement: 'linear' },
        { type: 'wait', ms: 800 },
        { type: 'mouse-move', x: 200, y: 300, steps: 30, movement: 'linear' },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Linear vs Natural comparison ──
    {
      id: 'linear-vs-natural',
      name: 'Movement style — linear (straight) vs natural (curved)',
      actions: [
        // Linear: straight line, constant speed
        { type: 'overlay-show', text: 'mouse-move — movement: linear', duration: 2500 },
        { type: 'mouse-move', x: 800, y: 200, movement: 'linear' },
        { type: 'wait', ms: 600 },
        { type: 'mouse-move', x: 200, y: 400, movement: 'linear' },
        { type: 'wait', ms: 600 },
        { type: 'mouse-move', x: 700, y: 350, movement: 'linear' },
        { type: 'wait', ms: 1000 },

        // Natural: bezier curve, ease-in-out
        { type: 'overlay-show', text: 'mouse-move — movement: natural', duration: 2500 },
        { type: 'mouse-move', x: 300, y: 200, movement: 'natural' },
        { type: 'wait', ms: 600 },
        { type: 'mouse-move', x: 800, y: 400, movement: 'natural' },
        { type: 'wait', ms: 600 },
        { type: 'mouse-move', x: 200, y: 300, movement: 'natural' },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Duration control ──
    {
      id: 'duration-control',
      name: 'Duration parameter — speed of natural movement',
      actions: [
        // Slow sweep
        { type: 'overlay-show', text: 'mouse-move — duration 800ms (slow)', duration: 2500 },
        { type: 'mouse-move', x: 800, y: 300, movement: 'natural', duration: 800 },
        { type: 'wait', ms: 500 },
        { type: 'mouse-move', x: 200, y: 200, movement: 'natural', duration: 800 },
        { type: 'wait', ms: 800 },

        // Fast snap
        { type: 'overlay-show', text: 'mouse-move — duration 100ms (fast snap)', duration: 2500 },
        { type: 'mouse-move', x: 700, y: 400, movement: 'natural', duration: 100 },
        { type: 'wait', ms: 300 },
        { type: 'mouse-move', x: 300, y: 250, movement: 'natural', duration: 100 },
        { type: 'wait', ms: 800 },
      ],
    },

    // ── Selector-based targeting ──
    {
      id: 'selector-targeting',
      name: 'mouse-move with selector — element-based targeting',
      actions: [
        {
          type: 'overlay-show',
          text: 'mouse-move — selector: .cm-line (first line)',
          duration: 2500,
        },
        { type: 'mouse-move', selector: '.cm-line' },
        { type: 'wait', ms: 1000 },

        { type: 'overlay-show', text: 'mouse-move — selector: .cm-content', duration: 2500 },
        { type: 'mouse-move', selector: '.cm-content' },
        { type: 'wait', ms: 1000 },

        {
          type: 'overlay-show',
          text: 'mouse-move — selector: .cm-editor (right edge)',
          duration: 2500,
        },
        { type: 'mouse-move', selector: '.cm-editor', offset: { x: 400, y: 0 } },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── Selector with offset ──
    {
      id: 'selector-offset',
      name: 'mouse-move with selector + offset',
      actions: [
        { type: 'overlay-show', text: 'mouse-move — selector + offset', duration: 2500 },
        { type: 'mouse-move', selector: '.cm-editor', offset: { x: 50, y: 30 } },
        { type: 'wait', ms: 800 },
        { type: 'mouse-move', selector: '.cm-editor', offset: { x: 400, y: 200 } },
        { type: 'wait', ms: 800 },
        {
          type: 'mouse-move',
          selector: '.cm-editor',
          offset: { x: 200, y: 100 },
          movement: 'natural',
        },
        { type: 'wait', ms: 1000 },
      ],
    },

    // ── move-cursor-to action ──
    {
      id: 'move-cursor-to',
      name: 'move-cursor-to — selector and coordinate targeting',
      actions: [
        {
          type: 'overlay-show',
          text: 'move-cursor-to — selector: .cm-line (first heading)',
          duration: 2500,
        },
        { type: 'move-cursor-to', selector: '.cm-line:first-child' },
        { type: 'wait', ms: 800 },

        { type: 'overlay-show', text: 'move-cursor-to — x: 512, y: 320', duration: 2500 },
        { type: 'move-cursor-to', x: 512, y: 320 },
        { type: 'wait', ms: 800 },

        {
          type: 'overlay-show',
          text: 'move-cursor-to — natural with 600ms duration',
          duration: 2500,
        },
        { type: 'move-cursor-to', x: 200, y: 200, movement: 'natural', duration: 600 },
        { type: 'wait', ms: 500 },
        { type: 'move-cursor-to', x: 800, y: 400, movement: 'natural', duration: 600 },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],

  endCard: {
    text: 'Motion Control',
    subtitle: 'mouse-move · move-cursor-to · linear vs natural',
    duration: 2,
  },
});
