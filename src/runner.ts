import { Page } from 'playwright';
import path from 'path';
import { mkdir } from 'fs/promises';
import { fileURLToPath } from 'url';
import { VideoScript, Scene, Action, RecorderConfig, CardConfig } from './types.js';
import { createLogger } from './log.js';
import { injectOverlay, showOverlay, hideOverlay } from './overlay.js';
import {
  injectCursor,
  moveCursor,
  moveCursorNatural,
  moveCursorToElement,
  resolveCursorTarget,
  showClickHighlight,
  hideCursor,
  showCursor,
  removeCursor,
} from './cursor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IS_MAC = process.platform === 'darwin';
const EDITOR_SELECTORS = [
  '.workspace-leaf.mod-active .cm-editor',
  '.markdown-source-view .cm-editor',
  '.cm-editor',
];

const DEFAULT_CONFIG: RecorderConfig = {
  outputDir: path.join(__dirname, 'output'),
  showOverlays: true,
  actionDelay: 300,
  sceneDelay: 1000,
  screenshots: false,
  logLevel: 'normal',
};

export class SceneRunner {
  private page: Page;
  private config: RecorderConfig;
  private log: ReturnType<typeof createLogger>;
  private screenshotIndex = 0;
  private cursorX = 0;
  private cursorY = 0;

  constructor(page: Page, config: Partial<RecorderConfig> = {}) {
    this.page = page;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.log = createLogger(this.config.logLevel ?? 'normal');
  }

  /** Resolve the effective movement style for an action. */
  private resolveMovement(actionMovement?: 'linear' | 'natural'): 'linear' | 'natural' {
    return actionMovement ?? this.config.movement ?? 'natural';
  }

  /**
   * Move the actual Playwright mouse along a quadratic bezier curve
   * with ease-in-out timing for natural-looking movement.
   */
  private async moveMouseNatural(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    options?: { steps?: number; duration?: number },
  ): Promise<void> {
    const numSteps = options?.steps ?? 25;
    const durationMs = options?.duration ?? 300;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const arc = Math.min(dist * 0.15, 40);
    const midX = (fromX + toX) / 2 + (-dy / (dist || 1)) * arc;
    const midY = (fromY + toY) / 2 + (dx / (dist || 1)) * arc;

    // Ease-in-out cubic timing function
    const easeInOutCubic = (t: number): number =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const stepDuration = durationMs / numSteps;
    let lastTime = Date.now();

    for (let i = 0; i <= numSteps; i++) {
      const rawT = i / numSteps;
      const t = easeInOutCubic(rawT);
      const u = 1 - t;
      const px = Math.round(u * u * fromX + 2 * u * t * midX + t * t * toX);
      const py = Math.round(u * u * fromY + 2 * u * t * midY + t * t * toY);
      await this.page.mouse.move(px, py, { steps: 1 });
      if (i < numSteps) {
        const elapsed = Date.now() - lastTime;
        const delay = Math.max(0, stepDuration - elapsed);
        if (delay > 0) await this.page.waitForTimeout(delay);
        lastTime = Date.now();
      }
    }
  }

  /** Inject cursor overlay and keyboard overlay into the page. Call before running scenes. */
  async init(): Promise<void> {
    if (this.config.showOverlays) {
      await injectOverlay(this.page);
    }
    await injectCursor(this.page);
  }

  /** Run an entire video script. */
  async runScript(script: VideoScript): Promise<void> {
    this.log('normal', `\n🎬 Recording: ${script.title}`);
    this.log(
      'normal',
      `   Format: ${script.format} | ${script.width}x${script.height} @ ${script.fps}fps`,
    );
    this.log('normal', `   Scenes: ${script.scenes.length}\n`);

    if (this.config.showOverlays) {
      await injectOverlay(this.page);
    }
    await injectCursor(this.page);

    await this.resizeWindow(script.width, script.height);

    if (script.titleCard) {
      await this.displayTitleCard(script.titleCard);
      await this.waitForTitleCard(script.titleCard);
    }

    for (let i = 0; i < script.scenes.length; i++) {
      const scene = script.scenes[i];
      this.log('normal', `\n  ▶ Scene ${i + 1}/${script.scenes.length}: ${scene.name}`);
      await this.runScene(scene, i);
    }

    if (script.endCard) {
      await this.showEndCard(script.endCard);
    }
    await removeCursor(this.page);

    this.log('normal', `\n✅ Recording complete: ${script.title}`);
  }

