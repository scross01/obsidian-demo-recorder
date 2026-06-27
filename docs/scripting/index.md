# Scripting Overview

Scripts describe what happens during a recording. Each script is a sequence of **scenes**, and each scene is a sequence of **actions**.

## Script structure

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  // ── Metadata ──
  id: 'my-demo',                    // Unique identifier (used in output filenames)
  title: 'My Plugin Demo',          // Human-readable title
  format: 'mp4',                    // Output format: 'mp4' or 'gif'
  width: 1024,                      // Viewport width in pixels
  height: 640,                      // Viewport height in pixels
  fps: 30,                          // Frames per second

  // ── Optional: pre-recording setup ──
  setup: {
    vault: { /* vault overrides */ },
    theme: 'obsidian',
    plugins: ['dataview', 'templater'],
    settings: { /* Obsidian settings */ },
  },

  // ── Title card ──
  titleCard: {
    text: 'My Plugin',
    subtitle: 'Feature showcase',
    duration: 3,                    // seconds
  },

  // ── Scenes ──
  scenes: [
    {
      id: 'open',
      name: 'Open a note',
      actions: [
        { type: 'open-file', name: 'My Note' },
        { type: 'wait', ms: 300 },
        { type: 'focus-editor' },
      ],
    },
    {
      id: 'type',
      name: 'Type some tasks',
      actions: [
        { type: 'type', text: 'Buy groceries', delay: 40 },
        { type: 'press', key: 'Enter' },
        { type: 'type', text: 'Write report', delay: 40 },
      ],
    },
  ],

  // ── End card ──
  endCard: {
    text: 'My Plugin',
    subtitle: 'Install from Community Plugins',
    duration: 2,
  },
});
```

## Key concepts

### defineScript()

Wraps your script object with full TypeScript type checking. Import it from the package:

```typescript
import { defineScript } from 'obsidian-demo-recorder';
```

This gives you IDE autocompletion for every property and validates the structure at compile time.

### Scenes

A **scene** is a named group of actions that produce a coherent visual segment. Think of scenes as chapters in your video.

```typescript
scenes: [
  { id: 'intro',    name: 'Introduction',   actions: [ /* ... */ ] },
  { id: 'feature1', name: 'Feature one',    actions: [ /* ... */ ] },
  { id: 'feature2', name: 'Feature two',    actions: [ /* ... */ ] },
]
```

Scenes are separated by a brief pause (default 1 second). Each scene's name is logged during recording so you can track progress.

### Actions

An **action** is a single step within a scene — type text, click a button, wait, execute a command. See [Actions](/scripting/actions) for the complete list.

### Setup

The optional `setup` block configures the Obsidian environment **before** recording starts. This is where you enable plugins, set themes, and configure settings. See [Vault Configuration](/vault/).

### Title & end cards

Title and end cards are full-screen overlays shown at the start and end of the recording. They use a dark background with styled text.

```typescript
titleCard: {
  text: 'My Plugin',
  subtitle: 'Subtitle text',
  duration: 3,   // how long to show (seconds)
},
```

## Execution order

1. **Vault setup** — create vault from config (or copy existing vault)
2. **Obsidian launch** — boot isolated instance with CDP enabled
3. **Trust dialog** — auto-accept "Trust author and enable plugins"
4. **Setup** — apply theme, enable plugins, configure settings
5. **CDP connect** — establish Playwright connection
6. **Recording start** — CDP screencast → ffmpeg pipeline
7. **Title card** — show for `duration` seconds
8. **Scenes** — execute actions in order
9. **End card** — show for `duration` seconds
10. **Recording stop** — close ffmpeg, save MP4
11. **Obsidian shutdown** — terminate the isolated instance

## Macros

Macros are reusable named action sequences. Define them once and reference them by name in any scene.

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'my-demo',
  title: 'My Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,

  // Define reusable macros
  macros: {
    // A macro that opens a file and focuses the editor
    openAndFocus: [
      { type: 'open-file', name: 'My Note' },
      { type: 'wait', ms: 300 },
      { type: 'focus-editor' },
    ],

    // A macro that types a task line
    typeTask: (text: string) => [
      { type: 'type', text: `TODO ${text}`, delay: 40 },
      { type: 'press', key: 'Enter' },
    ],
  },

  scenes: [
    {
      id: 'demo',
      name: 'Demo scene',
      actions: [
        // Use macro by name (expands inline)
        ...macros('openAndFocus'),

        // Use parameterized macro
        ...macros('typeTask', 'Buy groceries'),
        ...macros('typeTask', 'Write report'),
      ],
    },
  ],
});
```

::: tip Why macros?
Macros eliminate repetition. If you have 10 scenes that all start with "open file → focus editor", define it once as a macro and reference it everywhere. This also makes scripts easier to maintain — change the macro definition once, and all usages update.
:::
