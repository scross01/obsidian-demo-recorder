# Selector Constants

obsidian-demo-recorder provides a library of named CSS selectors for common Obsidian UI elements. These constants ensure your scripts work across Obsidian versions — when Obsidian updates its DOM, only the constants need to change.

## Usage

Import selectors from the package:

```typescript
import { defineScript, SELECTORS } from 'obsidian-demo-recorder';

export default defineScript({
  // ...
  scenes: [
    {
      id: 'demo',
      name: 'Use selectors',
      actions: [
        { type: 'click', selector: SELECTORS.EDITOR },
        { type: 'click', selector: SELECTORS.LEFT_SIDEBAR },
        { type: 'click', selector: SELECTORS.COMMAND_PALETTE_INPUT },
      ],
    },
  ],
});
```

## Available Selectors

### Editor

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.EDITOR` | `.cm-editor` | CodeMirror 6 editor root |
| `SELECTORS.EDITOR_CONTENT` | `.cm-content` | Editable content area |
| `SELECTORS.EDITOR_LINE` | `.cm-line` | Individual line |
| `SELECTORS.SOURCE_VIEW` | `.markdown-source-view` | Source mode view |
| `SELECTORS.PREVIEW_VIEW` | `.markdown-preview-view` | Preview mode view |
| `SELECTORS.PREVIEW_SECTION` | `.markdown-preview-section` | Scrollable preview content |

### Workspace

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.WORKSPACE` | `.workspace` | Main workspace |
| `SELECTORS.ACTIVE_LEAF` | `.workspace-leaf.mod-active` | Active leaf |
| `SELECTORS.LEFT_SIDEBAR` | `.workspace-split.mod-left-split` | Left sidebar |
| `SELECTORS.RIGHT_SIDEBAR` | `.workspace-split.mod-right-split` | Right sidebar |
| `SELECTORS.RIBBON` | `.workspace-ribbon` | Ribbon bar |
| `SELECTORS.TABS` | `.workspace-tabs` | Tab container |
| `SELECTORS.TAB_HEADER` | `.workspace-tab-header` | Individual tab |

### Modals

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.MODAL` | `.modal` | Modal dialog |
| `SELECTORS.MODAL_CONTENT` | `.modal-content` | Modal content |
| `SELECTORS.MODAL_CLOSE` | `.modal-close-button` | Close button |
| `SELECTORS.SUGGESTION_CONTAINER` | `.suggestion-container` | Suggestion popup |
| `SELECTORS.SUGGESTION` | `.suggestion` | Individual suggestion |
| `SELECTORS.COMMAND_PALETTE_INPUT` | `.prompt-input` | Command palette input |

### File Explorer

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.FILE_EXPLORER` | `.file-explorer` | File explorer panel |
| `SELECTORS.NAV_FILE` | `.nav-file` | File item |
| `SELECTORS.NAV_FILE_TITLE` | `.nav-file-title-content` | File name text |
| `SELECTORS.NAV_FOLDER` | `.nav-folder` | Folder item |

### Search

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.SEARCH_INPUT` | `.search-input` | Search input field |
| `SELECTORS.SEARCH_RESULTS` | `.search-results-container` | Results container |

### Content

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.CALLOUT` | `.callout` | Callout block |
| `SELECTORS.TASK_CHECKBOX` | `.task-list-item-checkbox` | Task checkbox |
| `SELECTORS.INTERNAL_LINK` | `.internal-link` | Wiki-style link |
| `SELECTORS.TAG` | `.tag` | Tag element |

## Why use constants?

1. **Version resilience** — When Obsidian updates its DOM, only the constants file changes. Your scripts don't break.
2. **IDE autocompletion** — `SELECTORS.` triggers autocomplete in your editor.
3. **Self-documenting** — `SELECTORS.EDITOR` is clearer than `.cm-editor` in a script.
4. **Consistent** — All scripts use the same selectors, reducing subtle differences.

## Using raw selectors

You can still use raw CSS selectors in any action:

```typescript
{ type: 'click', selector: '.my-custom-plugin-element' }
```

Constants are optional — they're a convenience, not a requirement.
