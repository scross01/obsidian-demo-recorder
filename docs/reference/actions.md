# Actions — Complete Reference

Every action type available in the scripting DSL, with full parameter documentation.

Every action documented here is form-editable in the [visual editor](/editor) — its inspector form is generated from the same schema.
## Text Input

### `type`

Type text into the focused element or a specific selector.

```typescript
{ type: 'type', text: string, delay?: number, selector?: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `text` | string | — | ✅ | Text to type |
| `delay` | number | `50` | — | Milliseconds between characters |
| `selector` | string | — | — | CSS selector to click before typing |

---

### `press`

Press a keyboard key.

```typescript
{ type: 'press', key: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `key` | string | — | ✅ | Key name (e.g. `Enter`, `Escape`, `Tab`, `Control+Shift+P`) |
| `repeat` | number | `1` | — | Number of times to press the key |

Key names follow [Playwright's key naming](https://playwright.dev/docs/api/class-keyboard#keyboard-page.keyboard.press).

**Modifier combos:**
```typescript
{ type: 'press', key: 'Control+Shift+P' }  // Command palette
{ type: 'press', key: 'Meta+e' }           // Toggle preview
{ type: 'press', key: 'Control+Shift+F' }  // Search all files
```

**Repeat:**
```typescript
{ type: 'press', key: 'Enter', repeat: 3 }  // Press Enter 3 times
```

---

### `dblclick`

Double-click on an element. Useful for entering edit mode, renaming files, or selecting words.

```typescript
{ type: 'dblclick', selector: string, offset?: { x: number, y: number } }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | ✅ | CSS selector for target element |
| `offset` | `{ x, y }` | — | — | Offset from element's top-left corner |
---

## Mouse & Click

### `click`

Click on an element. Cursor glides to element, then clicks. In stills mode (`--stills` / `stills.mode: 'only'`) no click ripple is rendered.

```typescript
{ type: 'click', selector: string, offset?: { x: number, y: number } }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | ✅ | CSS selector for target element |
| `offset` | `{ x, y }` | — | — | Offset from element's top-left corner |

---

### `right-click`

Right-click on an element. Shows green click highlight (suppressed in stills mode, like `click`).

```typescript
{ type: 'right-click', selector: string, offset?: { x: number, y: number } }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | ✅ | CSS selector for target element |
| `offset` | `{ x, y }` | — | — | Offset from element's top-left corner |

::: warning The context menu is NOT captured
On macOS the right-click menu is drawn by the OS outside the page — it is not
DOM content, so the screencast records a green ripple followed by nothing.
(Measured 2026-10-03: after a right-click, `document.querySelectorAll('.menu,
[role="menu"], .context-menu')` returns zero nodes.)

Prefer alternatives that stay in the DOM for demos and tutorials:

- the command palette (`open-command-palette`, then type the command),
- an Obsidian panel (`open-panel`) or a `command` action,
- a plain `click` on the target, or an `evaluate` for a custom menu,
- `overlay-show` to narrate what the menu would have offered.

The action still works — and plugins that render in-app menus (rather than the
OS one) do show up — it just cannot capture native chrome.
:::

---

### `hover`

Move cursor to an element without clicking.

```typescript
{ type: 'hover', selector: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | ✅ | CSS selector for target element |

---

### `mouse-move`

Move cursor to absolute viewport coordinates or to an element by selector.

```typescript
{ type: 'mouse-move', x: 500, y: 300, steps: 15 }
{ type: 'mouse-move', x: 500, y: 300, movement: 'natural' }
{ type: 'mouse-move', selector: '.sidebar-header' }
{ type: 'mouse-move', selector: '.task-item', offset: { x: 50, y: 10 }, movement: 'natural' }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `x` | number | — | * | X coordinate in pixels |
| `y` | number | — | * | Y coordinate in pixels |
| `selector` | string | — | * | CSS selector to move to (center of element, or offset if provided) |
| `offset` | `{ x, y }` | — | — | Offset from element's top-left corner (requires `selector`) |
| `steps` | number | `10` | — | Intermediate steps (smoother = more steps) |
| `movement` | `'linear'` \| `'natural'` | `'natural'` | — | Movement style: `natural` (bezier curve, default) or `linear` (straight line) |
| `duration` | number | `300` | — | Animation duration in ms (natural movement only) |

*One of `x`/`y` or `selector` is required.*

---

### `mouse-click`

Click at absolute coordinates. In stills mode (`--stills` / `stills.mode: 'only'`) no click ripple is rendered.

```typescript
{ type: 'mouse-click', x: 500, y: 300, button: 'left' }
{ type: 'mouse-click', x: 500, y: 300, movement: 'natural' }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `x` | number | — | ✅ | X coordinate in pixels |
| `y` | number | — | ✅ | Y coordinate in pixels |
| `button` | string | `'left'` | — | Mouse button |
| `movement` | `'linear'` \| `'natural'` | `'natural'` | — | Movement style |
| `duration` | number | `300` | — | Animation duration in ms (natural movement only) |

---

### `fill`

Set an input element's value directly, bypassing keystroke simulation.

```typescript
{ type: 'fill', selector: string, text: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | ✅ | CSS selector for the input element |
| `text` | string | — | ✅ | Text to set as the value |

---

### `select`

Select an option in a dropdown element.

```typescript
{ type: 'select', selector: string, value: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | ✅ | CSS selector for the select element |
| `value` | string | — | ✅ | Option value to select |

---

### `drag`

Drag from one element or coordinate to another.

```typescript
{ type: 'drag', from: string | { x, y }, to: string | { x, y }, steps?: number }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `from` | string or `{ x, y }` | — | ✅ | Source element selector or coordinates |
| `to` | string or `{ x, y }` | — | ✅ | Target element selector or coordinates |
| `steps` | number | `10` | — | Intermediate movement steps |

---

## Waiting

### `wait`

Pause for a specified duration.

```typescript
{ type: 'wait', ms: number }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `ms` | number | — | ✅ | Duration in milliseconds |

---

### `wait-for`

Wait for an element to appear, text to show, or a condition to be met.

```typescript
{ type: 'wait-for', selector?: string, text?: string, fn?: string, timeout?: number }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | * | CSS selector to wait for. Waits for the first **visible** element matching the selector; hidden placeholders (e.g. Obsidian's unopened pane containers) don't satisfy or block the wait. |
| `text` | string | — | * | Text content to wait for |
| `fn` | string | — | * | JavaScript condition (must return truthy) |
| `timeout` | number | `10000` | — | Max wait time in ms |

*One of `selector`, `text`, or `fn` is required.*

::: tip How `fn` strings are invoked
A function **definition** (`() => document.title.length > 0`, `async () => { … }`,
`function check() { … }`) is automatically wrapped and **invoked** until it
returns truthy — the body actually runs. An already-invoked expression
(`(async () => { … })()`) and plain expressions (`window.app.workspace…`) are
evaluated as-is. The `timeout` is honored (default 10 s); the wait fails the
run when it expires.
:::

---

### `scroll-to`

Scroll an element into view.

```typescript
{ type: 'scroll-to', selector: string }
```

---

## Obsidian Integration

### `command`

Execute an Obsidian command by ID.

```typescript
{ type: 'command', id: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `id` | string | — | ✅ | Command ID (e.g. `my-plugin:show-task-list`) |

::: warning
Unknown command IDs **fail the run** with the offending id named — a command
from a plugin that didn't load is never silently swallowed. Find IDs with the
[Command palette](https://help.obsidian.md/Plugins/Command+palette) or
`app.commands.commands` via an `evaluate` action.
:::

---

### `open-file`

Open a file in the editor by basename.

```typescript
{ type: 'open-file', name: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `name` | string | — | ✅ | File basename (without `.md` extension) |

---

### `focus-editor`

Click the active editor to focus it, and optionally place the caret before you type.

```typescript
{ type: 'focus-editor' }
{ type: 'focus-editor', position: 'end' }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `position` | `'start' \| 'end'` | — | — | Move the caret to the first or last position of the document. Omit it to keep Obsidian's own placement |

::: warning Why you usually want `position`
Without `position`, `focus-editor` clicks the editor's centre and the caret goes
wherever that click maps to — which is neither the top nor the bottom of the
note. Measured on a 9-line note, the default caret landed on line 6. Typing
there can land inside a **callout** and silently demote it to a plain
blockquote: the prose breaks, nothing errors, and the still/screenshot you
capture next is the broken version.

`position: 'end'` is the safe default for appending to seeded content, and
`position: 'start'` for prepending. If your note *ends* with a callout or
blockquote, even `position: 'end'` types into that block — seed a trailing blank
line so the caret has somewhere neutral to land.
:::

The caret move goes through Obsidian's own editor API (`setCursor`), not into
CodeMirror internals, so it needs no version-specific internals and reports an
unsupported view as a plain error instead of a silent no-op.

---

## Scrolling

### `scroll`

Scroll an element up or down.

```typescript
{ type: 'scroll', selector: string, direction: 'up' | 'down', amount?: number }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `selector` | string | — | ✅ | CSS selector for scrollable element |
| `direction` | string | — | ✅ | `'up'` or `'down'` |
| `amount` | number | `1` | — | Number of scroll ticks |

---

## JavaScript Evaluation

### `evaluate`

Run arbitrary JavaScript in the page context.

```typescript
{ type: 'evaluate', fn: string, description?: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `fn` | string | — | ✅ | JavaScript code to execute |
| `description` | string | — | — | Human-readable description (logged) |

::: warning
The `fn` parameter is **raw JavaScript**, not TypeScript. Do not use `as` casts, type annotations, or interfaces.
:::

::: tip How `fn` strings are invoked
Like `wait-for` `fn`, a function **definition** is automatically wrapped and
**invoked**, so its body runs and errors inside it fail the run. The return
value is logged when recording with `--verbose` (truncated to 200 chars), e.g.
`↳ evaluate → ["todoseq"]` — handy for probing app state like
`Object.keys(app.plugins.plugins)`.
:::

---

## Cursor Control

### `cursor-hide`

Hide the DOM cursor overlay.

```typescript
{ type: 'cursor-hide' }
```

No parameters.

---

### `cursor-show`

Show the DOM cursor after hiding.

```typescript
{ type: 'cursor-show' }
```

No parameters.

---

## Overlays & Annotations

### `overlay-show`

Show a keyboard annotation overlay.

```typescript
{ type: 'overlay-show', text: string, duration?: number }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `text` | string | — | ✅ | Text to display (key names auto-styled) |
| `duration` | number | `2000` | — | Duration in milliseconds |

---

### `overlay-hide`

Hide the annotation overlay immediately.

```typescript
{ type: 'overlay-hide' }
```

No parameters.

---

## Screenshots

### `screenshot`

Capture a named screenshot — full viewport, or clipped to an element.

```typescript
{
  type: 'screenshot',
  name: string,
  id?: string,
  selector?: string,
  text?: string,
  scope?: string,
  padding?: number | { top?: number, bottom?: number, left?: number, right?: number },
  format?: 'png' | 'webp' | 'jpeg',
  quality?: number,
}
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `name` | string | — | ✅ | Screenshot name (used in filename) |
| `id` | string | — | — | Stable output id (lowercase kebab-case, unique per script) — the file is saved as `<id>.<ext>` |
| `selector` | string | — | — | CSS selector to clip the capture to (same resolution rules as `click` — first **visible** match) |
| `text` | string | — | — | Text to clip to — the smallest visible element containing it |
| `scope` | string | — | — | Ancestor container selector that narrows `text` search |
| `padding` | number \| object | `0` | — | Pixels added around the clip; uniform or per-edge. Clamped to the viewport, never negative |
| `format` | `'png' \| 'webp' \| 'jpeg'` | `'png'` | — | Output format; the file extension follows (`.png`, `.webp`, `.jpg`) |
| `quality` | number | `90` | — | Compression quality 1–100; only meaningful for `webp`/`jpeg` |

With `id`, the capture lands as a deterministic `<id>.<ext>` — stable across runs and scene
reorders, so a docs pipeline can regenerate one asset without renaming the others. Without
`id`, the historical sequence-numbered naming (`001-name.png`) is used. Ids are validated
before the run starts: duplicates or non-kebab-case ids fail fast with an actionable error.

**Clipping.** With `selector` (or `text`, optionally narrowed by `scope`), the capture is
cropped to the element's bounding box — the same fail-fast resolution `click` uses, so a
target that is missing or not visible aborts the script with a plain error naming the
selector or text (`screenshot target not found or not visible: …`). `padding` expands the
rect before it is clamped to the viewport, so menus cropped near a screen edge stay inside
the image. Without a target the full viewport is captured.

**Formats.** `png` (lossless default) omits encoder options entirely, keeping un-configured
captures byte-compatible with earlier releases. `webp` and `jpeg` take `quality` (default
90; for `webp`, 100 is lossless). `jpeg` files use the `.jpg` extension. An unsupported
`format` value fails fast — stills never silently fall back to another format.

**Density.** When a device scale factor is configured (`stills.scale` in the script or the
`--stills-scale` CLI flag), captures are taken at that density (e.g. 2× for the docs
convention). If the Obsidian/Electron build ignores the override, the run logs
`! 2× density unavailable on this build — falling back to 1×` and all remaining stills in
that run are captured at 1× — a wrong-density file is never emitted silently.

See `examples/stills-showcase.ts` for a runnable end-to-end stills pipeline.

---

## Transitions

### `transition`

Mark a scene transition.

```typescript
{ type: 'transition', style: 'fade' | 'cut' | 'dissolve', duration?: number }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `style` | string | — | ✅ | Transition style |
| `duration` | number | `0.5` | — | Duration in seconds |

## Obsidian-Specific Actions

### `open-command-palette`

Open Obsidian's command palette.

```typescript
{ type: 'open-command-palette' }
```

No parameters. Equivalent to pressing Cmd+P (Mac) or Ctrl+P (Windows/Linux).

---

### `open-switcher`

Open the quick file switcher.

```typescript
{ type: 'open-switcher' }
```

No parameters. Equivalent to pressing Cmd+O (Mac) or Ctrl+O (Windows/Linux).

---

### `toggle-view`

Switch the active note between **reading mode** (`mode: 'preview'`) and the
editing view (`mode: 'source'`). This action *ensures* the mode rather than
blindly flipping it: asking for `preview` while reading mode is already up does
nothing, and asking for `source` from reading mode exits to the editor
(where `editor:toggle-source` alone cannot go — it only flips live preview ↔
raw source *within* editing). That makes the action idempotent and safe to
repeat across scenes.

```typescript
{ type: 'toggle-view', mode?: 'source' | 'preview' }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `mode` | string | `source` | — | Ensure this mode instead of blindly toggling |

::: tip Selector targeting resolves the first *visible* match
Obsidian keeps **both** view containers mounted when reading mode is on — the
hidden `.markdown-source-view` still renders its own copies of callouts,
tables, and checkboxes at zero size. Selector-based targeting therefore skips
hidden matches and takes the first one that is actually rendered, exactly like
`wait-for`. This covers `click`, `right-click`, `dblclick`, `hover`, `type`,
`fill`, `select`, `scroll`, `scroll-to`, `drag`, and `screenshot`'s `selector`
clip. You no longer need to scope to the reading view to avoid the invisible
copy:

```typescript
// ✓ resolves the checkbox in the reading view, ignoring the hidden duplicate
{ type: 'click', selector: '.task-list-item-checkbox' }
```

Scoping still helps when you genuinely mean *one* of several visible matches —
two same-named controls in different panes, say — so
`.markdown-reading-view .task-list-item-checkbox` remains a good habit.

:::

---

### `focus-sidebar`

Focus a sidebar panel.

```typescript
{ type: 'focus-sidebar', side?: 'left' | 'right' }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `side` | string | `'left'` | — | Which sidebar to focus |

---

### `open-panel`

Open a sidebar panel by name.

```typescript
{ type: 'open-panel', panel: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `panel` | string | — | ✅ | Panel name: `backlinks`, `outline`, `tags`, `bookmarks`, `graph`, `search` |

## Helper Actions

### `open-and-focus`

Open a file, wait for load, and focus the editor. Combines `open-file` + `wait` + `focus-editor`.

```typescript
{ type: 'open-and-focus', name: string }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `name` | string | — | ✅ | File basename (without `.md` extension) |

---

### `type-in-file`

Open a file, focus editor, and type text. Combines `open-file` + `wait` + `focus-editor` + `type`.

```typescript
{ type: 'type-in-file', name: string, text: string, delay?: number }
```

| Parameter | Type | Default | Required | Description |
|-----------|------|---------|----------|-------------|
| `name` | string | — | ✅ | File basename |
| `text` | string | — | ✅ | Text to type |
| `delay` | number | `50` | — | Milliseconds between characters |

---

### `move-cursor-to`

Animate cursor to a target element or coordinates.

```typescript
{ type: 'move-cursor-to', selector?: string, x?: number, y?: number }
```
