# Actions

Actions are the building blocks of scenes. Each action performs a single step — typing text, clicking an element, waiting, or executing a command.

## Text Input

### type

Type text into the focused element or a specific selector.

```typescript
{ type: 'type', text: 'Hello world', delay: 50 }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `text` | string | — | Text to type |
| `delay` | number | `50` | Milliseconds between characters |
| `selector` | string | — | Optional CSS selector to click before typing |

The `delay` parameter controls typing speed. Lower values = faster typing. Use 30-50ms for natural-looking typing.

```typescript
// Click the editor first, then type
{
  type: 'type',
  text: 'TODO Buy groceries',
  delay: 40,
  selector: '.cm-editor',
}
```

### press

Press a keyboard key.

```typescript
{ type: 'press', key: 'Enter' }
{ type: 'press', key: 'Escape' }
{ type: 'press', key: 'Tab' }
```

Common keys: `Enter`, `Escape`, `Tab`, `Backspace`, `Delete`, `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`.

### Keyboard combos

Use `+` to combine modifier keys with other keys:

```typescript
{ type: 'press', key: 'Control+Shift+P' }  // Open command palette
{ type: 'press', key: 'Meta+e' }           // Toggle preview (Cmd+E on Mac)
{ type: 'press', key: 'Control+Shift+F' }  // Search in all files
```

Supported modifiers: `Shift`, `Control` (or `Ctrl`), `Alt`, `Meta` (Cmd on Mac), `ControlOrMeta` (platform-aware).

### Repeat count

Press a key multiple times:

```typescript
{ type: 'press', key: 'Enter', repeat: 3 }  // Press Enter 3 times
{ type: 'press', key: 'Backspace', repeat: 5 }  // Delete 5 characters
```

### dblclick

Double-click an element. Useful for entering edit mode, renaming files, or selecting words.

```typescript
{ type: 'dblclick', selector: '.tree-item-title', offset: { x: 50, y: 10 } }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `selector` | string | — | CSS selector for the target element |
| `offset` | `{ x, y }` | — | Optional offset from element's top-left corner |

## Mouse & Click

### click

Click on an element. The DOM cursor glides to the element first, then clicks.

```typescript
{ type: 'click', selector: 'button.submit' }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `selector` | string | — | CSS selector for the target element |
| `offset` | `{ x, y }` | — | Optional offset from element's top-left corner |

### right-click

Right-click on an element. Shows a green click highlight.

::: warning The context menu is not captured
On macOS the right-click menu is drawn by the OS outside the page, so a
recording shows the green ripple and then nothing. For demos, prefer the
command palette, an Obsidian panel, or a plain click. Details in the
[action reference](/reference/actions#right-click).
:::

```typescript
{
  type: 'right-click',
  selector: '.task-item',
  offset: { x: 120, y: 10 },  // click offset to avoid keyword
}
```

### hover

Move the cursor to an element without clicking.

```typescript
{ type: 'hover', selector: '.menu-item' }
```

### mouse-move

Move the cursor to an element or absolute viewport coordinates.

```typescript
{ type: 'mouse-move', x: 500, y: 300, steps: 15 }
{ type: 'mouse-move', x: 500, y: 300, movement: 'natural' }
{ type: 'mouse-move', x: 500, y: 300, movement: 'natural', duration: 600 }  // slow sweep

// Move to an element (resolves selector to center coordinates)
{ type: 'mouse-move', selector: '.sidebar-header' }
{ type: 'mouse-move', selector: '.task-item', offset: { x: 50, y: 10 }, movement: 'natural' }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `x` | number | — | X coordinate in pixels |
| `y` | number | — | Y coordinate in pixels |
| `selector` | string | — | CSS selector to move to (center of element, or offset if provided) |
| `offset` | `{ x, y }` | — | Offset from element's top-left corner (requires `selector`) |
| `steps` | number | `10` | Number of intermediate steps (smoother movement) |
| `movement` | `'linear'` \| `'natural'` | `'natural'` | Movement style |
| `duration` | number | `300` | Animation duration in ms (natural movement only) |

