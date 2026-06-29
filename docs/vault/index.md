# Vault Configuration

Demo Recorder for Obsidian needs a vault to record against. You have two options:

1. **Fresh vault** — define files, plugins, and settings in a vault config
2. **Existing vault** — point at your real vault (copied to a temp directory)

## Fresh vault (recommended)

Define your vault in a YAML config file:

```yaml
# vault.yaml
files:
  - path: Notes/My Note.md
    content: |
      # My Note

      TODO Write the quarterly report
      TODO Review pull requests

  - path: Projects/Active.md
    content: |
      # Active Projects

      TODO Prepare presentation

settings:
  readableLineLength: true
  spellcheck: false

corePlugins:
  sync: false
  backlinks: true
```

Record with:

```bash
obsidian-demo-recorder record demo.ts --vault-config vault.yaml
```

The tool creates a fresh vault before each recording. This ensures **idempotent output** — the same script produces the same video every time.

## Existing vault

Point at an existing vault directory:

```bash
obsidian-demo-recorder record demo.ts --vault ~/MyObsidianVault
```

The tool copies the vault to a temporary directory, so your original is never modified.

::: warning
Using an existing vault means your recording depends on the vault's current state. For repeatable output, prefer a fresh vault with a config file.
:::

## Vault config reference

| Field | Type | Description |
|-------|------|-------------|
| `files` | array | Files to create (see [Files & Content](/vault/files)) |
| `settings` | object | Obsidian core settings (see [Themes & Settings](/vault/themes)) |
| `corePlugins` | object | Core plugins to enable/disable (see [Plugins](/vault/plugins)) |

::: tip
Plugin installation is configured in the script's `setup` block (`setup.plugins`, `setup.themes`), not in the vault config file. This separation keeps vault configs focused on file structure and settings.
:::

## Pre-recording setup (in script)

You can also configure the vault **inside the script** using the `setup` block. This overrides the vault config:

```typescript
export default defineScript({
  id: 'my-demo',
  // ...

  setup: {
    vault: {
      files: [
        { path: 'Extra Note.md', content: '# Extra

TODO This file is added by setup' },
      ],
    },
    plugins: ['dataview'],
    themes: ['Minimal'],
    settings: {
      themeMode: 'dark',
      theme: 'Minimal',
      readableLineLength: true,
    },
  },

  scenes: [ /* ... */ ],
});
```

Setup order:
1. Vault config file is applied (if `--vault-config` specified)
2. Script `setup` block is applied (overrides vault config)
3. Obsidian launches with the fully configured vault
