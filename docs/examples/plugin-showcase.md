# Example: Plugin Showcase

A complete script demonstrating a plugin's features with cursor movement, context menus, and sidebar interaction.

This example shows a fictional **"TaskFlow"** plugin — replace with your own plugin's selectors and commands.

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'plugin-showcase',
  title: 'TaskFlow — Task Management for Obsidian',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  setup: {
    plugins: ['taskflow-plugin'],
    settings: {
      themeMode: 'dark',
      hideLeftSidebar: true,
    },
    vault: {
      files: [
        { path: 'Projects.md', content: '' },
        { path: 'My Tasks.md', content: '' },
      ],
    },
  },

  titleCard: {
    text: 'TaskFlow',
    subtitle: 'Keyword-based task management for Obsidian',
    duration: 3,
  },

  scenes: [
    // Scene 1: Establish the editor
    {
      id: 'establish',
      name: 'Show vault with editor',
      actions: [
        { type: 'open-file', name: 'My Tasks' },
        { type: 'wait', ms: 300 },
        { type: 'focus-editor' },
        { type: 'type', text: 'Capture tasks as you type. View all in the sidebar.', delay: 30 },
        { type: 'press', key: 'Enter' },
        { type: 'press', key: 'Enter' },
        // Move to sidebar and open task list
        { type: 'mouse-move', x: 990, y: 40, steps: 20 },
        { type: 'wait', ms: 300 },
        { type: 'command', id: 'taskflow-plugin:show-task-list' },
        { type: 'wait', ms: 800 },
        // Return focus to editor
        { type: 'focus-editor' },
        { type: 'wait', ms: 300 },
      ],
    },

    // Scene 2: Type tasks
    {
      id: 'type-tasks',
      name: 'Type tasks with keywords',
      duration: 1,
      actions: [
        { type: 'type', text: 'Type a keyword at the start of any line — it becomes a task.', delay: 30 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'No checkboxes, no special syntax.', delay: 30 },
        { type: 'press', key: 'Enter' },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'TASK Buy the groceries today', delay: 30 },
        { type: 'wait', ms: 120 },
        { type: 'press', key: 'Enter' },
        { type: 'press', key: 'Enter' },
      ],
    },

    // Scene 3: Context menu interaction
    {
      id: 'context-menu',
      name: 'Set priority via context menu',
      duration: 3,
      actions: [
        { type: 'type', text: 'Use the item menu to set priority and dates.', delay: 30 },
        { type: 'wait', ms: 400 },
        // Open the plugin's in-app menu with a dispatched contextmenu event.
        // Do NOT use the `right-click` action here: on macOS the OS context menu
        // is drawn outside the page and is never captured, so the recording
        // would show a ripple and then nothing. A plugin menu that renders in
        // the DOM (like this one) is fine to show — just open it in a way the
        // screencast can see.
        {
          type: 'evaluate',
          fn: `(() => {
            const item = document.querySelector('.taskflow-task-item[data-raw-text*="groceries"]');
            if (!item) return 'task not found';
            const rect = item.getBoundingClientRect();
            item.dispatchEvent(new MouseEvent('contextmenu', {
              bubbles: true, cancelable: true, view: window,
              clientX: rect.left + 120, clientY: rect.top + 10,
            }));
            return 'contextmenu dispatched';
          })()`,
        },
        { type: 'wait-for', selector: '.taskflow-context-menu', timeout: 5000 },
        // Hover over Priority A
        {
          type: 'evaluate',
          fn: `(() => {
            const btn = document.querySelector('.taskflow-context-menu [aria-label="Priority A (high)"]');
            if (!btn) return 'not found';
            const rect = btn.getBoundingClientRect();
            const cursor = document.getElementById('odr-cursor');
            if (cursor) {
              cursor.style.transition = 'left 0.2s ease-out, top 0.2s ease-out';
              cursor.style.left = (rect.left + rect.width / 2) + 'px';
              cursor.style.top = (rect.top + rect.height / 2) + 'px';
            }
          })()`,
        },
        { type: 'wait', ms: 600 },
        // Click Priority A
        {
          type: 'evaluate',
          fn: `(() => {
            const btn = document.querySelector('.taskflow-context-menu [aria-label="Priority A (high)"]');
            if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
          })()`,
        },
        { type: 'wait', ms: 600 },
        { type: 'press', key: 'Escape' },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],

  endCard: {
    text: 'TaskFlow',
    subtitle: 'Available in Community Plugins',
    duration: 3,
  },
});
```

**Key features demonstrated:**
- Vault setup with pre-created files
- Plugin enablement via `setup`
- Cursor movement between editor and sidebar
- Right-click with offset to avoid keyword interception
- JavaScript `evaluate` for custom DOM interactions
- Multiple scenes with timing control

::: tip Adapting this example
Replace `taskflow-plugin` with your plugin's ID. Update the selectors (`.taskflow-task-item`, `.taskflow-context-menu`) to match your plugin's DOM structure. Use your browser's DevTools to inspect the actual class names.
:::
