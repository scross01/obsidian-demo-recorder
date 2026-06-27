import { Page } from 'playwright';
import path from 'path';
import { mkdir } from 'fs/promises';
import { fileURLToPath } from 'url';
import { VideoScript, Scene, Action, RecorderConfig } from './types.js';
import { injectOverlay, showOverlay, hideOverlay } from './overlay.js';
import { injectCursor, moveCursor, moveCursorToElement, showClickHighlight, hideCursor, showCursor, removeCursor } from './cursor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_CONFIG: RecorderConfig = {
  outputDir: path.join(__dirname, 'output'),
  enableTTS: false,
  ttsVoice: 'en-US-GuyNeural',
  showOverlays: true,
  overlayOpacity: 0.85,
  actionDelay: 300,
  sceneDelay: 1000,
  screenshots: false,
};

export class SceneRunner {
  private page: Page;
  private config: RecorderConfig;
  private screenshotIndex = 0;

  constructor(page: Page, config: Partial<RecorderConfig> = {}) {
    this.page = page;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Run an entire video script. */
  async runScript(script: VideoScript): Promise<void> {
    console.log(`\n Recording: ${script.title}`);
    console.log(`   Format: ${script.format} | ${script.width}x${script.height} @ ${script.fps}fps`);
    console.log(`   Scenes: ${script.scenes.length}\n`);

    if (this.config.showOverlays) {
      await injectOverlay(this.page);
    }
    await injectCursor(this.page);

    await this.resizeWindow(script.width, script.height);

    if (script.titleCard) {
      await this.showTitleCard(script.titleCard);
    }

    for (let i = 0; i < script.scenes.length; i++) {
      const scene = script.scenes[i];
      console.log(`  ▶ Scene ${i + 1}/${script.scenes.length}: ${scene.name}`);
      await this.runScene(scene, i);
    }

    if (script.endCard) {
      await this.showEndCard(script.endCard);
    }
    await removeCursor(this.page);

    console.log(`\n✅ Recording complete: ${script.title}`);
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
      const label = index !== undefined
        ? `scene-${String(index + 1).padStart(2, '0')}-${scene.id}`
        : `scene-${scene.id}`;
      await this.screenshot(label);
    }

    await this.page.waitForTimeout(this.config.sceneDelay);
  }