  /** Run a single scene. */
  async runScene(scene: Scene, index?: number): Promise<void> {
    for (const action of scene.actions) {
      await this.runAction(action);
      await this.page.waitForTimeout(this.config.actionDelay);
    }

    if (scene.duration) {
      await this.page.waitForTimeout(scene.duration * 1000);
    }

    if (this.config.screenshots) {
      const label =
        index !== undefined
          ? `scene-${String(index + 1).padStart(2, '0')}-${scene.id}`
          : `scene-${scene.id}`;
      await this.screenshot(label);
    }

    await this.page.waitForTimeout(this.config.sceneDelay);
  }

  /** Format a brief summary of an action for CLI output. */
  private formatActionSummary(action: Action): string {
    switch (action.type) {
      case 'wait':
        return `⏳ wait ${action.ms}ms`;
      case 'type':
        return `⌨ type "${action.text.length > 40 ? action.text.slice(0, 40) + '…' : action.text}"`;
      case 'press':
        return `⏎ press ${action.key}`;
      case 'click':
        return `🖱 click ${action.text ? `"${action.text}"` : action.selector}`;
      case 'right-click':
        return `🖱 right-click ${action.text ? `"${action.text}"` : action.selector}`;
      case 'dblclick':
        return `🖱 dblclick ${action.text ? `"${action.text}"` : action.selector}`;
      case 'hover':
        return `👆 hover ${action.text ? `"${action.text}"` : action.selector}`;
      case 'mouse-move':
        return `📍 mouse-move (${action.x}, ${action.y})`;
      case 'mouse-click':
        return `📍 mouse-click (${action.x}, ${action.y})`;
      case 'fill':
        return `📝 fill ${action.selector}`;
      case 'select':
        return `📝 select ${action.selector}`;
      case 'drag': {
        const fromLabel =
          typeof action.from === 'string' ? action.from : `(${action.from.x},${action.from.y})`;
        const toLabel =
          typeof action.to === 'string' ? action.to : `(${action.to.x},${action.to.y})`;
        return `↔ drag ${fromLabel} → ${toLabel}`;
      }
      case 'wait-for':
        return `⏳ wait-for ${action.selector ?? action.text ?? 'fn'}`;
      case 'evaluate':
        return `⚡ evaluate`;
      case 'command':
        return `⚡ command ${action.id}`;
      case 'open-file':
        return `📂 open-file "${action.name}"`;
      case 'focus-editor':
        return `📂 focus-editor`;
      case 'scroll':
        return `📜 scroll ${action.selector} ${action.direction}`;
      case 'scroll-to':
        return `📜 scroll-to ${action.selector}`;
      case 'overlay-show':
        return `🏷 overlay-show`;
      case 'overlay-hide':
        return `🏷 overlay-hide`;
      case 'cursor-hide':
        return `🖱 cursor-hide`;
      case 'cursor-show':
        return `🖱 cursor-show`;
      case 'screenshot':
        return `📸 screenshot ${action.name}`;
      case 'transition':
        return `🔀 transition ${action.style}`;
      case 'open-command-palette':
        return `🎛 open-command-palette`;
      case 'open-switcher':
        return `🎛 open-switcher`;
      case 'toggle-view':
        return `🎛 toggle-view${action.mode ? ` → ${action.mode}` : ''}`;
      case 'focus-sidebar':
        return `🎛 focus-sidebar ${action.side ?? 'left'}`;
      case 'open-panel':
        return `🎛 open-panel ${action.panel}`;
      case 'open-and-focus':
        return `📂 open-and-focus "${action.name}"`;
      case 'type-in-file':
        return `⌨ type-in-file "${action.name}"`;
      case 'move-cursor-to':
        return `📍 move-cursor-to ${action.selector ?? (action.x !== undefined && action.y !== undefined ? `(${action.x},${action.y})` : '?')}`;
      default:
        return `▸ ${(action as any).type}`;
    }
  }