### mouse-click

Click at absolute coordinates.

```typescript
{ type: 'mouse-click', x: 500, y: 300, button: 'left' }
{ type: 'mouse-click', x: 500, y: 300, movement: 'natural' }
{ type: 'mouse-click', x: 500, y: 300, movement: 'natural', duration: 500 }  // deliberate approach
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `x` | number | — | X coordinate in pixels |
| `y` | number | — | Y coordinate in pixels |
| `button` | `'left'` \| `'right'` | `'left'` | Mouse button |
| `movement` | `'linear'` \| `'natural'` | `'natural'` | Movement style |
| `duration` | number | `300` | Animation duration in ms (natural movement only) |

---

### move-cursor-to

Animate the cursor from its current position to a target element or coordinates. Useful for cursor choreography between UI regions.

```typescript
{ type: 'move-cursor-to', selector: '.sidebar-header' }
{ type: 'move-cursor-to', x: 500, y: 300 }
{ type: 'move-cursor-to', selector: '.sidebar-header', movement: 'natural' }
{ type: 'move-cursor-to', x: 500, y: 300, movement: 'natural', duration: 800 }  // slow sweep
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `selector` | string | — | CSS selector for the target element |
| `x` | number | — | Target X coordinate |
| `y` | number | — | Target Y coordinate |
| `movement` | `'linear'` \| `'natural'` | `'natural'` | Movement style |
| `duration` | number | `300` | Animation duration in ms (natural movement only) |

::: tip Movement styles
- **`natural`** (default): Human-like movement with acceleration at the start, deceleration at the end, and a slight curved arc path (quadratic bezier). More realistic for demos.
- **`linear`**: Direct point-to-point movement at constant speed with even stepping.

Natural movement is the default. To force linear movement globally:

```typescript
const runner = new SceneRunner(page, { movement: 'linear' });
```

Individual actions override the global default:

```typescript
// Global natural, but this action uses linear
{ type: 'mouse-move', x: 100, y: 100, movement: 'linear' }
```
:::

## Form Interactions

### fill

Set an input element's value directly, bypassing keystroke simulation. Ideal for search fields, URL bars, and form inputs where you want to set the value without simulating each keystroke.

```typescript
{ type: 'fill', selector: 'input[type="search"]', text: 'my query' }
{ type: 'fill', selector: '.cm-content', text: 'Hello world' }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `selector` | string | — | CSS selector for the input element |
| `text` | string | — | Text to set as the value |

### select

Select an option in a `<select>` or dropdown element.

```typescript
{ type: 'select', selector: 'select.sort-order', value: 'newest' }
```

### drag

Drag from one element (or coordinate) to another. Useful for drag-and-drop interactions in plugins.

```typescript
// Drag from one element to another
{ type: 'drag', from: '.task-item:first-child', to: '.task-list:nth-child(3)' }

// Drag from coordinates to coordinates
{ type: 'drag', from: { x: 100, y: 200 }, to: { x: 400, y: 500 }, steps: 20 }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `from` | string or `{ x, y }` | — | Source element selector or coordinates |
| `to` | string or `{ x, y }` | — | Target element selector or coordinates |
| `steps` | number | `10` | Intermediate movement steps (smoother = more) |

## Waiting

### wait

Pause for a specified duration.

```typescript
{ type: 'wait', ms: 1000 }  // wait 1 second
```

Use waits to:
- Let animations complete
- Allow the viewer to read text
- Space out actions for natural pacing

### wait-for

Wait for an element to appear, text to show, or a condition to be met. This is more robust than `wait` with arbitrary timeouts.

