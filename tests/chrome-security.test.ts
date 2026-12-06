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

  // Plan 055: `step`/`total` render a leading progress chip. It must be
  // additive — omitting them has to leave the DOM byte-identical, because every
  // existing script relies on that.
  it('no step chip unless step is given', async () => {
    const ov = await show('Ctrl+S');
    // Only key chips and '+' separators are elements; plain copy is text nodes.
    expect(Array.from(ov.querySelectorAll('span')).map((s) => s.textContent)).toEqual([
      'Ctrl',
      '+',
    ]);
    expect(ov.textContent).toBe('Ctrl+S');
  });

  it('renders a "3 / 7" progress chip ahead of the text', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page as unknown as Page, 'Save', 500, 3, 7);
    const { fn, args } = lastFn(page);
    fn(args);
    const ov = document.getElementById('odr-overlay')!;
    const spans = Array.from(ov.querySelectorAll('span'));
    expect(spans[0].textContent).toBe('3 / 7');
    expect(ov.textContent).toContain('Save');
    // Two-Line Rule: the chip is a chip, so it reuses the 16px chip size.
    expect(flat(spans[0])).toContain('font-size:16px');
  });

  it('renders a bare "3" when total is omitted', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page as unknown as Page, 'Save', 500, 3);
    const { fn, args } = lastFn(page);
    fn(args);
    const ov = document.getElementById('odr-overlay')!;
    expect(Array.from(ov.querySelectorAll('span'))[0].textContent).toBe('3');
  });

  it('the step chip is text, not HTML', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page as unknown as Page, '<b>x</b>', 500, 1, 2);
    const { fn, args } = lastFn(page);
    fn(args);
    const ov = document.getElementById('odr-overlay')!;
    expect(ov.querySelector('b')).toBeNull();
    expect(ov.textContent).toContain('<b>x</b>');
  });

  // Plan 053 changed this assertion on purpose. The chip was a fixed
  // `rgba(255,255,255,0.2)` — white at 20% — which is invisible-as-a-chip on a
  // light vault once the `theme` action can flip the theme mid-run. It is now
  // derived from --text-normal so it always contrasts with the surface it sits
  // on. Geometry is unchanged and still pinned; the colour is now pinned to the
  // rule (variable-first, palette fallback) rather than to a literal.
  // Plan 101: `style` is an author override applied via CSSOM. Omitted it
  // fires nothing, so existing scripts render byte-identically.
  it('styled overlay applies fontSize/color/background via CSSOM', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page as unknown as Page, 'Just type TODO', 500, undefined, undefined, {
      fontSize: 28,
      color: '#ffffff',
      background: '#7c3aed',
    });
    const { fn, args } = lastFn(page);
    fn(args);
    const ov = document.getElementById('odr-overlay')!;
    expect(ov.style.fontSize).toBe('28px');
    expect(ov.style.color).toMatch(/255,\s*255,\s*255|#ffffff|white/);
    expect(ov.style.background).toBeTruthy();
    expect(ov.style.background).toMatch(/124,\s*58,\s*237|#7c3aed/);
    expect(ov.textContent).toContain('Just type TODO');
  });

  it('omitted style renders byte-identically to the unstyled overlay', async () => {
    const ov = await show('Ctrl+S');
    expect(Array.from(ov.querySelectorAll('span')).map((s) => s.textContent)).toEqual([
      'Ctrl',
      '+',
    ]);
    expect(ov.textContent).toBe('Ctrl+S');
    // The override block fired no setProperty: no inline font-size on the
    // show element (the 18px default lives in injectOverlay's cssText).
    expect(ov.style.fontSize).toBe('');
    expect(ov.style.background).toBe('');
  });

  it('style composes with the step chip (chips stay 16px while copy grows)', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page as unknown as Page, 'Save', 500, 3, 7, { fontSize: 28 });
    const { fn, args } = lastFn(page);
    fn(args);
    const ov = document.getElementById('odr-overlay')!;
    const spans = Array.from(ov.querySelectorAll('span'));
    expect(spans[0].textContent).toBe('3 / 7');
    // Two-Line Rule: the chip is a chip, so it keeps the 16px chip size.
    expect(flat(spans[0])).toContain('font-size:16px');
    expect(ov.style.fontSize).toBe('28px');
  });

  it('CSS breakout via style cannot escape its property', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page as unknown as Page, 'x', 500, undefined, undefined, {
      color: 'red;position:absolute;left:0',
      background: 'red;position:absolute',
    });
    const { fn, args } = lastFn(page);
    fn(args);
    const ov = document.getElementById('odr-overlay')!;
    // The invariant: position stays untouched regardless of what was supplied.
    // This test FAILS if the implementation interpolates into cssText.
    expect(ov.style.position).not.toBe('absolute');
  });

  it('XSS in text still renders as text when a style is present', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(
      page as unknown as Page,
      '<img src=x onerror=window.__pwned=1>',
      500,
      undefined,
      undefined,
      { fontSize: 28 },
    );
    const { fn, args } = lastFn(page);
    fn(args);
    const ov = document.getElementById('odr-overlay')!;
    expect(ov.querySelector('img')).toBeNull();
    expect(ov.textContent).toContain('<img src=x onerror=window.__pwned=1>');
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it('chips keep their geometry and derive colour from a theme variable', async () => {
    const ov = await show('Ctrl+S');
    const chip = Array.from(ov.querySelectorAll('span')).find((s) => s.textContent === 'Ctrl');
    expect(chip).toBeDefined();
    const style = flat(chip!);
    expect(style).toContain(
      'background:color-mix(insrgb,var(--text-normal,#dadada)20%,transparent)',
    );
    expect(style).not.toContain('rgba(255,255,255');
    expect(style).toContain('border-radius:4px');
    expect(style).toContain('padding:2px8px');
    expect(style).toContain('font-size:16px');
  });
});

describe('DESIGN.md conformance (OBS-02)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Plan 053 rewrote the overlay's material. It used to be a hardcoded dark
  // slab (`#fff` on `rgba(15,15,15,0.85)`) — a Glass Rule violation that was
  // invisible until `theme` made a light vault reachable mid-run. Now the chip
  // resolves from Obsidian variables with obsidian.md-palette fallbacks, so
  // this pins the RULE (variable-first + palette fallback) rather than a
  // literal, and still pins the geometry and translucency.
  it('overlay material resolves from theme variables with palette fallbacks', async () => {
    const page = mockPage();
    const { injectOverlay } = await import('../src/overlay.js');
    await injectOverlay(page as unknown as Page);
    const { fn, args } = lastFn(page);
    fn(args);

    const ov = document.getElementById('odr-overlay');
    expect(ov).not.toBeNull();
    const style = flat(ov!);
    // Variable-first, with obsidian.md fallbacks (#dadada, #1F1F1F, #333333).
    expect(style).toContain('color:var(--text-normal,#dadada)');
    expect(style).toContain(
      'background:color-mix(insrgb,var(--background-primary,#1F1F1F)88%,transparent)',
    );
    expect(style).toContain('border:1pxsolidvar(--background-modifier-border,#333333)');
    // The hardcoded dark slab must not come back.
    expect(style).not.toContain('rgba(15,15,15,0.85)');
    expect(style).not.toContain('color:#fff');
    // Unchanged geometry / font / lift.
    expect(style).toContain('font-family:var(--font-interface');
    expect(style).toContain('font-size:18px');
    expect(style).toContain('bottom:40px');
    expect(style).toContain('box-shadow:04px20pxrgba(0,0,0,0.4)');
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
