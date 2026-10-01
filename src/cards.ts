import { Page } from 'playwright';
import { CardConfig } from './types.js';

/**
 * Title/end card DOM injection, extracted from `runner.ts` (plan 022).
 * These are free functions over the Playwright page; `SceneRunner` keeps
 * thin delegating methods so the public shape is unchanged.
 */

/** Create the title card DOM element without waiting for its duration. */
export async function createCardElement(page: Page, card: CardConfig): Promise<number> {
  const duration = (card.duration ?? 3) * 1000;
  const fontSize = card.fontSize ?? 48;

  await page.evaluate(
    (c) => {
      const el = document.createElement('div');
      el.id = 'odr-title-card';

      const bg = c.bg || 'var(--background-primary)';
      const color = c.color || 'var(--text-normal)';
      const accent = c.accent || 'var(--text-accent)';
      const fontFamily = c.fontFamily || 'var(--font-interface)';

      el.style.cssText =
        'position:fixed;top:0;left:0;right:0;bottom:0;z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;';
      // Dynamic values via CSSOM: invalid values are rejected per-property,
      // never breaking out of their slot the way cssText interpolation could.
      el.style.setProperty('background', bg);
      el.style.setProperty('color', color);
      el.style.setProperty('font-family', fontFamily);
      if (!el.style.background) el.style.setProperty('background', 'var(--background-primary)');
      if (!el.style.color) el.style.setProperty('color', 'var(--text-normal)');

      const fontSize = Number.isFinite(c.fontSize) ? c.fontSize : 48;
      const h1 = document.createElement('h1');
      h1.style.fontSize = `${fontSize}px`;
      h1.style.fontWeight = '700';
      h1.style.margin = '0 0 16px 0';
      h1.style.setProperty('color', accent);
      if (!h1.style.color) h1.style.setProperty('color', 'var(--text-accent)');
      h1.textContent = c.text;
      el.appendChild(h1);

      if (c.subtitle) {
        const p = document.createElement('p');
        p.style.fontSize = `${Math.round(fontSize / 2)}px`;
        p.style.margin = '0';
        p.style.opacity = '0.7';
        p.textContent = c.subtitle;
        el.appendChild(p);
      }

      document.body.appendChild(el);
      // OBS-5: no creation-time removal. The element lives until
      // waitForTitleCard removes it — that wait runs after the screencast
      // starts, so on-screen time equals the configured duration exactly.
    },
    {
      text: card.text,
      subtitle: card.subtitle,
      duration,
      bg: card.background,
      color: card.color,
      accent: card.accentColor,
      fontSize,
      fontFamily: card.fontFamily,
    },
  );

  return duration;
}

/** Inject title card into DOM without waiting for its duration. */
export async function renderTitleCard(page: Page, card: CardConfig): Promise<void> {
  await createCardElement(page, card);
}

/** Wait for the title card duration, then remove it (clock starts here —
 *  callers invoke this after the screencast is live, so the card is on
 *  screen for exactly the configured duration in the output). */
export async function waitForTitleCard(page: Page, card: CardConfig): Promise<void> {
  const duration = (card.duration ?? 3) * 1000;
  await page.waitForTimeout(duration);
  await page.evaluate(() => {
    document.getElementById('odr-title-card')?.remove();
  });
}

/** Show an end card. */
export async function showEndCard(page: Page, card: CardConfig): Promise<void> {
  await renderTitleCard(page, card);
  await waitForTitleCard(page, card);
}
