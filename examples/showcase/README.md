# Showcase demos

Four finished, publishable demos — each one is a starting point you can copy
and edit. They import the package by name, so build and link first
(`npm install && npm run build && npm link`), then run any of them:

```bash
obsidian-demo-recorder record examples/showcase/01-morning-planning.ts
```

Add `--preview` to rehearse without recording, or open the file in the editor
(`obsidian-demo-recorder editor examples/showcase/01-morning-planning.ts`) to
scrub its timeline before you record.

| Demo                                             | Story                                                                                                   | Features it shows                                                                    | Resolution / theme   |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------- |
| [01-morning-planning.ts](01-morning-planning.ts) | Plan the day in a daily note, jump to a project with the quick switcher, complete tasks in reading mode | `type`, `open-switcher`, `click`, `toggle-view`, overlays, cards                     | 1024×640 · dark      |
| [02-research-capture.ts](02-research-capture.ts) | Capture a quote, link it with `[[wikilinks]]`, let backlinks work; follow a link            | light theme, `hover`, `open-panel`, `click` (blue ripple), natural cursor            | 1024×640 · **light** |
| [03-weekly-review.ts](03-weekly-review.ts)       | Review a project dashboard — scroll it, read the rendered table, search the command palette             | 1280×800, `scroll`, `dblclick`, `open-command-palette`, cursor hide/show             | 1280×800 · dark      |
| [04-recorder-tour.ts](04-recorder-tour.ts)       | The tool demos itself: cursor choreography, transitions, and an element-clipped still from the same run | `transition`, `cursor-hide/show`, `screenshot` with `selector`, `stills: with-video` | 1024×640 · dark      |

The action-by-action reference lives one level up in
[`examples/demos/`](../demos/) — start here if you want to see what a finished
demo looks like; go there for the full verb list.
