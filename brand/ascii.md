# The mark in text

The mark reduces to three glyphs on a 32-unit grid, and three glyphs fit a
terminal cell exactly. That is not a coincidence to be embarrassed about — for
a tool whose users live in a shell, an ASCII signature is the *most* on-brand
asset it has. The shapes and the characters are the same design:

```
≡|▷   U+25B7, WHITE RIGHT-POINTING TRIANGLE
≡|▶   U+25B6, BLACK RIGHT-POINTING TRIANGLE  ← recommended
=|>   the pure-ASCII fallback (seven bits, one glyph less)
```

`≡` is the sidebar's three list rows (U+2261, IDENTICAL TO), `|` is the pane
divider, `▷`/`▶` is the play in the editor pane. Same order, same weights, same
meaning as the SVG.

## The badge in three lines

Rounded, because the tile is rounded:

```
╭─┬─╮
│≡│▶│
╰─┴─╯
```

The arcs are U+256D–U+2570, added in **Unicode 13.0 (2020)**. That is late
enough to matter, so the square form stays as a fallback for older font builds:

```
┌─┬─┐
│≡│▶│
└─┴─┘
```

Both draw the same thing: the tile becomes the box, the divider becomes the
`┬`, the play stays the play. There is no rounded tee in Unicode, so the
divider junction correctly stays `┬` and `┴`.

**Verified:** both forms align on the cell grid in **JetBrains Mono** — that is
the only font I could test here, so treat other fonts as unverified rather than
known-good. A font without U+256D–U+2570 renders tofu, not a square corner, so
the fallback is not cosmetic.

## Choosing a form

| Situation | Use |
| --- | --- |
| CLI output on an unknown terminal | `≡\|▶` inline — zero box-drawing dependency, always renders |
| Docs, README, title card — you control the font | the rounded box, at whatever size reads well |
| Terminals known to be pre-2020 or oddly configured | the square box |
| Somewhere with no UTF-8 at all | `=\|>` |

The inline form is the safe default precisely because the CLI cannot know what
is on the other end. The box forms are for surfaces you control.

Shape and colour are independent decisions: a form can be any of the above in any
colour, or in none. Colour is covered in its own section below, because it fails
differently and for different reasons.

## Colour

**Colour reinforces the mark; it never carries it.** Every form above has to read
correctly in monochrome, because the CLI cannot know the terminal on the other
end, and because a terminal theme can be dark, light, or something in between
that no palette accounted for. If the mark only works in violet, it is broken.

### What the palette can and cannot hold

Contrast measured with WCAG 2.1 against the three grounds a terminal realistically
uses. The mark is a glyph, not body text, so the 3:1 non-text threshold is the real
bar; 4:1 is held here as margin.

| Colour | Hex | Hue | on black | on `#1e1e1e` | on white |
| --- | --- | --- | --- | --- | --- |
| 256 `141` | `#af87ff` | 260° | **7.73** | **6.14** | 2.72 |
| 256 `99` | `#875fff` | 255° | **5.11** | 4.06 | 4.11 |
| 256 `244` | `#808080` | — | **5.32** | 4.22 | 3.95 |
| 16 bright magenta `13` | `#ff00ff` | 300° | 6.70 | 5.32 | 3.14 |
| brand dark | `#a78bfa` | 255° | 7.72 | 6.13 | 2.72 |
| brand light | `#7c3aed` | 262° | 3.69 | 2.93 | 5.70 |
| 16 purple `5` | `#800080` | 300° | 2.23 | 1.77 | 9.42 |

The last row is the warning. `5` is the *closest* 16-colour purple to the brand by
raw RGB distance, and it is unusable: **1.77:1** on a typical dark ground. Picking
the nearest colour in a palette is not the same as picking a colour you can read.

### 256-colour terminals

Use the 6×6×6 cube, not 24-bit hex — a CLI that emits `38;2` into a 256-colour
terminal gets whatever the terminal decides to degrade it to.

- **`141`** (`#af87ff`) — the closest match to the brand dark violet anywhere, 5°
   of hue drift and a contrast profile nearly identical to it. Use it **only when
   you know the terminal is dark**; on a light ground it drops to 2.72:1.
