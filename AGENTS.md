# AGENTS.md — obsidian-demo-recorder

## What this is

CLI that records scripted Obsidian sessions to MP4/GIF: a TypeScript script is replayed against a real Obsidian instance (CDP screencast → ffmpeg), with a DOM cursor, keyboard overlays, and title cards. Installed **from GitHub only** (`npm install` → `npm run build` → `npm link`); the package is **not published to npm** — never document `npx obsidian-demo-recorder`.

## Commands (run these, don't guess)

| gate              | command                                             | baseline (current)                                           |
| ----------------- | --------------------------------------------------- | ------------------------------------------------------------ |
| tests             | `npm test`                                          | 435 pass + 3 skipped (33 files), ~9 s                        |
| types             | `npm run typecheck`                                 | clean (src + tests + e2e)                                    |
| lint              | `npm run lint`                                      | **0 errors** gate (70 warnings tolerated; src + tests + e2e) |
| format            | `npm run format:check`                             | clean (src + tests + e2e + editor) — keep it that way        |
| build             | `npm run build`                                     | tsup → `dist/`                                               |
| dev CLI           | `npm run dev -- <args>`                             | tsx `src/cli.ts`                                             |
| docs build        | `npm run build:docs`                                | VitePress → `docs/.vitepress/dist/`                          |
| e2e               | `ODR_E2E=1 npm run test:e2e`                        | opt-in; needs Obsidian + ffmpeg + build; CDP port 9344       |
| showcase verify   | `npm run verify:showcase`                           | records all 4 showcase demos, asserts declared vs produced; ~2.5 min |
| validate a script | `node bin/obsidian-demo-recorder validate <script>` | uses the real loader/resolver                                |
| cache             | `odr cache list/fetch/update/remove`              | asset cache management; ODR_CACHE_DIR overrides ~/.cache/obsidian-demo-recorder |

**CI** runs `lint → format:check → typecheck → build → test` on every push to `main` and every pull request (`.github/workflows/ci.yml`, Node 22). It does **not** run `test:e2e` or `verify:showcase` — both need a display and a real Obsidian install, so they stay local/opt-in.

**Local hooks.** The optional pre-commit hook lives in `.githooks/` and is **not enabled by default**. Before running `git config core.hooksPath .githooks`, read `.githooks/README.md`: that setting *replaces* `.git/hooks`, and this checkout's plan-guard `pre-commit`/`pre-push` pair (which keeps `plans/` and `.impeccable/` uncommitted) lives there. The README lists the append-instead alternative.

## Architecture map

```
cli.ts → commands/{record, gif, validate, verify, doctor, editor, review, install-plugin, load-script, cache}
  record.ts      orchestration + module helpers (cache, vault, layout, render,
                 timeline.json timing sidecar)
    → harness.ts   spawn Obsidian, CDP wait, screencast→ffmpeg, ScreencastHandle,
                   signal-handler cleanup, launch is deferred until startRecording()
    → runner.ts    action execution, performClick, title/end cards, delays
    → cursor barrel: cursor.ts re-exports cursor-dom / click-highlight / targeting
    → overlay.ts   keyboard annotation overlay
    → movement.ts  the ONLY home of natural-path math (shared PathPoint[])
    → vault.ts     temp vault fixtures
  editor.ts → localhost server + SSE → dist/editor SPA (editor/);
              record-CLI spawning + read-only stills/manifest review (127.0.0.1 only);
              Review playback: /api/media, range-capable /api/video, /api/timeline;
              --output-dir override (consumed by the launch script, threaded
              into the spawned record so both agree)
  editor-schema.ts  hand-written FieldSpec table per action type (Record over the union);
                    validateScriptModel + canonicalJson power the save path
  codegen.ts        model → TypeScript source (ts.factory + prettier), the editor's SAVE
  editor/src/timeline.ts + sync.ts  board model + the Review video↔script mapping
                   (both Vue-free so node vitest can test them)
  load-script.ts  tsx subprocess; findToolRoot walks up to package.json;
                  bare `obsidian-demo-recorder` → dist/index.js (src/index.ts fallback)
```

## Invariants (violating these is a bug)

