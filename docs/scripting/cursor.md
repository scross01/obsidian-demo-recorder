# Cursor & Mouse

Demo Recorder for Obsidian includes a DOM-based cursor overlay that's visible in the recording. This replaces the OS cursor (which isn't captured by CDP screencast).

## How it works

A white SVG cursor arrow with a dark outline is drawn into the page, because the OS cursor is not part of the captured image. By default it travels along a curved path rather than a straight line, so movement reads as a hand rather than a jump.

## Cursor visibility

The cursor is **visible by default**. It appears in every scene and follows all mouse actions.

### Hide the cursor

For scenes where the cursor would be distracting:

```typescript
{
  type: 'cursor-hide',
}
// ... actions without cursor ...
{
  type: 'cursor-show',
}
```

### Disable cursor globally

```bash
obsidian-demo-recorder record demo.ts --no-cursor
```

## Click highlights

When the cursor clicks, a visual feedback animation plays:

| Click type | Color | Animation |
|-----------|-------|-----------|
| **Left click** | Blue | Expanding ripple ring + centre dot |
| **Right click** | Green | Expanding ripple ring + centre dot |

Blue always means left, green always means right, so a viewer's eye learns the
mapping once and reuses it across every demo. The ripple expands to 40px over
400ms while the centre dot pulses for 350ms; both are gone within half a
second, so nothing lingers over the content.

## Mouse movement

### By element (recommended)

The `click`, `right-click`, and `hover` actions automatically move the cursor to the target element:

```typescript
// Cursor glides to the button, then clicks
{ type: 'click', selector: 'button.submit' }

// Cursor glides to element, right-clicks at offset
{ type: 'right-click', selector: '.task-item', offset: { x: 120, y: 10 } }
```

::: warning Right-click menus are not capturable
On macOS the context menu is drawn by the OS, outside the page — it never
appears in a recording. For tutorial beats use the command palette, an Obsidian
panel, or a plain click instead. See [`right-click` in the action
reference](/reference/actions#right-click).
:::

### By coordinates

Use `mouse-move` for absolute positioning:

```typescript
// Smooth movement to coordinates (15 intermediate steps)
{ type: 'mouse-move', x: 990, y: 40, steps: 20 }

// Click at coordinates
{ type: 'mouse-click', x: 500, y: 300, button: 'left' }
```

### Movement speed

- **Default (`movement: 'natural'`)**: a curved path over about 300ms.
- **`movement: 'linear'`**: a straight line over 150ms.
- **Coordinate movement**: `steps` controls smoothness (more steps = smoother).

## Limitations

The DOM cursor lives inside the browser viewport. It **cannot** reach:
- The Electron title bar / window chrome
- macOS menu bar
- Elements outside the web content area

For interactions in these areas, use `evaluate` to call Obsidian's API directly, or use `command` to trigger commands.