```typescript
// Wait for an element to appear
{ type: 'wait-for', selector: '.my-plugin-panel', timeout: 10000 }

// Wait for specific text to appear
{ type: 'wait-for', text: 'Task saved', timeout: 5000 }

// Wait for a JavaScript condition
{ type: 'wait-for', fn: '() => document.querySelectorAll(".task-item").length > 0', timeout: 10000 }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `selector` | string | — | Wait for this element to appear in the DOM |
| `text` | string | — | Wait for this text to appear on the page |
| `fn` | string | — | Wait for this JS condition to return truthy |
| `timeout` | number | `10000` | Maximum wait time in milliseconds |

::: tip
Use `wait-for` instead of `wait` whenever you're waiting for Obsidian to load something, a plugin to render, or an animation to complete. It's faster (proceeds as soon as ready) and more robust (doesn't hardcode timing).
:::

### breakpoint

Pause a **preview** run so you can inspect the live Obsidian window, then resume.

```typescript
{ type: 'breakpoint', message: 'check the plugin panel state' }
```

In preview mode (`--preview`) the run stops and shows a **Continue button in the top-right of the Obsidian window** (with your `message`, if set). The Obsidian window stays fully interactive — inspect the DOM, try selectors, check plugin state — then click **Continue ▸** to resume. Works from the editor's Preview too (no terminal needed).

Breakpoints are **silently skipped when recording** — no pause, no log, no timing entry. Leaving one in a script is always safe for a take, but the preview's timing will not match the recorded take around it.

### scroll-to

Scroll an element into view.

```typescript
{ type: 'scroll-to', selector: '#section-3' }
{ type: 'scroll-to', selector: '.task-item[data-id="task-42"]' }
```

This is useful when you need to ensure a specific element is visible before interacting with it.

## Obsidian

These actions drive Obsidian itself — commands, files, panels, themes, and views.

### command

Execute an Obsidian command by ID.

```typescript
{ type: 'command', id: 'my-plugin:show-task-list' }
{ type: 'command', id: 'app:go-back' }
{ type: 'command', id: 'editor:toggle-preview' }
```

Command IDs follow the format `plugin-id:command-name`. Use Obsidian's Command Palette (Ctrl/Cmd+P) to discover command IDs.

---

### open-file

Open a file in the editor by basename (without `.md` extension).

```typescript
{ type: 'open-file', name: 'My Note' }
```

The file must exist in the vault. Create it via [vault configuration](/vault/files) or ensure it's in an existing vault.

---

### focus-editor

Click the active editor to focus it. Use this before typing or after switching focus to a sidebar.

```typescript
{ type: 'focus-editor' }
```

---

### open-and-focus

Open a file by name, wait for it to load, and focus the editor. Replaces the common `open-file` + `wait` + `focus-editor` pattern.

```typescript
{ type: 'open-and-focus', name: 'My Note' }
```

---

### type-in-file

Open a file, focus the editor, and type text. Combines four actions into one.

```typescript
{ type: 'type-in-file', name: 'My Note', text: 'Hello world', delay: 40 }
```

---

### open-command-palette

Open Obsidian's command palette (Cmd+P on Mac, Ctrl+P on Windows/Linux).

```typescript
{ type: 'open-command-palette' }
```

---

### open-switcher

Open the quick file switcher (Cmd+O on Mac, Ctrl+O on Windows/Linux).

```typescript
{ type: 'open-switcher' }
```

---

### toggle-view

Toggle between source mode and live preview (or reading view).

```typescript
{ type: 'toggle-view' }          // Toggle current mode
{ type: 'toggle-view', mode: 'preview' }  // Switch to preview explicitly
{ type: 'toggle-view', mode: 'source' }   // Switch to source explicitly
```

---

### theme

Flip the base theme (light/dark) and/or switch to an installed community CSS
theme mid-run. Both switches are verified — the run fails rather than
recording the wrong look.

```typescript
{ type: 'theme', mode: 'light' }             // Base theme flip
{ type: 'theme', theme: 'Minimal' }          // Installed community theme
{ type: 'theme', mode: 'dark', theme: 'Things' }  // Both at once
```

Install the community theme first in `setup.themes` (see the config
reference) — an uninstalled name fails the run with a plain message.

---

### toggle-plugin

Enable or disable a staged community plugin mid-run. The plugin must be
staged by `setup.plugins` (community id/name, or a local `{ id, sourceDir }`
build); the id or display name matches case-insensitively against what is
staged. The loaded set is verified — an un-staged plugin or a toggle that
never lands fails the run.

```typescript
setup: { plugins: [{ id: 'dataview', enabled: false }] },
// … demo the plain vault …
{ type: 'toggle-plugin', plugin: 'dataview', enabled: true },
```

---

### focus-sidebar

Focus the left or right sidebar.

```typescript
{ type: 'focus-sidebar' }        // Focus left sidebar (default)
{ type: 'focus-sidebar', side: 'right' }  // Focus right sidebar
```

---

### open-panel

Open a sidebar panel by name.

```typescript
{ type: 'open-panel', panel: 'backlinks' }
{ type: 'open-panel', panel: 'outline' }
{ type: 'open-panel', panel: 'tags' }
{ type: 'open-panel', panel: 'bookmarks' }
{ type: 'open-panel', panel: 'graph' }
{ type: 'open-panel', panel: 'search' }
```

---

## Scrolling

### scroll

Scroll an element up or down.

```typescript
{ type: 'scroll', selector: '.markdown-preview-section', direction: 'down' }
{ type: 'scroll', selector: '.markdown-preview-section', direction: 'up', amount: 3 }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `selector` | string | — | CSS selector for the scrollable element |
| `direction` | `'up'` \| `'down'` | — | Scroll direction |
| `amount` | number | `1` | Number of scroll ticks |

