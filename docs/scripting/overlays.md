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

The overlay sits bottom-center, 40px above the bottom edge, fading in and out
over 300ms. Its text is 18px semibold in Obsidian's interface font.

Everything else is read from the vault's theme rather than fixed — text color,
the translucent panel behind it (the theme's background at 88% opacity over a
10px blur), and the hairline border. A light vault gets a light panel with dark
text, a dark vault the reverse, from the same script.

### Styled captions

For emphasis, an overlay can carry a per-action style override — `fontSize` is
pixels (default `18`), `color` and `background` are CSS strings honored
verbatim (defaults: the theme-derived text and panel). Unknown keys fail
validation.

```typescript
{ type: 'overlay-show', text: 'Just type TODO', duration: 2500, style: { fontSize: 28, color: '#ffffff', background: '#7c3aed' } }
```

Omitted `style` renders exactly the theme-derived overlay described above. An
explicit override is the author's responsibility — an accent fill like `#7c3aed`
deliberately overrides the theme rather than following it (the key chips keep
their 16px size and chip background; their text inherits a `color` override).
Styled overlays still obey
`--no-overlay`.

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

Title and end cards are full-screen and centred, styled from the vault's
theme: the panel takes the theme's primary background, the title its accent
color, the font is Obsidian's interface font, and the subtitle renders at 70%
opacity and half the title size (24px against the 48px default).

Every one of those is overridable per card — `background`, `color`,
`accentColor`, `fontFamily`, `fontSize`. See [`CardConfig`](/reference/config#cardconfig).

## Future: callout overlays

Planned for v1.x — custom callout boxes with arrows pointing to specific UI elements. For now, use `evaluate` to inject custom DOM elements.
