import { describe, it, expect } from 'vitest';
import { SELECTORS } from '../src/selectors.js';

describe('SELECTORS', () => {
  it('has editor selectors', () => {
    expect(SELECTORS.EDITOR).toBe('.cm-editor');
    expect(SELECTORS.ACTIVE_EDITOR).toBe('.workspace-leaf.mod-active .cm-editor');
  });

  it('has sidebar selectors', () => {
    expect(SELECTORS.LEFT_SIDEBAR).toBe('.workspace-split.mod-left-split');
    expect(SELECTORS.RIGHT_SIDEBAR).toBe('.workspace-split.mod-right-split');
    expect(SELECTORS.RIBBON).toBe('.workspace-ribbon');
  });

  it('has command palette selectors', () => {
    expect(SELECTORS.COMMAND_PALETTE).toBe('.prompt');
    expect(SELECTORS.COMMAND_PALETTE_INPUT).toBe('.prompt-input');
  });

  it('has modal selectors', () => {
    expect(SELECTORS.MODAL).toBe('.modal');
    expect(SELECTORS.MODAL_CLOSE).toBe('.modal-close-button');
  });

  it('has navigation selectors', () => {
    expect(SELECTORS.NAV_FILE).toBe('.nav-file');
    expect(SELECTORS.NAV_FOLDER).toBe('.nav-folder');
  });

  it('has view selectors', () => {
    expect(SELECTORS.VIEW_HEADER).toBe('.view-header');
    expect(SELECTORS.VIEW_CONTENT).toBe('.view-content');
  });

  it('has workspace selectors', () => {
    expect(SELECTORS.WORKSPACE_LEAF).toBe('.workspace-leaf');
    expect(SELECTORS.WORKSPACE_SPLIT).toBe('.workspace-split');
  });

  it('has special panel selectors', () => {
    expect(SELECTORS.BACKLINK_PANEL).toBe('.backlink-pane');
    expect(SELECTORS.GRAPH_VIEW).toBe('.graph-view');
    expect(SELECTORS.CANVAS).toBe('.canvas-wrapper');
  });

  it('is frozen', () => {
    expect(Object.isFrozen(SELECTORS)).toBe(true);
  });

  it('exports from index', async () => {
    const mod = await import('../src/index.js');
    expect(mod.SELECTORS).toBeDefined();
    expect(mod.SELECTORS.EDITOR).toBe('.cm-editor');
  });
});