## JavaScript Evaluation

### evaluate

Run arbitrary JavaScript in the page context. This is the escape hatch for interactions that aren't covered by built-in actions.

```typescript
{
  type: 'evaluate',
  fn: `(() => {
    const el = document.querySelector('.my-element');
    if (el) el.click();
    return 'clicked';
  })()`,
  description: 'Click custom element',
}
```

::: warning TypeScript in evaluate strings
The `fn` parameter is a **raw JavaScript string**, not TypeScript. Do not use `as` casts, type annotations, or other TypeScript syntax. The string runs directly in the browser.
:::

The `description` parameter is optional and appears in the recording log.

## Cursor Control

### cursor-hide

Hide the DOM cursor overlay.

```typescript
{ type: 'cursor-hide' }
```

### cursor-show

Show the DOM cursor after hiding.

```typescript
{ type: 'cursor-show' }
```

Use these to hide the cursor during scenes where it would be distracting (e.g., a title card or a scene with no mouse interaction).

## Overlays & Annotations

### overlay-show

Show a keyboard annotation overlay at the bottom-center of the screen.

```typescript
{ type: 'overlay-show', text: 'Ctrl + Shift + P', duration: 2000 }
```

Key names are automatically styled as keyboard badges: `Ctrl`, `Alt`, `Shift`, `Cmd`, `Enter`, `Tab`, `Escape`, etc.

For emphasis, an overlay can carry a per-action style override — `fontSize` is
pixels (default `18`), `color` and `background` are CSS strings honored
verbatim (defaults: the theme-derived text and panel). Unknown keys fail
validation; omitted `style` renders exactly the theme-derived default, and
styled overlays still obey `--no-overlay`.

```typescript
{ type: 'overlay-show', text: 'Just type TODO', duration: 2500, style: { fontSize: 28, color: '#ffffff', background: '#7c3aed' } }
```

### overlay-hide

Hide the annotation overlay immediately.

```typescript
{ type: 'overlay-hide' }
```

## Screenshots

### screenshot

Capture a named screenshot at the current state.

```typescript
{ type: 'screenshot', name: 'after-typing' }
```

Screenshots are saved to the output directory. Enable per-step screenshots with `--screenshots` CLI flag.

## Transitions

### transition

Mark a scene transition. The runner waits for the specified duration.

```typescript
{ type: 'transition', style: 'fade', duration: 1 }
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `style` | `'fade'` \| `'cut'` \| `'dissolve'` | — | Transition style (informational — rendering is ffmpeg's responsibility) |
| `duration` | number | `0.5` | Duration in seconds |
