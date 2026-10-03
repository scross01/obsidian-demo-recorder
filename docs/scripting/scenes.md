# Scenes

Scenes are named groups of actions. Each scene produces a coherent visual segment in the final video.

## Scene structure

```typescript
{
  id: 'feature-demo',           // Unique identifier (used in logs and screenshots)
  name: 'Show feature X',       // Human-readable name (logged during recording)
  duration: 2,                  // Optional: extra wait time after actions (seconds)
  narration: 'Now we type...', // Optional: narration text (for future TTS support)
  backgroundColor: '#1e1e2e',  // Optional: background color for transitions
  actions: [
    // ... actions here
  ],
}
```

## Scene timing

Each scene runs its actions sequentially, then waits for `duration` seconds (if specified), then pauses for the inter-scene delay (default 1 second). From the CLI, `--action-delay <ms>` (default 300) and `--scene-delay <ms>` (default 1000) control global pacing after each action and scene.

```
Scene start
  → Action 1 (e.g., type text)
  → Action 2 (e.g., press Enter)
  → Action 3 (e.g., wait 500ms)
  → duration pause (if set)
  → Inter-scene pause (1 second)
Scene end
```

## Example: multi-scene script

```typescript
scenes: [
  // Scene 1: Set the stage
  {
    id: 'open-file',
    name: 'Open a note',
    actions: [
      { type: 'open-file', name: 'Projects' },
      { type: 'wait', ms: 500 },
      { type: 'focus-editor' },
    ],
  },

  // Scene 2: Type content
  {
    id: 'type-tasks',
    name: 'Type some tasks',
    duration: 1,  // extra second to read the output
    actions: [
      { type: 'type', text: 'Write the quarterly report\n', delay: 40 },
      { type: 'type', text: 'Review pull requests\n', delay: 40 },
      { type: 'type', text: 'Ship v2.0', delay: 40 },
    ],
  },

  // Scene 3: Interact with sidebar
  {
    id: 'sidebar-interaction',
    name: 'Open task list sidebar',
    actions: [
      { type: 'mouse-move', x: 990, y: 40, steps: 20 },
      { type: 'wait', ms: 300 },
      { type: 'command', id: 'my-plugin:toggle-panel' },
      { type: 'wait', ms: 800 },
      { type: 'focus-editor' },
    ],
  },
],
```

## Scene logging

During recording, each scene is logged:

```
▶ Scene 1/3: Open a note
▶ Scene 2/3: Type some tasks
▶ Scene 3/3: Open task list sidebar
```

This helps you track progress and identify which scene is running.

## Scene screenshots

When `--screenshots` is enabled, a screenshot is captured at the end of each scene:

```
• 001-open-file.png
• 002-type-tasks.png
• 003-sidebar-interaction.png
```

Useful for documentation or visual regression testing.