  /** Execute a single action. */
  async runAction(action: Action): Promise<void> {
    switch (action.type) {
      case 'wait':
        await this.page.waitForTimeout(action.ms);
        break;

      case 'type':
        if (action.selector) {
          await moveCursorToElement(this.page, action.selector);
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
        const clickPos = await moveCursorToElement(this.page, action.selector);
        await this.page.waitForTimeout(200);
        await this.page.locator(action.selector).first().click({ timeout: 5_000 });
        if (clickPos) {
          await showClickHighlight(this.page, clickPos.x, clickPos.y, 'left');
        }
        break;
      }

      case 'right-click': {
        const rcPos = await moveCursorToElement(this.page, action.selector, action.offset);
        await this.page.waitForTimeout(200);
        await this.page.locator(action.selector).first().click({
          button: 'right',
          timeout: 5_000,
          position: action.offset ? { x: action.offset.x, y: action.offset.y } : undefined,
        });
        if (rcPos) {
          await showClickHighlight(this.page, rcPos.x, rcPos.y, 'right');
        }
        break;
      }

      case 'dblclick': {
        const dblPos = await moveCursorToElement(this.page, action.selector);
        await this.page.waitForTimeout(200);
        await this.page.locator(action.selector).first().click({ clickCount: 2, timeout: 5_000 });
        if (dblPos) {
          await showClickHighlight(this.page, dblPos.x, dblPos.y, 'left');
        }
        break;
      }

      case 'hover':
        await moveCursorToElement(this.page, action.selector);
        await this.page.waitForTimeout(150);
        break;

      case 'mouse-move':
        await moveCursor(this.page, action.x, action.y);
        await this.page.mouse.move(action.x, action.y, { steps: action.steps ?? 10 });
        break;

      case 'mouse-click':
        await moveCursor(this.page, action.x, action.y);
        await this.page.waitForTimeout(150);
        await this.page.mouse.click(action.x, action.y, {
          button: action.button ?? 'left',
        });
        await showClickHighlight(this.page, action.x, action.y, action.button ?? 'left');
        break;

      case 'fill':
        await this.page.locator(action.selector).first().fill(action.text);
        break;

      case 'select':
        await this.page.locator(action.selector).first().selectOption(action.value);
        break;

      case 'drag':
        await this.page.locator(action.from).dragTo(this.page.locator(action.to));
        break;

      case 'wait-for':
        if (action.selector) {
          await this.page.waitForSelector(action.selector, { timeout: action.timeout ?? 5_000 });
        } else if (action.fn) {
          await this.page.waitForFunction(action.fn, { timeout: action.timeout ?? 5_000 });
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
        // Try multiple selectors — active editor, any visible editor
        for (const sel of [
          '.workspace-leaf.mod-active .cm-editor',
          '.markdown-source-view .cm-editor',
          '.cm-editor',
        ]) {
          const el = this.page.locator(sel).first();
          const visible = await el.isVisible().catch(() => false);
          if (visible) {
            await el.click();
            break;
          }
        }
        break;

      case 'scroll':
        await this.page.locator(action.selector).first().evaluate(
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
        await this.page.keyboard.press('Meta+p');
        break;

      case 'open-switcher':
        await this.page.keyboard.press('Meta+o');
        break;

      case 'toggle-view':
        await this.page.evaluate(() => {
          (window as any).app.commands.executeCommandById('editor:toggle-source');
        });
        break;

      case 'focus-sidebar':
        await this.page.evaluate((side: string) => {
          const id = side === 'left' ? 'app:toggle-left-sidebar' : 'app:toggle-right-sidebar';
          (window as any).app.commands.executeCommandById(id);
        }, action.side);
        break;

      case 'open-panel':
        await this.page.evaluate(async (panel: string) => {
          const app = (window as any).app;
          const leaf = app.workspace.getRightLeaf(false);
          await leaf.setViewState({ type: panel, active: true });
        }, action.panel);
        break;
    }
  }

  /** Show a title card via DOM injection. */
  async showTitleCard(card: { text: string; subtitle?: string; duration?: number }): Promise<void> {
    const duration = (card.duration ?? 3) * 1000;

    await this.page.evaluate(
      (c) => {
        const el = document.createElement('div');
        el.id = 'odr-title-card';
        el.style.cssText =
          'position:fixed;top:0;left:0;right:0;bottom:0;z-index:999999;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#1e1e2e;color:#cdd6f4;font-family:-apple-system,BlinkMacSystemFont,sans-serif;';
        el.innerHTML = `<h1 style="font-size:48px;font-weight:700;margin:0 0 16px 0;color:#cba6f7">${c.text}</h1>${c.subtitle ? `<p style="font-size:24px;margin:0;opacity:0.7">${c.subtitle}</p>` : ''}`;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), c.duration);
      },
      { text: card.text, subtitle: card.subtitle, duration },
    );

    await this.page.waitForTimeout(duration);
  }

  /** Show an end card. */
  async showEndCard(card: { text: string; subtitle?: string; duration?: number }): Promise<void> {
    await this.showTitleCard(card);
  }

  /** Run an Obsidian command by ID. */
  private async runCommand(commandId: string): Promise<void> {
    await this.page.evaluate(async (id) => {
      const app = (window as any).app;
      app.commands.executeCommandById(id);
    }, commandId);
    await this.page.waitForTimeout(300);
  }

  /** Open a file in the editor. */
  private async openFile(filename: string): Promise<void> {
    await this.page.evaluate(async (name) => {
      const app = (window as any).app;
      const file = app.vault.getFiles().find((f: any) => f.basename === name);
      if (!file) throw new Error(`File not found: ${name}`);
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
    console.log(`    📸 ${filename}`);
  }
}
