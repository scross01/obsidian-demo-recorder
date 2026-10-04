# Obsidian Reference

Common CSS selectors, commands, and API patterns for scripting Obsidian demos.

## CSS Selectors

### Editor

| Selector | Description |
|----------|-------------|
| `.cm-editor` | CodeMirror 6 editor container |
| `.cm-content` | Editable content area |
| `.cm-line` | Individual line in the editor |
| `.markdown-source-view` | Source mode view |
| `.markdown-preview-view` | Preview/reading mode view |
| `.markdown-preview-section` | Scrollable preview content area |

### Workspace

| Selector | Description |
|----------|-------------|
| `.workspace` | Main workspace container |
| `.workspace-leaf` | A single leaf (pane) |
| `.workspace-leaf.mod-active` | Currently active leaf |
| `.workspace-split` | Split container |
| `.workspace-split.mod-left-split` | Left sidebar |
| `.workspace-split.mod-right-split` | Right sidebar |
| `.workspace-tabs` | Tab container |
| `.workspace-tab-header` | Individual tab header |
| `.workspace-ribbon` | Ribbon bar (left edge icons) |
| `.workspace-status-left` | Left side of status bar |
| `.workspace-status-right` | Right side of status bar |

### Modals & Overlays

| Selector | Description |
|----------|-------------|
| `.modal` | Modal dialog container |
| `.modal-content` | Modal content area |
| `.modal-button-container` | Modal button row |
| `.modal-close-button` | Close button (X) |
| `.suggestion-container` | Command palette / suggestion popup |
| `.suggestion` | Individual suggestion item |
| `.suggestion-item` | Suggestion item content |
| `.prompt` | Prompt input field |

### File Explorer

| Selector | Description |
|----------|-------------|
| `.file-explorer` | File explorer panel container |
| `.tree-container` | File tree wrapper |
| `.nav-folder` | Folder item |
| `.nav-folder-title` | Folder name |
| `.nav-folder-children` | Folder children container |
| `.nav-file` | File item |
| `.nav-file-title` | File name container |
| `.nav-file-title-content` | File name text |
| `.nav-file-tag` | File tag badge |
| `.tree-item` | Generic tree item (used in various panels) |
| `.tree-item-title` | Tree item name |
| `.tree-item-icon` | Tree item icon |
| `.tree-item-self` | Clickable area of tree item |

### Search

| Selector | Description |
|----------|-------------|
| `.search-input-container` | Search input wrapper |
| `.search-input` | Search text input |
| `.search-results-container` | Search results list |
| `.search-result-file` | Individual search result |

### Sidebar Panels

| Selector | Description |
|----------|-------------|
| `.view-header` | Panel header |
| `.view-header-title` | Panel title text |
| `.view-content` | Panel content area |
| `.backlink-pane` | Backlinks panel |
| `.outline-pane` | Outline panel |

### Callouts & Content

| Selector | Description |
|----------|-------------|
| `.callout` | Callout block |
| `.callout-title` | Callout title |
| `.internal-link` | Wiki-style `[[link]]` |
| `.tag` | `#tag` element |
| `.task-list-item` | Task list item (checkbox) |
| `.task-list-item-checkbox` | Task checkbox |

## Built-in Commands

Common Obsidian command IDs for use with the `command` action.

### Navigation

| Command ID | Description |
|------------|-------------|
| `app:go-back` | Navigate back |
| `app:go-forward` | Navigate forward |
| `editor:focus` | Focus the active editor |

### View Toggle

| Command ID | Description |
|------------|-------------|
| `markdown:toggle-preview` | Toggle reading/preview mode (current builds) |
| `editor:toggle-preview` | Toggle reading/preview mode (older builds) |
| `editor:toggle-source` | Toggle source mode |

### Panels

| Command ID | Description |
|------------|-------------|
| `command-palette:open` | Open command palette |
| `switcher:open` | Open quick switcher |
| `graph:open` | Open graph view |
| `file-explorer:open` | Open file explorer |
| `global-search:open` | Open search |
| `tag-pane:open` | Open tag pane |
| `outline:open` | Open outline |
| `backlink:open` | Open backlinks |
| `bookmarks:open` | Open bookmarks |

### Editor

| Command ID | Description |
|------------|-------------|
| `editor:toggle-bold` | Toggle bold |
| `editor:toggle-italics` | Toggle italics |
| `editor:toggle-checklist-status` | Toggle checkbox |
| `editor:set-heading-1` | Set heading level 1 |
| `editor:set-heading-2` | Set heading level 2 |
| `editor:set-heading-3` | Set heading level 3 |
| `editor:insert-link` | Insert link |
| `editor:insert-tag` | Insert tag |

### File Operations

| Command ID | Description |
|------------|-------------|
| `file-explorer:new-file` | Create new file |
| `file-explorer:new-folder` | Create new folder |
| `file-explorer:rename` | Rename current file |
| `file-explorer:delete` | Delete current file |

## Obsidian API via evaluate()

Access the Obsidian API through `window.app` in `evaluate()` actions.

### Vault Operations

```typescript
// List all files
window.app.vault.getFiles()

// Read a file
const file = window.app.vault.getFiles().find(f => f.basename === 'My Note');
const content = await window.app.vault.read(file);

// Create a file
await window.app.vault.create('New Note.md', '# Hello');

// Modify a file
const file = window.app.vault.getFiles().find(f => f.basename === 'My Note');
await window.app.vault.modify(file, '# Updated Content');

// Delete a file
const file = window.app.vault.getFiles().find(f => f.basename === 'Old Note');
await window.app.vault.delete(file);
```