1. **Recording order:** themes/plugins install → layout reset → inject chrome → paint title card → 200 ms paint wait → `startRecording()` → `waitForTitleCard` (holds _and removes_ the card). Setup must never appear in the video; never reorder this sequence (guarded by `tests/record.test.ts`).
2. **`page.evaluate` bodies:** do not **reference** helpers from module scope — esbuild/tsx `__name` wrapping makes them undefined in the browser. Declarations _inside_ the callback are safe (`src/cursor-dom.ts` ships `function frame` this way); `src/targeting.ts` keeps its body free of both (see its comment).
3. **Chrome obeys `DESIGN.md`:** Obsidian CSS vars first, obsidian.md literals only as fallbacks; blue = left click, green = right click; no second palette. Docs site has its own `docs/DESIGN.md`.
4. **Natural movement math lives only in `src/movement.ts`** — the DOM cursor and the Playwright mouse consume the same `PathPoint[]`.
5. **Scripts are deterministic:** delay defaults (action 300 ms / scene 1000 ms) are part of a demo's look — change them via `--action-delay` / `--scene-delay`, never by editing defaults.
6. **Fail fast with plain errors** — no silent `catch {}` (PRODUCT principle 3): unknown action types, unresolvable mouse targets, and invalid script exports all throw with actionable messages.
7. **A script's own fields are real inputs** — `width`/`height` size the recording (below `--width`/`--height` and `setup.windowSize`, above `--resolution`); layout flags default to the Obsidian look. Documented script fields that nothing reads are bugs, not decoration.

## Testing conventions

- Default suite: `tests/*.test.ts`, vitest, node environment, mocked Playwright pages.
- Browser-code tests: `// @vitest-environment jsdom` and **execute** the captured `page.evaluate` callback against a DOM stub (see `tests/chrome-security.test.ts`, upgraded assertions in `tests/runner-actions.test.ts`).
- Orchestration: `tests/record.test.ts` mocks five modules and uses **real fs** for the two-tier cache; `tests/launch.test.ts` mocks spawn/http/playwright for the launch path.
- Characterization first: refactors must not require editing existing assertions — a needed edit means behavior changed.

## Repo hygiene

- Never commit `dist/` or `docs/.vitepress/dist/` (gitignored since plan 001).
- `bin/obsidian-demo-recorder` runs `dist/cli.js`, not `src/` — any CLI-level
  verification needs `npm run build` first or it silently exercises the old build.
- **`plans/` and `.impeccable/` are local-only advisor artifacts — never `git add` or commit them.** A local pre-commit hook (`.git/hooks/pre-commit`) rejects them and a `pre-push` hook blocks any push that would publish them; these hooks are deliberately not in the repo. Do not add either path to `.gitignore` — untracked-but-readable keeps them visible to every agent and tool.
- **Work in the current project directory, never in git worktrees.** All advisor and executor changes happen on a branch of this checkout, reviewed and merged in place.
- Advisor plans live in `plans/` — check `plans/README.md` for status before starting related work. Its status rows are updated in place (local file, never committed).
- New CLI flags get: a row in `docs/cli/index.md`, `--help` text, and a command-table entry here if gate-relevant.

## Docs

- Product intent: `PRODUCT.md` · In-video design: `DESIGN.md` · Docs-site design: `docs/DESIGN.md` · Roadmap: `PRD.md`
- Author walkthroughs: `docs/examples/` and the plugin guide at `docs/guides/plugin-demo.md`
- **No H1s in note content** (maintainer rule, 2026-10-03): Obsidian renders the
  file name as the H1, so seeded or typed `# Heading` lines are duplicative. Demo
  and example content starts with body text, or with `##` when it is sectioned.
- **Keep the ribbon visible** (maintainer rule, 2026-10-03): the left ribbon is
  part of the Obsidian look. `setup.hideRibbon` now defaults to **false**
  (visible); never set it to `true` in a demo or example. The option stays in
  the API for clean-frame recordings.
- **No right-click in demos/examples** (maintainer rule, 2026-10-03): on macOS
  the context menu is drawn by the OS outside the page, so a recording shows a
  green ripple and then nothing (measured: zero menu nodes in the DOM after a
  right-click). Use left-click, `open-command-palette`, `open-panel`, `command`,
  or an in-DOM menu opened via `evaluate`. Documented on the `right-click`
  entries in `docs/reference/actions.md` and `docs/scripting/{actions,cursor}.md`.
