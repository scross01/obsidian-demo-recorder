# Showcase demos

Four finished demos that show what a recorded demo looks like when it ships —
copy one and make it yours. Every script seeds its own vault, so each run is
deterministic: the same script records the same video, every time.

::: tip Where the files live
The scripts live in the repository under [`examples/showcase/`](https://github.com/scross01/obsidian-demo-recorder/tree/main/examples/showcase).
Each demo's header comment lists the actions it uses and the exact run command.
:::

| Demo | Story | What it shows |
| --- | --- | --- |
| [01-morning-planning](https://github.com/scross01/obsidian-demo-recorder/blob/main/examples/showcase/01-morning-planning.ts) | Plan the day in a daily note, quick-switch to a project, complete tasks in reading mode | Typing pace, quick switcher, blue click ripples, reading-mode render, title/end cards |
| [02-research-capture](https://github.com/scross01/obsidian-demo-recorder/blob/main/examples/showcase/02-research-capture.ts) | Capture a quote, link it with wikilinks, let backlinks work — in a **light** vault | `themeMode: 'light'` (the chrome follows the theme), hover, backlinks panel, blue click ripple |
| [03-weekly-review](https://github.com/scross01/obsidian-demo-recorder/blob/main/examples/showcase/03-weekly-review.ts) | Review a project dashboard at 1280×800 — scroll it, render the table, search the command palette | Non-default resolution, scroll, cursor choreography, double-click select, palette search |
| [04-recorder-tour](https://github.com/scross01/obsidian-demo-recorder/blob/main/examples/showcase/04-recorder-tour.ts) | The tool demos itself: transitions, cursor hide/show, and an element-clipped still from one run | `transition` (cut/dissolve), `stills: { mode: 'with-video' }`, `screenshot` with a `selector` clip |

## Run any of them

```bash
obsidian-demo-recorder record examples/showcase/01-morning-planning.ts
```

- `--preview` — rehearse the full run without recording (no video, no stills).
- `obsidian-demo-recorder editor examples/showcase/01-morning-planning.ts` —
  scrub the timeline in the visual editor before you record.
- `obsidian-demo-recorder verify examples/showcase/04-recorder-tour.ts` — the
  tour writes stills; `verify` confirms they are FRESH against the manifest.

## Steal this

The fastest start is demo 01: change the seeded vault files, the card text, and
the typed lines — keep the `wait-for` guards and the short bottom-center
overlays. When you outgrow the narrative layer, the action-by-action reference
is [`examples/demos/`](https://github.com/scross01/obsidian-demo-recorder/tree/main/examples/demos)
(see [Advanced Techniques](./advanced) for `evaluate` and cursor recipes), and
[Getting Started](./getting-started) walks the minimal script.
