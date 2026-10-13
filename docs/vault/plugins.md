# Plugins

Configure community plugins and core plugins for your recording.

## Community plugins

List community plugins in the `setup` block of your script. A plain string resolves the plugin by **ID or display name** (case-insensitive) in Obsidian's community plugin index and installs it directly from its GitHub release **during vault setup — before Obsidian launches**.

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  // ...
  setup: {
    // id OR display name, case-insensitive — 'dataview' and 'Dataview' both work
    plugins: ['dataview', 'Templater', 'calendar'],
    pluginSettings: {
      dataview: {
        enableDataviewJs: true,
        enableInlineDataview: true,
      },
      templater: {
        folder: 'Templates',
        templates_folder: 'Templates',
      },
    },
  },
});
```

If nothing matches by id or name, the run fails immediately with the plugin id it could not resolve.

::: tip
Find a plugin's ID by looking at its GitHub repository URL:  
`github.com/username/obsidian-plugin-name` → ID is `obsidian-plugin-name`
:::

## How plugin installation works

When plugins are listed in `setup.plugins`, the tool — during vault setup, before the recording exists:

1. Fetches Obsidian's curated community plugin index (`community-plugins.json`)
2. Resolves each entry by ID or display name (case-insensitive)
3. Downloads `main.js` + `manifest.json` (and `styles.css` when the release ships one) from the plugin's latest GitHub release
4. Stages them in the vault's `.obsidian/plugins/<id>/` and registers the plugin in `community-plugins.json`
5. Post-launch, verifies every registered plugin actually loaded (with one runtime fallback for the Obsidian 1.13+ enable gate), then applies any `pluginSettings`

Because installs happen at setup time, nothing about plugin installation ever appears in the recording.

An internet connection is required before recording starts. The `--plugin-timeout` option controls the per-download timeout (default: 30s).

Downloaded release assets are cached under `~/.cache/obsidian-demo-recorder/` (`ODR_CACHE_DIR` overrides), so repeat recordings stage the same release without re-downloading its bytes. The **latest** release itself is still checked on every run — a small JSON, the source of truth for what “latest” means — only the expensive asset bytes are reused from disk. Manage the store with [`odr cache`](/cli/index#cache) (`list` / `fetch` / `update` / `remove`).

## Staged but disabled

An object entry with `enabled: false` stages the plugin files **without registering** them — the plugin starts disabled, and you can enable it mid-run with the `toggle-plugin` action:

```typescript
setup: {
  plugins: [{ id: 'dataview', enabled: false }],
},
```

Disabled entries are excluded from the post-launch load verification.

## Pinning a version

A community entry can pin a specific GitHub release instead of tracking latest:

```typescript
setup: {
  plugins: [
    'dataview',                             // latest (string, unchanged)
    { id: 'dataview', version: '0.5.59' }, // pinned to that release tag
    { id: 'templater', enabled: false, version: '2.9.3' },
  ],
},
```

The pin value is the **release tag** as published on the plugin's GitHub releases page — not a semver range. Tags are tried as typed, then `v`-prefixed, then `v`-stripped (the community is mixed: most repos tag bare semver like `0.5.59`, a few older ones use `v`-prefixed); no match fails loud listing the spellings tried.

`sourceDir` and `version` cannot be combined — a local build *is* its version; the contradiction fails loud before the recording starts.

Multiple versions coexist in the [asset cache](/cli/index#cache) (`~/.cache/obsidian-demo-recorder/plugins/<id>/<tag>/`): pinning one version never evicts another, or latest. `odr cache list` shows what is stored, `odr cache update` moves only `latest` entries forward, and `odr cache remove <kind> <id> --version <tag>` prunes one tag.

## Plugin from local build

For testing your own plugin during development, use a `{ id, sourceDir }` entry (or the `--plugin-path` CLI option):

```typescript
setup: {
  // object entries copy a LOCAL build folder pre-launch
  plugins: [{ id: 'my-plugin', sourceDir: './my-plugin/dist' }],
},
```

```bash
# --plugin-path is equivalent for a single plugin
obsidian-demo-recorder record demo.ts --plugin-path ./my-plugin/dist
```

The folder must contain `main.js` + `manifest.json`, and when the manifest declares an `id` it must equal the entry's `id` — Obsidian keys plugins by folder name and silently refuses a mismatch, so the tool fails loud instead. Local entries can also use `enabled: false`.

You can combine `--plugin-path` with `setup.plugins` — both install at vault setup, before launch.

## Core plugins

Obsidian core plugins (backlinks, outline, etc.) are controlled via `corePlugins` — a flat `Record<string, boolean>` where `true` enables and `false` disables. Plugins not listed default to enabled (Obsidian's own behavior).

You can set `corePlugins` either in the top-level script or in `setup` (setup takes precedence):

```typescript
// Top-level (simpler)
corePlugins: {
  backlinks: false,
  outline: false,
},

// Or in setup (merged with top-level)
setup: {
  corePlugins: {
    backlinks: false,
    outline: false,
  },
},
```

Only disabled plugins need to be listed. The sync plugin is always disabled by default to prevent login prompts during recording.

See [Themes & Settings](/vault/themes) for the full settings reference.