  /** Execute a single action. */
  async runAction(action: Action): Promise<void> {
    this.log('verbose', `    ${this.formatActionSummary(action)}`);
    switch (action.type) {
      case 'wait':
        await this.page.waitForTimeout(action.ms);
        break;

      case 'type':
        if (action.selector) {
          const typePos = await moveCursorToElement(this.page, { selector: action.selector });
          if (typePos) {
            this.cursorX = typePos.x;
            this.cursorY = typePos.y;
          }
          await this.page.waitForTimeout(100);
          await this.page.locator(action.selector).first().click();
          await this.page.waitForTimeout(100);
        }
        await this.page.keyboard.type(action.text, {
          delay: action.delay ?? 50,
        });
        break;

      case 'press': {
        const repeat = action.repeat ?? 1;
        for (let i = 0; i < repeat; i++) {
          await this.page.keyboard.press(action.key);
        }
        break;
      }

      case 'click': {
        const clickSpec = {
          selector: action.selector,
          text: action.text,
          scope: action.scope,
          offset: action.offset,
        };
        const clickPos = await moveCursorToElement(this.page, clickSpec);
        if (clickPos) {
          this.cursorX = clickPos.x;
          this.cursorY = clickPos.y;
        }
        await this.page.waitForTimeout(200);
        if (clickPos) {
          await showClickHighlight(this.page, clickPos.x, clickPos.y, 'left');
          await this.page.waitForTimeout(200);
        }
        if (action.text) {
          if (clickPos) await this.page.mouse.click(clickPos.x, clickPos.y);
        } else {
          await this.page
            .locator(action.selector!)
            .first()
            .click({
              timeout: 5_000,
              position: action.offset ? { x: action.offset.x, y: action.offset.y } : undefined,
            });
        }
        break;
      }

      case 'right-click': {
        const rcSpec = {
          selector: action.selector,
          text: action.text,
          scope: action.scope,
          offset: action.offset,
        };
        const rcPos = await moveCursorToElement(this.page, rcSpec);
        if (rcPos) {
          this.cursorX = rcPos.x;
          this.cursorY = rcPos.y;
        }
        await this.page.waitForTimeout(200);
        if (rcPos) {
          await showClickHighlight(this.page, rcPos.x, rcPos.y, 'right');
          await this.page.waitForTimeout(200);
        }
        if (action.text) {
          if (rcPos) await this.page.mouse.click(rcPos.x, rcPos.y, { button: 'right' });
        } else {
          await this.page
            .locator(action.selector!)
            .first()
            .click({
              button: 'right',
              timeout: 5_000,
              position: action.offset ? { x: action.offset.x, y: action.offset.y } : undefined,
            });
        }
        break;
      }

      case 'dblclick': {
        const dblSpec = {
          selector: action.selector,
          text: action.text,
          scope: action.scope,
          offset: action.offset,
        };
        const dblPos = await moveCursorToElement(this.page, dblSpec);
        if (dblPos) {
          this.cursorX = dblPos.x;
          this.cursorY = dblPos.y;
        }
        await this.page.waitForTimeout(200);
        if (dblPos) {
          await showClickHighlight(this.page, dblPos.x, dblPos.y, 'left');
          await this.page.waitForTimeout(200);
        }
        if (action.text) {
          if (dblPos) await this.page.mouse.click(dblPos.x, dblPos.y, { clickCount: 2 });
        } else {
          await this.page
            .locator(action.selector!)
            .first()
            .click({
              clickCount: 2,
              timeout: 5_000,
              position: action.offset ? { x: action.offset.x, y: action.offset.y } : undefined,
            });
        }
        break;
      }

      case 'hover': {
        const hoverSpec = { selector: action.selector, text: action.text, scope: action.scope };
        const hoverPos = await moveCursorToElement(this.page, hoverSpec);
        if (hoverPos) {
          this.cursorX = hoverPos.x;
          this.cursorY = hoverPos.y;
        }
        await this.page.waitForTimeout(150);
        break;
      }

      case 'mouse-move': {
        let targetX = action.x;
        let targetY = action.y;
        if (action.selector || action.text) {
          const resolved = await resolveCursorTarget(this.page, {
            selector: action.selector,
            text: action.text,
            scope: action.scope,
            offset: action.offset,
          });
          if (resolved) {
            targetX = resolved.x;
            targetY = resolved.y;
          }
        }
        if (targetX !== undefined && targetY !== undefined) {
          const movement = this.resolveMovement(action.movement);
          if (movement === 'natural') {
            await moveCursorNatural(this.page, targetX, targetY, action.duration);
            await this.moveMouseNatural(this.cursorX, this.cursorY, targetX, targetY, {
              steps: action.steps,
              duration: action.duration,
            });
          } else {
            await moveCursor(this.page, targetX, targetY);
            await this.page.mouse.move(targetX, targetY, { steps: action.steps ?? 10 });
          }
          this.cursorX = targetX;
          this.cursorY = targetY;
        }
        break;
      }

      case 'mouse-click': {
        const clickMovement = this.resolveMovement(action.movement);
        if (clickMovement === 'natural') {
          await moveCursorNatural(this.page, action.x, action.y, action.duration);
          await this.moveMouseNatural(this.cursorX, this.cursorY, action.x, action.y, {
            duration: action.duration,
          });
        } else {
          await moveCursor(this.page, action.x, action.y);
        }
        this.cursorX = action.x;
        this.cursorY = action.y;
        await this.page.waitForTimeout(150);
        await showClickHighlight(this.page, action.x, action.y, action.button ?? 'left');
        await this.page.waitForTimeout(200);
        await this.page.mouse.click(action.x, action.y, {
          button: action.button ?? 'left',
        });
        break;
      }

      case 'fill':
        await this.page.locator(action.selector).first().fill(action.text);
        break;

      case 'select':
        await this.page.locator(action.selector).first().selectOption(action.value);
        break;

      case 'drag': {
        const steps = action.steps ?? 10;
        if (typeof action.from === 'string' && typeof action.to === 'string') {
          await this.page.locator(action.from).first().dragTo(this.page.locator(action.to).first());
        } else {
          const from = await this.resolveDragEndpoint(action.from);
          const to = await this.resolveDragEndpoint(action.to);
          if (from && to) {
            await this.page.mouse.move(from.x, from.y, { steps: 1 });
            await this.page.mouse.down();
            await this.page.mouse.move(to.x, to.y, { steps });
            await this.page.mouse.up();
          }
        }
        break;
      }

      case 'wait-for':
        if (action.selector) {
          await this.page.waitForSelector(action.selector, { timeout: action.timeout ?? 10_000 });
        } else if (action.text) {
          await this.page.waitForFunction((t) => document.body.innerText.includes(t), action.text, {
            timeout: action.timeout ?? 10_000,
          });
        } else if (action.fn) {
          await this.page.waitForFunction(action.fn, { timeout: action.timeout ?? 10_000 });
        }
        break;

      case 'evaluate':
        await this.page.evaluate(action.fn);
        break;

      case 'command':
        await this.runCommand(action.id);
        break;

      case 'open-file':
        await this.openFile(action.name);
        break;

      case 'focus-editor':
        await this.focusActiveEditor();
        break;

      case 'scroll':
        await this.page
          .locator(action.selector)
          .first()
          .evaluate(
            (el: any, dir: string) => el.scrollBy(0, dir === 'down' ? 200 : -200),
            action.direction,
          );
        break;

      case 'scroll-to':
        await this.page.locator(action.selector).first().scrollIntoViewIfNeeded();
        break;

      case 'overlay-show':
        if (this.config.showOverlays) {
          await showOverlay(this.page, action.text, action.duration);
        }
        break;

      case 'overlay-hide':
        if (this.config.showOverlays) {
          await hideOverlay(this.page);
        }
        break;

      case 'cursor-hide':
        await hideCursor(this.page);
        break;

      case 'cursor-show':
        await showCursor(this.page);
        break;

      case 'screenshot':
        await this.screenshot(action.name);
        break;

      case 'transition':
        if (action.duration) {
          await this.page.waitForTimeout(action.duration * 1000);
        }
        break;

      case 'open-command-palette':
        await this.page.keyboard.press(IS_MAC ? 'Meta+p' : 'Control+p');
        break;

      case 'open-switcher':
        await this.page.keyboard.press(IS_MAC ? 'Meta+o' : 'Control+o');
        break;

      case 'toggle-view':
        if (action.mode === 'preview') {
          await this.page.evaluate(() => {
            (window as any).app.commands.executeCommandById('app:toggle-preview');
          });
        } else {
          await this.page.evaluate(() => {
            (window as any).app.commands.executeCommandById('editor:toggle-source');
          });
        }
        break;

      case 'focus-sidebar':
        await this.page.evaluate((side: string) => {
          const app = (window as any).app;
          const split = side === 'right' ? app.workspace.rightSplit : app.workspace.leftSplit;
          if (!split) return;
          // Use the split API directly (not the `app:toggle-*` command, which is
          // unreliable after a programmatic collapse): expand if collapsed,
          // collapse if expanded.
          if (split.collapsed) split.expand();
          else split.collapse();
        }, action.side ?? 'left');
        break;

      case 'open-panel':
        await this.page.evaluate(async (panel: string) => {
          const app = (window as any).app;
          const leaf = app.workspace.getRightLeaf(false);
          await leaf.setViewState({ type: panel, active: true });
        }, action.panel);
        break;

      case 'open-and-focus':
        await this.openFile(action.name);
        await this.page.waitForTimeout(300);
        await this.focusActiveEditor();
        break;

      case 'type-in-file':
        await this.openFile(action.name);
        await this.page.waitForTimeout(300);
        await this.focusActiveEditor();
        await this.page.waitForTimeout(100);
        await this.page.keyboard.type(action.text, { delay: action.delay ?? 50 });
        break;

      case 'move-cursor-to': {
        const mcMovement = this.resolveMovement(action.movement);
        if (action.selector || action.text) {
          const mcSpec = {
            selector: action.selector,
            text: action.text,
            scope: action.scope,
            offset: action.offset,
          };
          if (mcMovement === 'natural') {
            const target = await resolveCursorTarget(this.page, mcSpec);
            if (target) {
              await moveCursorNatural(this.page, target.x, target.y, action.duration);
              await this.moveMouseNatural(this.cursorX, this.cursorY, target.x, target.y, {
                duration: action.duration,
              });
              this.cursorX = target.x;
              this.cursorY = target.y;
            } else {
              await moveCursorToElement(this.page, mcSpec);
            }
          } else {
            const pos = await moveCursorToElement(this.page, mcSpec);
            if (pos) {
              this.cursorX = pos.x;
              this.cursorY = pos.y;
            }
          }
        } else if (action.x !== undefined && action.y !== undefined) {
          if (mcMovement === 'natural') {
            await moveCursorNatural(this.page, action.x, action.y, action.duration);
            await this.moveMouseNatural(this.cursorX, this.cursorY, action.x, action.y, {
              duration: action.duration,
            });
          } else {
            await moveCursor(this.page, action.x, action.y);
          }
          this.cursorX = action.x;
          this.cursorY = action.y;
        }
        break;
      }
    }
  }

