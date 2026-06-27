# Overlays & Annotations

Overlays are visual annotations that appear on screen during the recording. They're useful for showing keyboard shortcuts, highlighting steps, or adding context.

## Keyboard overlay

Show keyboard combinations at the bottom-center of the screen.

```typescript
// Show for 2 seconds
{ type: 'overlay-show', text: 'Ctrl + Shift + P', duration: 2000 }

// Hide immediately
{ type: 'overlay-hide' }
```

### Styled key names

Key names are automatically rendered as styled keyboard badges:

| Key | Rendered as |
|-----|-------------|
| `Ctrl`, `Alt`, `Shift`, `Cmd`, `Meta` | Modifier badge |
| `Enter`, `Tab`, `Escape`, `Backspace`, `Delete`, `Space` | Action key badge |
| `↑`, `↓`, `←`, `→` | Arrow key badge |
| `+` | Separator (lighter color) |

Example: `"Ctrl + Shift + P"` renders as three styled badges separated by `+` signs.

### Overlay appearance

- Position: bottom-center of viewport
- Background: dark with blur (`rgba(0, 0, 0, 0.85)` + `backdrop-filter: blur(10px)`)
- Text: white, 18px, semibold
- Border: subtle white border with rounded corners
- Animation: fade in/out over 300ms

### Disable overlays

```bash
obsidian-demo-recorder record demo.ts --no-overlay
```

## Title cards

Title cards are full-screen overlays shown at the start and end of the recording.

```typescript
titleCard: {
  text: 'My Plugin',
  subtitle: 'Feature showcase',
  duration: 3,
},

endCard: {
  text: 'My Plugin',
  subtitle: 'Install from Community Plugins',
  duration: 2,
},
```

### Title card appearance

- Background: dark (`#1e1e2e`)
- Title: large purple text (`#cba6f7`), 48px bold
- Subtitle: lighter text, 24px, 70% opacity
- Font: system font stack (SF Pro, Inter, Segoe UI)

## Future: callout overlays

Planned for v1.x — custom callout boxes with arrows pointing to specific UI elements. For now, use `evaluate` to inject custom DOM elements.
