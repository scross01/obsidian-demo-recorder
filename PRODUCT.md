# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: Obsidian plugin developers.** They need polished, repeatable demo GIFs and MP4s for plugin READMEs, community-plugin listings, and release notes. They already know TypeScript, work from the terminal, and lose patience with manual screen capture that must be redone every time a feature changes.

Secondary audiences (confirmed in PRD priority order): theme developers, technical writers producing documentation GIFs, training/onboarding teams for enterprise Obsidian deployments, and content creators making Obsidian tutorial/social content.

## Product Purpose

Turn a TypeScript script into a deterministic, production-quality Obsidian screen recording — MP4 or GIF — with no manual capture, no video editing, and no flaky keyboard macros. A demo becomes a maintainable artifact: update the script, re-run it, get the same video back with the new content.

Success means: a plugin developer writes or edits a script and gets a publishable demo in one command, and re-recording after a feature change is a script diff, not an afternoon of retakes.

## Positioning

The only tool that combines Obsidian-native automation (commands, vault lifecycle, plugin/theme installation, sidebar actions) with a scripted, idempotent recording pipeline. Neighboring tools own at most one half:

- VHS is scriptable but terminal-only — it cannot drive a GUI app like Obsidian.
- Argo/Playwright-based tools drive browsers but know nothing about Obsidian, and none ship frame duplication.
- Screen recorders (OBS/QuickTime) capture Obsidian but are not scriptable or repeatable.

Mechanisms no neighbor can truthfully copy today: **frame duplication** (CDP's variable frame rate corrected in real time so a 3-second title card is exactly 3 seconds), a **DOM cursor overlay** visible inside the CDP screencast (smooth motion, blue/green click ripples), and **first-class Obsidian actions** (`open-command-palette`, `toggle-view`, `open-panel`, `focus-sidebar`, `open-switcher`). Capture is CDP `Page.startScreencast` → ffmpeg: no OS screen-recording permissions on any platform.

## Operating Context

- The user works in a terminal and an editor, writing TypeScript demo scripts against a local Obsidian install.
- Recording runs locally: Node 22+, ffmpeg on PATH, Obsidian installed and launchable; Obsidian runs isolated via `--user-data-dir` so the user's real vault is never touched.
- Workflows: author/validate script (`validate`) → check environment (`doctor`) → record (`record`) → convert for README (`gif`). Vault content comes from a YAML/JSON config (fresh, idempotent vault per run) or an existing vault copied to a temp directory.
- Distribution and community: GitHub repository (`github.com/scross01/obsidian-demo-recorder`), MIT licensed, docs published as a VitePress site (GitHub Pages).
- Setup phase (plugin/theme install, settings) happens before recording begins — deferred screencast means viewers never see the setup work.

## Capabilities and Constraints

**Confirmed capabilities (v0.2):** TypeScript script DSL via `defineScript()`; scene-based scripts; ~30 action types including Obsidian-specific and compound helpers (`open-and-focus`, `type-in-file`); script macros; `wait-for` element/text/condition waits; natural bezier cursor movement; title/end-card customization; keyboard overlays; vault config (YAML/JSON), plugin install via UI automation, theme install, settings presets; `record` / `gif` / `validate` / `doctor` CLI; MP4 (libx264) + GIF output; multi-resolution override (`--width`/`--height`); leveled logging (`--quiet`/`--verbose`); partial-output recovery (`--partial`).

**Constraints:**
- Distribution today is **GitHub install only** (`git clone` → `npm install` → `npm build` → `npm link`). The package is **not published to npm** — claims that `npx obsidian-demo-recorder` works are false. (The docs feature card "npx ready" overstated this; it was corrected in the agent-docs pass, and future copy must not repeat the claim.)
- Requires the user's machine to have Node ≥22, ffmpeg, and a local Obsidian install; capture is page-only (no full desktop capture) by design.
- TypeScript-only scripting: no YAML script format (YAML is used only for vault config).
- ffmpeg and Obsidian are hard prerequisites surfaced by `doctor`, not bundled.

**Open / undecided product facts:** npm publication timing; multi-window Obsidian demos; mobile recording (low priority); whether/when to generalize beyond Obsidian to arbitrary Electron apps (v1.0 directional).

## Brand Commitments

- Name: **obsidian-demo-recorder** (unscoped npm-style name; CLI binary `obsidian-demo-recorder`).
- License: MIT. Fully open source, no SaaS component, community-driven (PRD open question on pricing resolved as "none").
- Existing docs tagline: "Script. Record. Share." Hero text: "Demo Recorder for Obsidian."
- Voice implied by existing copy: direct, developer-to-developer, concrete about mechanisms (no hype words, no superlatives).
- Author/maintainer: Stephen Cross.

## Evidence on Hand

- `PRD.md` — full product spec: problem, users, feature tables, competitive landscape, architecture, roadmap (v0.1 shipped, v0.2 mostly shipped).
- `README.md` + `docs/` — VitePress documentation site with getting-started, scripting reference, action reference, vault guides, examples, troubleshooting.
- `examples/` — 9+ runnable demo scripts (`hello-world`, demos 01–09, macros, YAML config, plugin showcase).
- `output/hello-world/` — a recorded MP4 artifact proving the pipeline end-to-end.
- `tests/` — unit tests across CLI, runner, cursor, overlay, vault, harness.

**Absences future work must not fabricate:** no npm download/publication stats, no user testimonials, no case studies, no press, no published benchmark numbers, no pricing. No published showcase reel of recorded demos beyond local `output/`.

## Product Principles

1. **Scripts are the source of truth.** A demo is a diffable, reviewable, re-runnable artifact — never a one-shot capture. If a feature change requires re-recording from scratch instead of editing a script, the product has failed.
2. **Determinism over convenience.** Idempotent vaults, isolated `--user-data-dir` runs, exact frame timing, and stable selector constants mean the same script yields the same video every time. Flakiness is a bug, not a tradeoff.
3. **Fail fast, explain plainly.** Pre-flight checks (`doctor`, `validate`) and error messages name the exact missing prerequisite and the command that fixes it; partial output is preserved when a run dies mid-recording.
4. **Zero permissions, zero accounts.** CDP capture needs no OS screen-recording grants; the tool needs no API keys or sign-in. If a future feature would introduce either, it must justify breaking this.
5. **Obsidian-native first.** Prefer driving Obsidian's real UI and APIs over brittle generic automation; keep selector knowledge centralized so Obsidian updates propagate to every script at once.
