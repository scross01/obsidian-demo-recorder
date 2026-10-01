// @vitest-environment jsdom
// Chrome security (SEC-02/03) + DESIGN.md conformance (OBS-02).
// Executes the real page.evaluate callbacks against a jsdom DOM instead of
// only asserting the mock was called. jsdom CSSOM may normalize color
// formats, so style assertions compare whitespace-stripped strings.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Page } from 'playwright';

function mockPage() {
  return {
    evaluate: vi.fn().mockResolvedValue(null),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
  };
}

function lastFn(page: ReturnType<typeof mockPage>) {
  const call = page.evaluate.mock.calls[page.evaluate.mock.calls.length - 1];
  return { fn: call[0], args: call[1] };
}

function flat(el: Element | null): string {
  return (el?.getAttribute('style') ?? '').replace(/\s+/g, '');
}

describe('title card (SEC-02/03)', () => {
  let page: ReturnType<typeof mockPage>;

  beforeEach(() => {
    page = mockPage();
    document.body.innerHTML = '';
    delete (window as unknown as { __pwned?: number }).__pwned;
  });

  async function makeRunner() {
    const { SceneRunner } = await import('../src/runner.js');
    return new SceneRunner(page as unknown as Page, { showOverlays: false });
  }

  it('XSS: text/subtitle land as text, never as elements', async () => {
    const runner = await makeRunner();
    await runner.displayTitleCard({
      text: '<img src=x onerror="window.__pwned=1">',
      subtitle: '<svg onload="window.__pwned=2"></svg>',
      duration: 3,
    });
    const { fn, args } = lastFn(page);
    fn(args);

    const card = document.getElementById('odr-title-card');
    expect(card).not.toBeNull();
    expect(card!.querySelector('img')).toBeNull();
    expect(card!.querySelector('svg')).toBeNull();
    expect(card!.querySelector('h1')!.textContent).toBe('<img src=x onerror="window.__pwned=1">');
    expect(card!.querySelector('p')!.textContent).toBe('<svg onload="window.__pwned=2"></svg>');
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    card!.remove();
  });

  it('CSS breakout: injected background cannot escape its property', async () => {
    const runner = await makeRunner();
    await runner.displayTitleCard({ text: 'x', background: 'red;position:absolute;left:0' });
    const { fn, args } = lastFn(page);
    fn(args);

    const card = document.getElementById('odr-title-card');
    expect(card).not.toBeNull();
    // The invariant: position stays fixed regardless of what was supplied.
    expect(card!.style.position).toBe('fixed');
    card!.remove();
  });

  it('benign parity: defaults resolve to Obsidian var() on the rendered card (Glass Rule)', async () => {
    const runner = await makeRunner();
    await runner.displayTitleCard({ text: 'Hello' });
    const { fn, args } = lastFn(page);
    // Defaults are applied inside the callback from unmapped undefined values.
    expect(args.bg).toBeUndefined();
    expect(args.color).toBeUndefined();
    fn(args);

    const card = document.getElementById('odr-title-card');
    expect(card).not.toBeNull();
    expect(card!.style.background).toBe('var(--background-primary)');
    expect(card!.style.color).toBe('var(--text-normal)');
    expect(card!.style.fontFamily).toBe('var(--font-interface)');
    const h1 = card!.querySelector('h1')!;
    expect(h1.style.color).toBe('var(--text-accent)');
    expect(h1.style.fontSize).toBe('48px');
    expect(h1.style.fontWeight).toBe('700');
    card!.remove();
  });
});

describe('keyboard overlay (SEC-02/03)', () => {
  let page: ReturnType<typeof mockPage>;

  beforeEach(() => {
    page = mockPage();
    document.body.innerHTML = '<div id="odr-overlay"></div>';
    delete (window as unknown as { __pwned?: number }).__pwned;
  });

  async function show(text: string) {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page as unknown as Page, text, 500);
    const { fn, args } = lastFn(page);
    fn(args);
    return document.getElementById('odr-overlay')!;
  }

  it('XSS: HTML in text renders as text, chips still produced', async () => {
    const ov = await show('<img src=x onerror=window.__pwned=1> Ctrl+S');
    expect(ov.querySelector('img')).toBeNull();
    expect(ov.textContent).toContain('<img src=x onerror=window.__pwned=1>');
    const chipTexts = Array.from(ov.querySelectorAll('span')).map((s) => s.textContent);
    expect(chipTexts).toContain('Ctrl');
    expect(chipTexts).toContain('+');
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it('chips keep the exact legacy inline styles', async () => {
    const ov = await show('Ctrl+S');
    const chip = Array.from(ov.querySelectorAll('span')).find((s) => s.textContent === 'Ctrl');
    expect(chip).toBeDefined();
    const style = flat(chip!);
    expect(style).toContain('background:rgba(255,255,255,0.2)');
    expect(style).toContain('border-radius:4px');
    expect(style).toContain('padding:2px8px');
    expect(style).toContain('font-size:16px');
  });
});

describe('DESIGN.md conformance (OBS-02)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('overlay material and font follow the spec', async () => {
    const page = mockPage();
    const { injectOverlay } = await import('../src/overlay.js');
    await injectOverlay(page as unknown as Page);
    const { fn, args } = lastFn(page);
    fn(args);

    const ov = document.getElementById('odr-overlay');
    expect(ov).not.toBeNull();
    const style = flat(ov!);
    expect(style).toContain('background:rgba(15,15,15,0.85)');
    expect(style).toContain('font-family:var(--font-interface');
    // Old drift values must be gone
    expect(style).not.toContain('rgba(0,0,0,0.85)');
    ov!.remove();
  });

  it('ripple hues are the Two-Hue Feedback Rule values', async () => {
    const page = mockPage();
    const { showClickHighlight } = await import('../src/cursor.js');

    await showClickHighlight(page as unknown as Page, 10, 10, 'left');
    let { fn, args } = lastFn(page);
    fn(args);
    let html = document.body.innerHTML.replace(/\s+/g, '');
    expect(html).toContain('rgba(2,122,255,0.6)');
    expect(html).not.toContain('rgba(96,165,250,0.6)');
    document.body.innerHTML = '';

    await showClickHighlight(page as unknown as Page, 10, 10, 'right');
    ({ fn, args } = lastFn(page));
    fn(args);
    html = document.body.innerHTML.replace(/\s+/g, '');
    expect(html).toContain('rgba(68,207,110,0.6)');
    expect(html).not.toContain('rgba(74,222,128,0.6)');
    document.body.innerHTML = '';
  });
});
