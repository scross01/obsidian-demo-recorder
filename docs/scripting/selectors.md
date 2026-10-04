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
| `SELECTORS.ACTIVE_EDITOR` | `.workspace-leaf.mod-active .cm-editor` | Active leaf's editor |
| `SELECTORS.MARKDOWN_VIEW` | `.markdown-source-view .cm-editor` | Markdown source editor |
| `SELECTORS.SOURCE_VIEW` | `.markdown-source-view` | Source mode view |
| `SELECTORS.PREVIEW_VIEW` | `.markdown-preview-view` | Preview mode view |
| `SELECTORS.PREVIEW_SECTION` | `.markdown-preview-section` | Scrollable preview content |

### Workspace

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.WORKSPACE` | `.workspace` | Main workspace |
| `SELECTORS.WORKSPACE_LEAF` | `.workspace-leaf` | Any leaf |
| `SELECTORS.ACTIVE_LEAF` | `.workspace-leaf.mod-active` | Active leaf |
| `SELECTORS.WORKSPACE_SPLIT` | `.workspace-split` | Any split container |
| `SELECTORS.LEFT_SIDEBAR` | `.workspace-split.mod-left-split` | Left sidebar |
| `SELECTORS.RIGHT_SIDEBAR` | `.workspace-split.mod-right-split` | Right sidebar |
| `SELECTORS.RIBBON` | `.workspace-ribbon` | Ribbon bar |
| `SELECTORS.TITLEBAR` | `.workspace-tabs` | Tab bar area |
| `SELECTORS.TABS` | `.workspace-tabs` | Tab container |
| `SELECTORS.TAB_HEADER` | `.workspace-tab-header` | Individual tab |
| `SELECTORS.TAB_HEADER_ACTIVE` | `.workspace-tab-header.is-active` | Active tab |
| `SELECTORS.STATUS_BAR` | `.status-bar` | Status bar |

### Sidebar

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.SIDEBAR_HEADER` | `.workspace-leaf.mod-left-split .workspace-leaf-header` | Left sidebar header |
| `SELECTORS.SIDEBAR_CONTENT` | `.workspace-leaf.mod-left-split .workspace-leaf-content` | Left sidebar content |

### Modals & Prompts

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.MODAL` | `.modal` | Modal dialog |
| `SELECTORS.MODAL_CONTENT` | `.modal-content` | Modal content |
| `SELECTORS.MODAL_CLOSE` | `.modal-close-button` | Close button |
| `SELECTORS.MODAL_BUTTON` | `.modal-button-container button` | Modal action button |
| `SELECTORS.SUGGESTION_CONTAINER` | `.suggestion-container` | Suggestion popup |
| `SELECTORS.SUGGESTION` | `.suggestion` | Individual suggestion |
| `SELECTORS.COMMAND_PALETTE` | `.prompt` | Command palette container |
| `SELECTORS.COMMAND_PALETTE_INPUT` | `.prompt-input` | Command palette input |
| `SELECTORS.PROMPT_INPUT` | `.prompt-input` | Prompt input (alias) |

### File Explorer

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.FILE_EXPLORER` | `.file-explorer` | File explorer panel |
| `SELECTORS.NAV_FILE` | `.nav-file` | File item |
| `SELECTORS.NAV_FILE_TITLE` | `.nav-file-title-content` | File name text |
| `SELECTORS.NAV_FOLDER` | `.nav-folder` | Folder item |
| `SELECTORS.NAV_FOLDER_TITLE` | `.nav-folder-title` | Folder name text |
| `SELECTORS.TREE_ITEM` | `.tree-item` | Generic tree item |
| `SELECTORS.TREE_ITEM_TITLE` | `.tree-item-title` | Tree item label |

### Search

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.SEARCH_INPUT` | `.document-search-container input` | Search input field |
| `SELECTORS.SEARCH_INPUT_ALT` | `.search-input` | Search input (alternative) |
| `SELECTORS.SEARCH_RESULTS` | `.search-results-container` | Results container |

### Settings & Panels

| Constant | CSS Selector | Description |
|----------|-------------|-------------|
| `SELECTORS.SETTINGS_NAV` | `.vertical-tab-nav-item` | Settings nav item |
| `SELECTORS.SETTINGS_CONTENT` | `.vertical-tab-content` | Settings content |
| `SELECTORS.VIEW_HEADER` | `.view-header` | View header |
| `SELECTORS.VIEW_CONTENT` | `.view-content` | View content |
| `SELECTORS.OUTLINE` | `.outline` | Outline panel |
| `SELECTORS.BACKLINK_PANEL` | `.backlink-pane` | Backlinks panel |
| `SELECTORS.GRAPH_VIEW` | `.graph-view` | Graph view |
| `SELECTORS.CANVAS` | `.canvas-wrapper` | Canvas view |

### Content Elements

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

### Reading mode: hidden duplicates are skipped automatically

When a note is in reading mode, Obsidian keeps the hidden source-view container
mounted, and it renders its own zero-size copies of callouts, tables, and
checkboxes. Every selector-based action — clicks, hovers, `fill`, `select`,
`scroll`, `scroll-to`, `drag`, and `screenshot` clips — skips those invisible
matches and takes the first **visible** one, so plain selectors are safe:

```typescript
// resolves the rendered table in the reading view, not the hidden duplicate
{ type: 'hover', selector: 'table' }
```

Scope only when you mean *one of several visible matches* — two same-named
controls in different panes, for example:

```typescript
{ type: 'hover', selector: '.markdown-reading-view table' }
```

This rule is the same one `wait-for` uses, which is why
`SELECTORS.PREVIEW_VIEW` waits correctly on its own.