- **`99`** (`#875fff`) — the safe default. It is the only candidate in the table
   that clears 4:1 on all three grounds, so it survives a theme you failed to
   predict.

```bash
printf '\033[38;5;99m≡|▶\033[0m Demo Recorder for Obsidian\n'
```

### 16-colour terminals

**The brand hue is not reachable here, and the approximation is not worth taking.**
Magenta and purple both sit at 300° against the brand's 262° — a 38° drift that
reads as a different colour, not a different shade of this one. And of the two
candidates, `13` fails on light grounds (3.14:1) while `5` fails on dark ones
(1.77:1). There is no safe 16-colour answer for the mark as a whole.

So: **on 16 colours, leave the mark uncoloured.** Let the default foreground do the
work. It is guaranteed legible on every theme, it is what the mark looks like
without colour anyway, and it avoids stamping a magenta accent onto a tool whose
brand is deliberately not magenta. If a surface insists on an accent, restrict it
to the wordmark rather than the glyph, and never to `5`.

### Colour the play, not the mark

When colour is used **inside running output**, it goes on the play glyph alone —
`▶` — and `≡` and `|` stay in the default foreground.

This is the one piece of colour advice that survives every palette. It keeps the
structural characters at whatever contrast the user's theme guarantees, confines
the hue error to a single glyph, and reinforces the mark's actual meaning: `≡|` is
the workspace, `▶` is the recording.

**The CLI header lockup is the exception, and it is scoped, not a contradiction.**
The header (`doctor`, `--help`, the `editor` launch) is a composed banner rather
than a glyph inline in text, so it colours the whole icon violet, splits the
wordmark ("Obsidian" plain, "Demo Recorder" violet) and sets the rules in grey —
the operator's decision when it shipped (2026-10-03). The rule above still
governs the mark wherever it appears *inside* other output.

### When to emit nothing

No escape codes at all when any of these is true — a CLI that decorates piped
output corrupts logs and breaks `grep`:

- `NO_COLOR` is present and non-empty, per [no-color.org](https://no-color.org/).
- stdout is not a TTY.
- `TERM` is `dumb`, or unset.
- `--no-color` was passed.

Reset with `\033[0m`, not a colour-specific close, so a mid-line error never
leaves the terminal in the accent.

## Verified rendering

`▶` and `▷` both render, and the box forms draw correctly. `▶` has more presence
and matches the filled play in the logo; `▷` is the lighter alternative for dense
output. JetBrains Mono is the one font I could verify against directly, and it
carries the full set including the rounded arcs.

Fonts likely to carry the glyphs, **unverified here**: SF Mono, Menlo, Cascadia
Mono, Consolas, DejaVu Sans Mono, Iosevka. Anything older than Unicode 13.0
coverage will tofu the arcs, which is why the square form exists.

## Where it could go in the CLI

**Placements 1 and 3 shipped on 2026-10-03** (plan 048): `--help` and `doctor`
open with the 3-line lockup, implemented in `src/brand.ts` — the module is now
the source of truth for the colour codes and the layout, so a change here must
move with it. `editor`'s launch banner uses the same module. These are the
placements, cheapest first:

1. **`--help` banner** — a `≡|▶ Obsidian Demo Recorder` line above the command
   list. One line, no new flag, immediately makes every `odr` invocation
   branded. **DONE** — the 3-line lockup, above the usage block.
2. **`validate` output** — a header above the action list, or beside the script
   path. It is the command a user runs most, since it runs before recording.
   Still open.
3. **`doctor`** — a header for the prerequisite report. **DONE** — same lockup
   as `--help`.
4. **Generated source headers** — `codegen.ts` writes a banner into every
   exported demo script, so a user's committed script carries the mark.
   Still open; the longest reach, since the script is the artifact and lives
   in the user's repo.

A caution: `≡`, `▶` and `▷` are all wide-ambiguous-width characters in some
terminals (CJK locales in particular), which can break alignment in a table.
(`≡` is U+2261, a math symbol, so it has the same caveat `▶` has — it is not a
box-drawing character, which is the point.) Where alignment matters more than
the glyph, use the pure-ASCII `=|>` (a bare `=` is the only way to say "three
rows" in seven bits — it reads as a list either way). Test in the target
terminal before shipping
a table column that depends on it.
