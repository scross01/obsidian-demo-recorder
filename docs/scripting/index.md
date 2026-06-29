# Scripting Overview

Scripts describe what happens during a recording. Each script is a sequence of **scenes**, and each scene is a sequence of **actions**.

::: tip Run from any directory
Scripts can be written and recorded from any project directory. You don't need to add `obsidian-demo-recorder` to your project's dependencies — just run `obsidian-demo-recorder record script.ts` from your plugin project and the import will resolve automatically.

```bash
# From your plugin project directory
obsidian-demo-recorder record scripts/demo.ts --plugin-path .obsidian/plugins/my-plugin
```
:::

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
    themes: ['Minimal'],              // install community themes
    plugins: ['dataview', 'templater'],
    settings: {
      themeMode: 'dark',             // 'light' | 'dark'
      theme: 'Minimal',              // CSS theme name
      baseFontSize: 16,
    },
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

The optional `setup` block configures the Obsidian environment **before** recording starts. This is where you enable plugins, install themes, and configure settings.

```typescript
setup: {
  themes: ['Minimal', 'Primary'],   // install community themes
  plugins: ['dataview'],             // install community plugins
  settings: {
    themeMode: 'dark',              // 'light' | 'dark' base theme
    theme: 'Minimal',               // CSS theme name
    baseFontSize: 16,
  },
  corePlugins: { 'backlinks': true },
}
```

See [Themes & Settings](/vault/themes) and [Plugins](/vault/plugins) for details.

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

Macros are reusable action sequences defined as functions. Pass function references to the `macros()` helper to expand them inline.

```typescript
import { defineScript, macros } from 'obsidian-demo-recorder';

const typeTask = (text: string) => [
  { type: 'type' as const, text: `TODO ${text}`, delay: 40 },
  { type: 'press' as const, key: 'Enter' as const },
];

const openAndFocus = (name: string) => [
  { type: 'open-file' as const, name },
  { type: 'wait' as const, ms: 300 },
  { type: 'focus-editor' as const },
];

export default defineScript({
  id: 'my-demo',
  title: 'My Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  macros: { typeTask, openAndFocus },

  scenes: [
    {
      id: 'demo',
      name: 'Demo scene',
      actions: [
        // Pass the function reference + args to macros()
        ...macros(openAndFocus, 'My Note'),
        ...macros(typeTask, 'Buy groceries'),
        ...macros(typeTask, 'Write report'),
      ],
    },
  ],
});
```

::: tip Why macros?
Macros eliminate repetition. If you have 10 scenes that all start with "open file → focus editor", define it once as a macro and reference it everywhere. This also makes scripts easier to maintain — change the macro definition once, and all usages update.
:::
