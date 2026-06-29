import { describe, it, expect, vi, beforeEach } from 'vitest';

function mockPage() {
  return {
    evaluate: vi.fn().mockResolvedValue(null),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
    keyboard: { type: vi.fn(), press: vi.fn() },
    mouse: { click: vi.fn(), move: vi.fn() },
    locator: vi.fn().mockReturnValue({
      first: vi.fn().mockReturnValue({
        click: vi.fn().mockResolvedValue(undefined),
        evaluate: vi.fn().mockResolvedValue(null),
        scrollIntoViewIfNeeded: vi.fn().mockResolvedValue(undefined),
        fill: vi.fn().mockResolvedValue(undefined),
        selectOption: vi.fn().mockResolvedValue(undefined),
        dragTo: vi.fn().mockResolvedValue(undefined),
        isVisible: vi.fn().mockResolvedValue(true),
      }),
      evaluate: vi.fn().mockResolvedValue(null),
      dragTo: vi.fn().mockResolvedValue(undefined),
    }),
    waitForSelector: vi.fn().mockResolvedValue(null),
    waitForFunction: vi.fn().mockResolvedValue(null),
    screenshot: vi.fn().mockResolvedValue(undefined),
  };
}

describe('Card customization', () => {
  let page: any;
  let runner: any;

  beforeEach(async () => {
    page = mockPage();
    const { SceneRunner } = await import('../src/runner.js');
    runner = new SceneRunner(page, { showOverlays: false });
  });

  it('displayTitleCard uses Obsidian CSS vars when not specified', async () => {
    await runner.displayTitleCard({ text: 'Hello' });
    const args = page.evaluate.mock.calls[0][1];
    // When no overrides are provided, undefined is passed so the browser reads CSS vars
    expect(args.bg).toBeUndefined();
    expect(args.color).toBeUndefined();
    expect(args.accent).toBeUndefined();
    expect(args.fontSize).toBe(48);
    expect(args.fontFamily).toBeUndefined();
  });

  it('displayTitleCard uses custom background', async () => {
    await runner.displayTitleCard({ text: 'X', background: '#000' });
    const args = page.evaluate.mock.calls[0][1];
    expect(args.bg).toBe('#000');
  });

  it('displayTitleCard uses custom color', async () => {
    await runner.displayTitleCard({ text: 'X', color: '#fff' });
    const args = page.evaluate.mock.calls[0][1];
    expect(args.color).toBe('#fff');
  });

  it('displayTitleCard uses custom accentColor', async () => {
    await runner.displayTitleCard({ text: 'X', accentColor: '#f00' });
    const args = page.evaluate.mock.calls[0][1];
    expect(args.accent).toBe('#f00');
  });

  it('displayTitleCard uses custom fontSize', async () => {
    await runner.displayTitleCard({ text: 'X', fontSize: 64 });
    const args = page.evaluate.mock.calls[0][1];
    expect(args.fontSize).toBe(64);
  });

  it('displayTitleCard uses custom fontFamily', async () => {
    await runner.displayTitleCard({ text: 'X', fontFamily: 'Georgia, serif' });
    const args = page.evaluate.mock.calls[0][1];
    expect(args.fontFamily).toBe('Georgia, serif');
  });

  it('showEndCard uses custom options', async () => {
    await runner.showEndCard({ text: 'End', background: '#222', color: '#eee' });
    const args = page.evaluate.mock.calls[0][1];
    expect(args.bg).toBe('#222');
    expect(args.color).toBe('#eee');
  });

  it('CardConfig is accepted via defineScript', async () => {
    const { defineScript } = await import('../src/types.js');
    const script = defineScript({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 1024,
      height: 640,
      fps: 30,
      titleCard: {
        text: 'Title',
        background: '#1e1e2e',
        color: '#cdd6f4',
        accentColor: '#cba6f7',
        fontSize: 48,
        fontFamily: 'sans-serif',
      },
      endCard: { text: 'End', background: '#111' },
      scenes: [{ id: 's1', name: 'S1', actions: [] }],
    });
    expect(script.titleCard?.background).toBe('#1e1e2e');
    expect(script.titleCard?.fontSize).toBe(48);
    expect(script.endCard?.background).toBe('#111');
  });
});