### Workspace Operations

```typescript
// Get active file
window.app.workspace.getActiveFile();

// Open a file
const file = window.app.vault.getFiles().find(f => f.basename === 'My Note');
const leaf = window.app.workspace.getLeaf(false);
await leaf.openFile(file);

// Split the current view
const leaf = window.app.workspace.getLeaf('split');

// Close a leaf
await leaf.detach();

// Toggle sidebar
window.app.workspace.leftSplit.toggle();
window.app.workspace.rightSplit.toggle();
```

### Opening files in different modes

```typescript
// Open in current leaf
const leaf = app.workspace.getLeaf(false);
await leaf.openFile(file);

// Open in new tab
const newLeaf = app.workspace.getLeaf('tab');
await newLeaf.openFile(file);

// Open in split pane
const splitLeaf = app.workspace.getLeaf('split');
await splitLeaf.openFile(file);

// Get all leaves of a type
const fileLeaves = app.workspace.getLeavesOfType('file');
const searchLeaves = app.workspace.getLeavesOfType('search');
const pluginLeaves = app.workspace.getLeavesOfType('my-plugin-view');

// Activate specific leaf
app.workspace.revealLeaf(leaf);
```

### Workspace events

```typescript
app.workspace.on('file-open', (file) => { /* file opened */ });
app.workspace.on('active-leaf-change', (leaf) => { /* leaf changed */ });
app.workspace.on('layout-change', () => { /* layout changed */ });
app.workspace.on('layout-ready', () => { /* layout ready — safe to interact */ });
```

### Commands

```typescript
// Execute a command
window.app.commands.executeCommandById('markdown:toggle-preview');

// List all commands
window.app.commands.commands;
```

### Settings

```typescript
// Read a setting
window.app.vault.getConfig('readableLineLength');

// Write a setting (use with caution)
window.app.vault.setConfig('readableLineLength', true);
```

### Metadata cache

```typescript
// Get cache for a file (frontmatter, headings, tags, links)
const file = app.vault.getFiles().find(f => f.basename === 'My Note');
const cache = app.metadataCache.getFileCache(file);

cache.frontmatter          // Frontmatter object
cache.headings             // Array of headings
cache.tags                 // Array of tags
cache.links                // Array of internal links
cache.embeds               // Array of embedded content
cache.properties           // Properties (Obsidian 1.4+)

// Get all tags in the vault
const allTags = app.metadataCache.getTags();  // Map<string, number>

// Get backlinks for a file
const backlinks = app.fileManager.getBacklinksForFile(file);
```

### File manager

```typescript
// Generate a markdown link
const link = app.fileManager.generateMarkdownLink(file, 'source-file.md');

// Process frontmatter
app.fileManager.processFrontMatter(file, (fm) => {
  fm['status'] = 'done';
});
```

### Plugin Access

```typescript
// Check if a plugin is loaded
const plugin = window.app.plugins.plugins['my-plugin-id'];

// Access plugin settings
const settings = plugin?.settings;

// Enable/disable a plugin
window.app.plugins.enablePlugin('my-plugin-id');
window.app.plugins.disablePlugin('my-plugin-id');
```

### Plugin views

Plugins register custom views with a unique view type string. Access them via:

```typescript
// Get all leaves showing a plugin's view
const leaves = app.workspace.getLeavesOfType('my-plugin-view-type');

// Access the view instance
if (leaves.length > 0) {
  const view = leaves[0].view;
  // Call view methods
}

// Open a plugin view in the right sidebar
const rightLeaf = app.workspace.getRightLeaf(false);
await rightLeaf.setViewState({
  type: 'my-plugin-view-type',
  active: true,
});
```

**Built-in view type strings:**

| View Type | Description |
|-----------|-------------|
| `file` | Standard file editor |
| `search` | Search panel |
| `tag` | Tags panel |
| `backlink` | Backlinks panel |
| `outgoing-link` | Outgoing links |
| `outline` | Outline panel |
| `file-explorer` | File explorer |
| `bookmarks` | Bookmarks panel |
| `graph` | Graph view |
| `canvas` | Canvas view |
| `localgraph` | Local graph |

## Common Patterns

### Pattern: Open file and show plugin panel

```typescript
actions: [
  { type: 'open-and-focus', name: 'My Note' },
  { type: 'open-panel', panel: 'backlinks' },
  { type: 'wait', ms: 500 },
]
```

### Pattern: Type in editor, then switch to preview

```typescript
actions: [
  { type: 'open-and-focus', name: 'My Note' },
  { type: 'type', text: '# Hello World\n\nSome content here.', delay: 30 },
  { type: 'toggle-view', mode: 'preview' },
  { type: 'wait', ms: 1000 },
]
```

### Pattern: Show command palette and search

```typescript
actions: [
  { type: 'open-command-palette' },
  { type: 'type', text: 'dataview', delay: 50 },
  { type: 'wait', ms: 500 },
  { type: 'press', key: 'Escape' },
]
```

### Pattern: Navigate file explorer

```typescript
actions: [
  { type: 'click', selector: '.file-explorer' },
  { type: 'wait', ms: 300 },
  { type: 'click', selector: '.tree-item-title', offset: { x: 50, y: 10 } },
]
```
