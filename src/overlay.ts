import { Page } from 'playwright';

/**
 * Keyboard-annotation overlay: one lifted chip, bottom-center.
 *
 * Theme-first (DESIGN.md's Glass Rule). The chip used to be a hardcoded dark
 * slab — `color: #fff` on `rgba(15,15,15,0.85)` — which was invisible as a
 * defect until the `theme` action (plan 053) made light→dark flips possible
 * mid-run: the chip stayed dark over a white vault, breaking the Glass Rule's
 * own wording ("if the vault's theme changes, the chrome changes with it").
 * Colours now resolve from Obsidian's variables with obsidian.md-palette
 * fallbacks, per the Fallback Rule.
 *
 * `color-mix(… , var(--x) N%, transparent)` keeps the translucency and the
 * backdrop blur that make it read as glass; a plain `var()` would go opaque.
 * Measured supported in the shipped Electron (CSS.supports → true).
 *
 * Alpha-derived chrome (the key chips and the '+' separators in showOverlay)
 * uses the same construction so a chip never inverts against the chip it sits
 * on. Two text sizes only — 18px copy, 16px chips — which is what DESIGN.md's
 * Two-Line Rule allows ("overlay + chips").
 */
export async function injectOverlay(page: Page): Promise<void> {
  await page.evaluate((overlayId) => {
    if (document.getElementById(overlayId)) return;

    const overlay = document.createElement('div');
    overlay.id = overlayId;
    overlay.style.cssText = `
        position: fixed;
        bottom: 40px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483647;
        pointer-events: none;
        font-family: var(--font-interface, -apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', sans-serif);
        font-size: 18px;
        font-weight: 600;
        color: var(--text-normal, #dadada);
        background: color-mix(in srgb, var(--background-primary, #1F1F1F) 88%, transparent);
        border-radius: 12px;
        padding: 12px 24px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
        opacity: 0;
        transition: opacity 0.3s ease;
        white-space: nowrap;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid var(--background-modifier-border, #333333);
      `;
    document.body.appendChild(overlay);
  }, 'odr-overlay');
}

/**
 * Show an annotation. `step`/`total` render a leading progress chip (plan 055).
 *
 * The chip reuses the existing key-chip styling and the SAME 16px size, so the
 * overlay surface still shows exactly two text sizes (18px copy, 16px chips) —
 * DESIGN.md's Two-Line Rule allows "overlay + chips" and nothing more. No new
 * colour and no new position: the chip is just the first child.
 *
 * The progress chip is theme-derived like everything else here, so a light
 * vault does not get a white-on-white separator.
 *
 * `style` is an optional author override (plan 101): `fontSize` (px),
 * `color`, `background`. Omitted renders exactly today's theme-derived
 * overlay. Values apply via CSSOM `setProperty` per-property (the
 * `src/cards.ts` precedent) so hostile values cannot break out of their
 * slot; invalid values fall back per-property to the theme default. Chips
 * keep their 16px size and chip background regardless of `fontSize`; their
 * text inherits any `color` override.
 * (DESIGN.md's Two-Line Rule: copy grows, chips don't).
 */
export async function showOverlay(
  page: Page,
  text: string,
  duration = 2000,
  step?: number,
  total?: number,
  style?: { fontSize?: number; color?: string; background?: string },
): Promise<void> {
  await page.evaluate(
    ({ text, duration, overlayId, step, total, style }) => {
      const overlay = document.getElementById(overlayId);
      if (!overlay) return;

      const KEYS = new Set([
        'Ctrl',
        'Alt',
        'Shift',
        'Cmd',
        'Meta',
        'Enter',
        'Tab',
        'Escape',
        'Backspace',
        'Delete',
        'Space',
        '↑',
        '↓',
        '←',
        '→',
      ]);
      const KEY_OR_PLUS =
        /(\b(?:Ctrl|Alt|Shift|Cmd|Meta|Enter|Tab|Escape|Backspace|Delete|Space|↑|↓|←|→)\b|\+)/;
      const parts = text.split(new RegExp(KEY_OR_PLUS.source, 'g'));
      const frag = document.createDocumentFragment();
      // Step chip, when asked for. `step` alone reads "3"; with `total` it
      // reads "3 / 7". Nothing is emitted when `step` is absent, so existing
      // scripts render byte-identically.
      if (typeof step === 'number' && Number.isFinite(step)) {
        const chip = document.createElement('span');
        chip.style.cssText =
          'display:inline-block;background:color-mix(in srgb, var(--text-normal, #dadada) 20%, transparent);border-radius:4px;padding:2px 8px;margin:0 8px 0 0;font-size:16px;vertical-align:baseline';
        const label =
          typeof total === 'number' && Number.isFinite(total) ? `${step} / ${total}` : `${step}`;
        chip.textContent = label;
        frag.appendChild(chip);
      }
      for (const part of parts) {
        if (!part) continue;
        if (part === '+') {
          const s = document.createElement('span');
          s.style.cssText =
            'color:color-mix(in srgb, var(--text-normal, #dadada) 50%, transparent);margin:0 1px';
          s.textContent = '+';
          frag.appendChild(s);
        } else if (KEYS.has(part)) {
          // key chip — same styles as the legacy regex-rendered chips
          const s = document.createElement('span');
          s.style.cssText =
            'display:inline-block;background:color-mix(in srgb, var(--text-normal, #dadada) 20%, transparent);border-radius:4px;padding:2px 8px;margin:0 2px;font-size:16px';
          s.textContent = part;
          frag.appendChild(s);
        } else {
          frag.appendChild(document.createTextNode(part));
        }
      }
      // Author style override (plan 101), LAST before opacity. CSSOM only:
      // invalid values are rejected per-property and fall back to the theme
      // default for that property alone. Absent `style` fires nothing, so
      // existing scripts render byte-identically.
      if (style && typeof style === 'object') {
        if (
          typeof style.fontSize === 'number' &&
          Number.isFinite(style.fontSize) &&
          style.fontSize > 0
        ) {
          overlay.style.setProperty('font-size', `${style.fontSize}px`);
        }
        if (typeof style.color === 'string' && style.color) {
          overlay.style.setProperty('color', style.color);
          if (!overlay.style.color) overlay.style.setProperty('color', 'var(--text-normal)');
        }
        if (typeof style.background === 'string' && style.background) {
          overlay.style.setProperty('background', style.background);
          if (!overlay.style.background)
            overlay.style.setProperty(
              'background',
              'color-mix(in srgb, var(--background-primary, #1F1F1F) 88%, transparent)',
            );
        }
      }
      overlay.replaceChildren(frag);
      overlay.style.opacity = '1';

      setTimeout(() => {
        overlay.style.opacity = '0';
      }, duration);
    },
    { text, duration, overlayId: 'odr-overlay', step, total, style },
  );
}

export async function hideOverlay(page: Page): Promise<void> {
  await page.evaluate((overlayId) => {
    const overlay = document.getElementById(overlayId);
    if (overlay) overlay.style.opacity = '0';
  }, 'odr-overlay');
}
