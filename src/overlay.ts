import { Page } from 'playwright';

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
        color: #fff;
        background: rgba(15, 15, 15, 0.85);
        border-radius: 12px;
        padding: 12px 24px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
        opacity: 0;
        transition: opacity 0.3s ease;
        white-space: nowrap;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid rgba(255, 255, 255, 0.1);
      `;
    document.body.appendChild(overlay);
  }, 'odr-overlay');
}

export async function showOverlay(page: Page, text: string, duration = 2000): Promise<void> {
  await page.evaluate(
    ({ text, duration, overlayId }) => {
      const overlay = document.getElementById(overlayId);
      if (!overlay) return;

      const KEYS = new Set([
        'Ctrl', 'Alt', 'Shift', 'Cmd', 'Meta', 'Enter', 'Tab',
        'Escape', 'Backspace', 'Delete', 'Space', '↑', '↓', '←', '→',
      ]);
      const KEY_OR_PLUS = /(\b(?:Ctrl|Alt|Shift|Cmd|Meta|Enter|Tab|Escape|Backspace|Delete|Space|↑|↓|←|→)\b|\+)/;
      const parts = text.split(new RegExp(KEY_OR_PLUS.source, 'g'));
      const frag = document.createDocumentFragment();
      for (const part of parts) {
        if (!part) continue;
        if (part === '+') {
          const s = document.createElement('span');
          s.style.cssText = 'color:rgba(255,255,255,0.5);margin:0 1px';
          s.textContent = '+';
          frag.appendChild(s);
        } else if (KEYS.has(part)) {
          // key chip — same styles as the legacy regex-rendered chips
          const s = document.createElement('span');
          s.style.cssText =
            'display:inline-block;background:rgba(255,255,255,0.2);border-radius:4px;padding:2px 8px;margin:0 2px;font-size:16px';
          s.textContent = part;
          frag.appendChild(s);
        } else {
          frag.appendChild(document.createTextNode(part));
        }
      }
      overlay.replaceChildren(frag);
      overlay.style.opacity = '1';

      setTimeout(() => {
        overlay.style.opacity = '0';
      }, duration);
    },
    { text, duration, overlayId: 'odr-overlay' },
  );

}

export async function hideOverlay(page: Page): Promise<void> {
  await page.evaluate((overlayId) => {
    const overlay = document.getElementById(overlayId);
    if (overlay) overlay.style.opacity = '0';
  }, 'odr-overlay');
}

export async function removeOverlay(page: Page): Promise<void> {
  await page.evaluate((overlayId) => {
    const overlay = document.getElementById(overlayId);
    overlay?.remove();
  }, 'odr-overlay');
}
