import { Page } from 'playwright';
import path from 'path';
import { mkdir } from 'fs/promises';
import { fileURLToPath } from 'url';
import { VideoScript, Scene, Action, RecorderConfig, CardConfig } from './types.js';
import { createLogger } from './log.js';
import { naturalPath, PathPoint } from './movement.js';
import { injectOverlay, showOverlay, hideOverlay } from './overlay.js';
import {
  renderTitleCard,
  waitForTitleCard as waitAndRemoveTitleCard,
  showEndCard as renderEndCard,
} from './cards.js';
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

/**
 * One summary line per action type, for verbose CLI logging. The `Record`
 * over `Action['type']` makes the compiler enforce exhaustiveness: adding an
 * action to `types.ts` without a summary entry fails typecheck.
 */
const ACTION_SUMMARY: Record<Action['type'], (action: any) => string> = {
  wait: (action) => `⏳ wait ${action.ms}ms`,
  type: (action) => `⌨ type "${action.text.length > 40 ? action.text.slice(0, 40) + '…' : action.text}"`,
  press: (action) => `⏎ press ${action.key}`,
  click: (action) => `🖱 click ${action.text ? `"${action.text}"` : action.selector}`,
  'right-click': (action) => `🖱 right-click ${action.text ? `"${action.text}"` : action.selector}`,
  dblclick: (action) => `🖱 dblclick ${action.text ? `"${action.text}"` : action.selector}`,
  hover: (action) => `👆 hover ${action.text ? `"${action.text}"` : action.selector}`,
  'mouse-move': (action) => `📍 mouse-move (${action.x}, ${action.y})`,
  'mouse-click': (action) => `📍 mouse-click (${action.x}, ${action.y})`,
  fill: (action) => `📝 fill ${action.selector}`,
  select: (action) => `📝 select ${action.selector}`,
  drag: (action) => {
    const fromLabel =
      typeof action.from === 'string' ? action.from : `(${action.from.x},${action.from.y})`;
    const toLabel =
      typeof action.to === 'string' ? action.to : `(${action.to.x},${action.to.y})`;
    return `↔ drag ${fromLabel} → ${toLabel}`;
  },
  'wait-for': (action) => `⏳ wait-for ${action.selector ?? action.text ?? 'fn'}`,
  evaluate: (_action) => `⚡ evaluate`,
  command: (action) => `⚡ command ${action.id}`,
  'open-file': (action) => `📂 open-file "${action.name}"`,
  'focus-editor': (_action) => `📂 focus-editor`,
  scroll: (action) => `📜 scroll ${action.selector} ${action.direction}`,
  'scroll-to': (action) => `📜 scroll-to ${action.selector}`,
  'overlay-show': (_action) => `🏷 overlay-show`,
  'overlay-hide': (_action) => `🏷 overlay-hide`,
  'cursor-hide': (_action) => `🖱 cursor-hide`,
  'cursor-show': (_action) => `🖱 cursor-show`,
  screenshot: (action) => `📸 screenshot ${action.name}`,
  transition: (action) => `🔀 transition ${action.style}`,
  'open-command-palette': (_action) => `🎛 open-command-palette`,
  'open-switcher': (_action) => `🎛 open-switcher`,
  'toggle-view': (action) => `🎛 toggle-view${action.mode ? ` → ${action.mode}` : ''}`,
  'focus-sidebar': (action) => `🎛 focus-sidebar ${action.side ?? 'left'}`,
  'open-panel': (action) => `🎛 open-panel ${action.panel}`,
  'open-and-focus': (action) => `📂 open-and-focus "${action.name}"`,
  'type-in-file': (action) => `⌨ type-in-file "${action.name}"`,
  'move-cursor-to': (action) => `📍 move-cursor-to ${action.selector ?? (action.x !== undefined && action.y !== undefined ? `(${action.x},${action.y})` : '?')}`,
};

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
   * Move the actual Playwright mouse along a precomputed natural path.
   * The path itself comes from `movement.ts` (single source of truth) so the
   * real mouse and the DOM cursor visit identical points by construction.
   */
  private async moveMouseAlongPath(points: PathPoint[], durationMs: number): Promise<void> {
    const numSteps = points.length - 1;
    if (numSteps <= 0) {
      if (points.length === 1) {
        await this.page.mouse.move(points[0].x, points[0].y, { steps: 1 });
      }
      return;
    }
    const stepDuration = durationMs / numSteps;
    let lastTime = Date.now();

    for (let i = 0; i < points.length; i++) {
      await this.page.mouse.move(points[i].x, points[i].y, { steps: 1 });
      if (i < points.length - 1) {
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
    if (this.config.showCursor !== false) {
      await injectCursor(this.page);
    }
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
    // `runAction` formats the summary before its dispatch switch, so an
    // out-of-union type (typo'd script) must degrade to `▸ type` here and let
    // runAction's fail-fast default throw the actionable error.
    const summarize = ACTION_SUMMARY[action.type] as unknown as
      | ((a: Action) => string)
      | undefined;
    return summarize?.(action) ?? `▸ ${(action as { type: string }).type}`;
  }

  /**
   * Shared click pipeline for click / right-click / dblclick (ARCH-01):
   * resolve target → glide cursor → highlight → click via text-coords or
   * locator. Differences are only `button` / `clickCount` / highlight side.
   */
  private async performClick(
    action: { selector?: string; text?: string; scope?: string; offset?: { x: number; y: number } },
    opts: { button?: 'left' | 'right'; clickCount?: number },
  ): Promise<void> {
    const pos = await moveCursorToElement(this.page, {
      selector: action.selector,
      text: action.text,
      scope: action.scope,
      offset: action.offset,
    });
    if (action.text && !pos) {
      throw new Error(`click target not found or not visible (text: "${action.text}")`);
    }
    if (pos) {
      this.cursorX = pos.x;
      this.cursorY = pos.y;
    }
    await this.page.waitForTimeout(200);
    if (pos) {
      await showClickHighlight(this.page, pos.x, pos.y, opts.button === 'right' ? 'right' : 'left');
      await this.page.waitForTimeout(200);
    }
    if (action.text) {
      // Match the original three cases exactly: plain click passes NO options
      // object (tests lock `mouse.click(x, y)` arity); right/dbl pass only
      // their one defined key.
      const mouseOpts: { button?: 'left' | 'right'; clickCount?: number } = {};
      if (opts.button !== undefined) mouseOpts.button = opts.button;
      if (opts.clickCount !== undefined) mouseOpts.clickCount = opts.clickCount;
      if (pos) {
        if (Object.keys(mouseOpts).length > 0) {
          await this.page.mouse.click(pos.x, pos.y, mouseOpts);
        } else {
          await this.page.mouse.click(pos.x, pos.y);
        }
      }
    } else {
      const locOpts: {
        button?: 'left' | 'right';
        clickCount?: number;
        timeout: number;
        position?: { x: number; y: number };
      } = {
        timeout: 5_000,
        position: action.offset ? { x: action.offset.x, y: action.offset.y } : undefined,
      };
      if (opts.button !== undefined) locOpts.button = opts.button;
      if (opts.clickCount !== undefined) locOpts.clickCount = opts.clickCount;
      await this.page.locator(action.selector!).first().click(locOpts);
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

      case 'click':
        await this.performClick(action, {});
        break;

      case 'right-click':
        await this.performClick(action, { button: 'right' });
        break;

      case 'dblclick':
        await this.performClick(action, { clickCount: 2 });
        break;

      case 'hover': {
        const hoverSpec = { selector: action.selector, text: action.text, scope: action.scope };
        const hoverPos = await moveCursorToElement(this.page, hoverSpec);
        if (!hoverPos) {
          throw new Error(
            `hover target not found or not visible (${hoverSpec.text ? `text: "${hoverSpec.text}"` : `selector: ${hoverSpec.selector}`})`,
          );
        }
        this.cursorX = hoverPos.x;
        this.cursorY = hoverPos.y;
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
        if (targetX === undefined || targetY === undefined) {
          const hasTargetInput = action.selector !== undefined || action.text !== undefined;
          throw new Error(
            hasTargetInput
              ? `mouse-move target not found or not visible (selector: ${action.selector ?? '—'}${action.text ? `, text: ${action.text}` : ''})`
              : 'mouse-move requires x/y, selector, or text',
          );
        }
        const movement = this.resolveMovement(action.movement);
        if (movement === 'natural') {
          const points = naturalPath(this.cursorX, this.cursorY, targetX, targetY, {
            steps: action.steps,
          });
          await Promise.all([
            moveCursorNatural(this.page, points, action.duration),
            this.moveMouseAlongPath(points, action.duration ?? 300),
          ]);
        } else {
          await moveCursor(this.page, targetX, targetY);
          await this.page.mouse.move(targetX, targetY, { steps: action.steps ?? 10 });
        }
        this.cursorX = targetX;
        this.cursorY = targetY;
        break;
      }

      case 'mouse-click': {
        if (action.x === undefined || action.y === undefined) {
          throw new Error('mouse-click requires x and y');
        }
        const clickMovement = this.resolveMovement(action.movement);
        if (clickMovement === 'natural') {
          const points = naturalPath(this.cursorX, this.cursorY, action.x, action.y);
          await Promise.all([
            moveCursorNatural(this.page, points, action.duration),
            this.moveMouseAlongPath(points, action.duration ?? 300),
          ]);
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
          if (!from || !to) {
            throw new Error(
              `drag endpoint not resolved (from: ${from ? 'ok' : 'MISSING'}, to: ${to ? 'ok' : 'MISSING'})`,
            );
          }
          await this.page.mouse.move(from.x, from.y, { steps: 1 });
          await this.page.mouse.down();
          await this.page.mouse.move(to.x, to.y, { steps });
          await this.page.mouse.up();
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
        } else {
          throw new Error('wait-for requires selector, text, or fn');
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
            (el: any, opts: { dir: string; amount: number }) =>
              el.scrollBy(0, opts.dir === 'down' ? 200 * opts.amount : -200 * opts.amount),
            { dir: action.direction, amount: action.amount ?? 1 },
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
          if (!leaf) throw new Error(`Could not open panel "${panel}": no right leaf`);
          await leaf.setViewState({ type: panel, active: true });
          // reveal: setViewState alone leaves a collapsed right split hidden,
          // so the panel (and any cursor targeting it) never appears.
          app.workspace.revealLeaf(leaf);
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
          const mcDetail = mcSpec.text
            ? `text: "${mcSpec.text}"`
            : `selector: ${mcSpec.selector}`;
          if (mcMovement === 'natural') {
            const target = await resolveCursorTarget(this.page, mcSpec);
            if (!target) {
              throw new Error(`move-cursor-to target not found or not visible (${mcDetail})`);
            }
            const points = naturalPath(this.cursorX, this.cursorY, target.x, target.y);
            await Promise.all([
              moveCursorNatural(this.page, points, action.duration),
              this.moveMouseAlongPath(points, action.duration ?? 300),
            ]);
            this.cursorX = target.x;
            this.cursorY = target.y;
          } else {
            const pos = await moveCursorToElement(this.page, mcSpec);
            if (!pos) {
              throw new Error(`move-cursor-to target not found or not visible (${mcDetail})`);
            }
            this.cursorX = pos.x;
            this.cursorY = pos.y;
          }
        } else if (action.x !== undefined && action.y !== undefined) {
          if (mcMovement === 'natural') {
            const points = naturalPath(this.cursorX, this.cursorY, action.x, action.y);
            await Promise.all([
              moveCursorNatural(this.page, points, action.duration),
              this.moveMouseAlongPath(points, action.duration ?? 300),
            ]);
          } else {
            await moveCursor(this.page, action.x, action.y);
          }
          this.cursorX = action.x;
          this.cursorY = action.y;
        } else {
          throw new Error('move-cursor-to requires selector, text, or x/y');
        }
        break;
      }

      default: {
        const unknown = (action as { type: string }).type;
        throw new Error(
          `Unknown action type "${unknown}" — check the script for typos (see docs/scripting/actions.md)`,
        );
      }
    }
  }

  /** Inject title card into DOM without waiting for its duration. */
  async displayTitleCard(card: CardConfig): Promise<void> {
    await renderTitleCard(this.page, card);
  }

  /** Wait for the title card duration, then remove it (clock starts here —
   *  callers invoke this after the screencast is live, so the card is on
   *  screen for exactly the configured duration in the output). */
  async waitForTitleCard(card: CardConfig): Promise<void> {
    await waitAndRemoveTitleCard(this.page, card);
  }

  /** Show an end card. */
  async showEndCard(card: CardConfig): Promise<void> {
    await renderEndCard(this.page, card);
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
