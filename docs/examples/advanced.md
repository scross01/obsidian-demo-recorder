# Example: Advanced Techniques

Covers advanced patterns: evaluate for custom DOM interactions, conditional logic, multi-file workflows, and cursor choreography.

## Cursor choreography

```typescript
{
  id: 'cursor-dance',
  name: 'Cursor choreography',
  actions: [
    // Start hidden
    { type: 'cursor-hide' },

    // Type without visible cursor
    { type: 'type', text: 'Hidden typing...', delay: 30 },

    // Reveal cursor for clicks
    { type: 'cursor-show' },
    { type: 'wait', ms: 200 },

    // Move to sidebar with visible cursor
    { type: 'mouse-move', x: 990, y: 40, steps: 20 },
    { type: 'wait', ms: 300 },

    // Hide again for static scene
    { type: 'cursor-hide' },
    { type: 'wait', ms: 2000 },

    // Final reveal
    { type: 'cursor-show' },
  ],
}
```

## Custom DOM interactions with evaluate

```typescript
{
  id: 'custom-interaction',
  name: 'Custom DOM interaction',
  actions: [
    // Find and click a custom element
    {
      type: 'evaluate',
      fn: `(() => {
        const items = document.querySelectorAll('.my-plugin-item');
        const target = Array.from(items).find(el =>
          el.textContent.includes('Important')
        );
        if (target) {
          target.click();
          return 'clicked Important item';
        }
        return 'not found';
      })()`,
      description: 'Click Important item in custom list',
    },

    // Scroll to a specific element
    {
      type: 'evaluate',
      fn: `(() => {
        const el = document.querySelector('#section-3');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      })()`,
      description: 'Scroll to section 3',
    },

    // Modify DOM for visual effect
    {
      type: 'evaluate',
      fn: `(() => {
        const badge = document.querySelector('.count-badge');
        if (badge) {
          badge.textContent = '42';
          badge.style.background = '#a6e3a1';
        }
      })()`,
      description: 'Update badge count',
    },
  ],
}
```

## Multi-file workflow

```typescript
{
  id: 'multi-file',
  name: 'Navigate between files',
  actions: [
    // Open first file
    { type: 'open-file', name: 'Project Alpha' },
    { type: 'wait', ms: 500 },
    { type: 'focus-editor' },
    { type: 'type', text: '# Project Alpha

TODO Design mockups', delay: 30 },

    // Switch to second file
    { type: 'open-file', name: 'Project Beta' },
    { type: 'wait', ms: 500 },
    { type: 'focus-editor' },
    { type: 'type', text: '# Project Beta

DOING Write tests', delay: 30 },

    // Open command palette and search
    { type: 'overlay-show', text: 'Cmd + P', duration: 1500 },
    { type: 'press', key: 'Meta+p' },
    { type: 'wait', ms: 300 },
    { type: 'type', text: 'dataview', delay: 50 },
    { type: 'wait', ms: 1000 },
    { type: 'press', key: 'Escape' },
  ],
}
```

## Screenshot documentation

```typescript
{
  id: 'screenshot-flow',
  name: 'Capture screenshots at each step',
  actions: [
    { type: 'open-file', name: 'My Note' },
    { type: 'wait', ms: 500 },
    { type: 'screenshot', name: 'file-opened' },

    { type: 'focus-editor' },
    { type: 'type', text: 'TODO Task one
TODO Task two', delay: 30 },
    { type: 'screenshot', name: 'tasks-typed' },

    { type: 'command', id: 'my-plugin:show-panel' },
    { type: 'wait', ms: 800 },
    { type: 'screenshot', name: 'panel-opened' },
  ],
}
```

Record with screenshots enabled:

```bash
obsidian-demo-recorder record screenshots.ts --screenshots
```

Output:

```
output/screenshot-flow/
├── screenshot-flow.mp4
├── 001-file-opened.png
├── 002-tasks-typed.png
└── 003-panel-opened.png
```
