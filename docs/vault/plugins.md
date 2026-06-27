# Plugins

Configure which community plugins are enabled and their settings.

## Enable plugins

```yaml
plugins:
  enabled:
    - dataview
    - templater
    - calendar
    -obsidian-tasks-plugin
```

Plugins are identified by their **directory name** (the ID shown in Obsidian's community plugin list).

::: tip
Find a plugin's ID by looking at its GitHub repository URL:  
`github.com/username/obsidian-plugin-name` → ID is `obsidian-plugin-name`
:::

## Plugin settings

Configure individual plugin settings:

```yaml
plugins:
  enabled:
    - dataview
    - templater
  settings:
    dataview:
      enableDataviewJs: true
      enableInlineDataview: true
      enableInlineDataviewJs: true
    templater:
      folder: Templates
      templates_folder: Templates
```

Settings are passed as-is to the plugin's `data.json`. The structure depends on each plugin — check the plugin's documentation for available settings.

## Plugin auto-install

When plugins are listed in the config, the tool automatically:

1. Downloads the latest release from GitHub (if not already present)
2. Installs `main.js`, `manifest.json`, and `styles.css` into the vault's `.obsidian/plugins/<id>/` directory
3. Enables the plugin via `community-plugins.json`

If a plugin can't be installed (no GitHub release, private repo), the tool will:

1. Check if the plugin is already installed in the vault
2. Skip installation if present
3. Fail with a clear error if not found

## Plugin from local build

For testing your own plugin during development:

```yaml
plugins:
  enabled:
    - my-plugin
  settings:
    my-plugin:
      showInSidebar: true
```

Then use the `--plugin-path` CLI option to install from your local build:

```bash
obsidian-demo-recorder record demo.ts --vault-config vault.yaml --plugin-path ./my-plugin/dist
```

This copies `main.js`, `manifest.json`, and `styles.css` from the specified directory.

## Core plugins

Obsidian core plugins (backlinks, outline, etc.) are controlled via Obsidian's `core-plugins.json`. Disable unwanted core plugins for a cleaner recording:

```yaml
settings:
  corePlugins:
    - file-explorer
    - global-search
    - switcher
    - graph
    # - backlines    # disabled
    # - outline      # disabled
```

See [Themes & Settings](/vault/themes) for the full settings reference.