  /** Create the title card DOM element without waiting for its duration. */
  private async createCardElement(card: CardConfig): Promise<number> {
    const duration = (card.duration ?? 3) * 1000;
    const fontSize = card.fontSize ?? 48;

    await this.page.evaluate(
      (c) => {
        const el = document.createElement('div');
        el.id = 'odr-title-card';

        const bg = c.bg || 'var(--background-primary)';
        const color = c.color || 'var(--text-normal)';
        const accent = c.accent || 'var(--text-accent)';
        const fontFamily = c.fontFamily || 'var(--font-interface)';

        el.style.cssText = `position:fixed;top:0;left:0;right:0;bottom:0;z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${bg};color:${color};font-family:${fontFamily};`;
        el.innerHTML = `<h1 style="font-size:${c.fontSize}px;font-weight:700;margin:0 0 16px 0;color:${accent}">${c.text}</h1>${c.subtitle ? `<p style="font-size:${Math.round(c.fontSize / 2)}px;margin:0;opacity:0.7">${c.subtitle}</p>` : ''}`;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), c.duration);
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
  async displayTitleCard(card: CardConfig): Promise<void> {
    await this.createCardElement(card);
  }

  /** Wait for the title card duration to elapse. */
  async waitForTitleCard(card: CardConfig): Promise<void> {
    const duration = (card.duration ?? 3) * 1000;
    await this.page.waitForTimeout(duration);
  }

  /** Show an end card. */
  async showEndCard(card: CardConfig): Promise<void> {
    await this.displayTitleCard(card);
    await this.waitForTitleCard(card);
  }

  /** Run an Obsidian command by ID. */
  private async runCommand(commandId: string): Promise<void> {
    await this.page.evaluate(async (id) => {
      const app = (window as any).app;
      app.commands.executeCommandById(id);
    }, commandId);
    await this.page.waitForTimeout(300);
  }

  /** Resolve a drag endpoint (string selector or {x,y} coordinates) to {x,y}. */
  private async resolveDragEndpoint(
    endpoint: string | { x: number; y: number },
  ): Promise<{ x: number; y: number } | null> {
    if (typeof endpoint !== 'string') return endpoint;
    const box = await this.page.locator(endpoint).first().boundingBox();
    if (!box) return null;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /** Focus the active editor by trying multiple selectors. */
  private async focusActiveEditor(): Promise<void> {
    for (const sel of EDITOR_SELECTORS) {
      const el = this.page.locator(sel).first();
      const visible = await el.isVisible().catch(() => false);
      if (visible) {
        await el.click();
        return;
      }
    }
  }

  /** Open a file in the editor. */
  private async openFile(filename: string): Promise<void> {
    await this.page.evaluate(async (name) => {
      const app = (window as any).app;
      let file = app.vault.getFiles().find((f: any) => f.basename === name);
      if (!file) {
        file = await app.vault.create(`${name}.md`, '');
      }
      const leaf = app.workspace.getLeaf(false);
      await leaf.openFile(file);
    }, filename);
    await this.page.waitForSelector(
      '.workspace-leaf.mod-active .cm-editor, .workspace-leaf.mod-active .markdown-source-view',
      { timeout: 10_000 },
    );
    await this.page.waitForTimeout(500);
  }

  /** Resize the Obsidian window. */
  private async resizeWindow(width: number, height: number): Promise<void> {
    await this.page.evaluate(
      ({ w, h }) => {
        try {
          const remote = (window as any).require('electron')?.remote;
          if (remote?.getCurrentWindow) {
            remote.getCurrentWindow().setSize(w, h);
          } else {
            window.resizeTo(w, h);
          }
        } catch {
          window.resizeTo(w, h);
        }
      },
      { w: width, h: height },
    );
    await this.page.waitForTimeout(500);
  }

  /** Take a screenshot. */
  private async screenshot(name: string): Promise<void> {
    await mkdir(this.config.outputDir, { recursive: true });
    const filename = `${String(this.screenshotIndex++).padStart(3, '0')}-${name}.png`;
    const filepath = path.join(this.config.outputDir, filename);
    await this.page.screenshot({ path: filepath, fullPage: false });
    this.log('normal', `    📸 ${filename}`);
  }
}
