export const SELECTORS = Object.freeze({
  // Editor
  EDITOR: '.cm-editor',
  EDITOR_CONTENT: '.cm-content',
  EDITOR_LINE: '.cm-line',
  ACTIVE_EDITOR: '.workspace-leaf.mod-active .cm-editor',
  MARKDOWN_VIEW: '.markdown-source-view .cm-editor',
  SOURCE_VIEW: '.markdown-source-view',
  PREVIEW_VIEW: '.markdown-preview-view',
  PREVIEW_SECTION: '.markdown-preview-section',

  // Workspace
  WORKSPACE: '.workspace',
  WORKSPACE_LEAF: '.workspace-leaf',
  ACTIVE_LEAF: '.workspace-leaf.mod-active',
  WORKSPACE_SPLIT: '.workspace-split',
  LEFT_SIDEBAR: '.workspace-split.mod-left-split',
  RIGHT_SIDEBAR: '.workspace-split.mod-right-split',
  RIBBON: '.workspace-ribbon',
  TITLEBAR: '.workspace-tabs',
  TABS: '.workspace-tabs',
  TAB_HEADER: '.workspace-tab-header',
  TAB_HEADER_ACTIVE: '.workspace-tab-header.is-active',
  STATUS_BAR: '.status-bar',

  // Sidebar
  SIDEBAR_HEADER: '.workspace-leaf.mod-left-split .workspace-leaf-header',
  SIDEBAR_CONTENT: '.workspace-leaf.mod-left-split .workspace-leaf-content',

  // Modals & Prompts
  MODAL: '.modal',
  MODAL_CONTENT: '.modal-content',
  MODAL_CLOSE: '.modal-close-button',
  MODAL_BUTTON: '.modal-button-container button',
  SUGGESTION_CONTAINER: '.suggestion-container',
  SUGGESTION: '.suggestion',
  COMMAND_PALETTE: '.prompt',
  COMMAND_PALETTE_INPUT: '.prompt-input',
  PROMPT_INPUT: '.prompt-input',

  // File Explorer
  FILE_EXPLORER: '.file-explorer',
  NAV_FILE: '.nav-file',
  NAV_FILE_TITLE: '.nav-file-title-content',
  NAV_FOLDER: '.nav-folder',
  NAV_FOLDER_TITLE: '.nav-folder-title',
  TREE_ITEM: '.tree-item',
  TREE_ITEM_TITLE: '.tree-item-title',

  // Search
  SEARCH_INPUT: '.document-search-container input',
  SEARCH_INPUT_ALT: '.search-input',
  SEARCH_RESULTS: '.search-results-container',

  // Sidebar panels
  SETTINGS_NAV: '.vertical-tab-nav-item',
  SETTINGS_CONTENT: '.vertical-tab-content',
  VIEW_HEADER: '.view-header',
  VIEW_CONTENT: '.view-content',
  OUTLINE: '.outline',
  BACKLINK_PANEL: '.backlink-pane',
  GRAPH_VIEW: '.graph-view',
  CANVAS: '.canvas-wrapper',

  // Content elements
  CALLOUT: '.callout',
  TASK_CHECKBOX: '.task-list-item-checkbox',
  INTERNAL_LINK: '.internal-link',
  TAG: '.tag',
} as const);

export type SelectorKey = keyof typeof SELECTORS;
