# Plugins

Configure community plugins and core plugins for your recording.

## Community plugins

List community plugins in the `setup` block of your script. Plugins are installed automatically via Obsidian's built-in community plugin browser using Playwright UI automation.

```typescript
import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  // ...
  setup: {
    plugins: ['dataview', 'templater', 'calendar'],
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

Plugins are identified by their **directory name** (the ID shown in Obsidian's community plugin list).

::: tip
Find a plugin's ID by looking at its GitHub repository URL:  
`github.com/username/obsidian-plugin-name` → ID is `obsidian-plugin-name`
:::

## How plugin installation works

When plugins are listed in `setup.plugins`, the tool:

1. Opens Obsidian's **Settings → Community plugins** via Playwright
2. Enables community plugins if not already enabled
3. Opens the **Browse** tab and searches for each plugin by ID
4. Clicks **Install**, then **Enable** once installed
5. Applies any `pluginSettings` via Obsidian's plugin API after installation

This uses Obsidian's own UI — no GitHub API or external downloads needed. An internet connection is required before recording starts.

::: warning
Plugin installation happens during recording, which adds time to your script. Plan for ~5-10 seconds per plugin. The `--plugin-timeout` CLI option controls the per-plugin install timeout (default: 30s).
:::

If a plugin can't be found in the community plugin search, the tool will throw an error with the plugin ID.

## Plugin from local build

For testing your own plugin during development, use the `--plugin-path` CLI option:

```bash
obsidian-demo-recorder record demo.ts --plugin-path ./my-plugin/dist
```

This copies `main.js`, `manifest.json`, and `styles.css` from the specified directory into the vault's `.obsidian/plugins/<id>/` directory and enables it via `community-plugins.json`.

You can combine `--plugin-path` with `setup.plugins` — local plugins are installed first, then community plugins are installed via the UI.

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
