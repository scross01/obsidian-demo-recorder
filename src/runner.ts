import { Page, CDPSession } from 'playwright';
import path from 'path';
import { mkdir, readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { Scene, Action, RecorderConfig, CardConfig } from './types.js';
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
} from './cursor.js';
import readline from 'readline';
import { showBreakpointOverlay } from './breakpoint-overlay.js';
import { formatActionSummary as formatSummary } from './action-summary.js';
import { showSpotlight, SPOTLIGHT_DEFAULT_DURATION_MS } from './spotlight.js';
import { normalizeFnString } from './fn-eval.js';

// Plan 034: the summary table moved to src/action-summary.ts (shared with the
// editor's timeline clip labels). Re-exported so existing consumers keep
// working; runner keeps no behavior of its own here.
export { ACTION_SUMMARY, formatActionSummary } from './action-summary.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IS_MAC = process.platform === 'darwin';

/**
 * Plan 091: the breakpoint resume surface — Enter on the terminal running the
 * preview. Injectable so tests can stub the pause; a per-call readline keeps
 * the runner free of lifecycle the CLI would have to clean up. Non-TTY stdin
 * (piped input, the editor's spawned preview) resolves immediately so a
 * breakpoint cannot hang an unattended run.
 */
export async function waitForEnter(stdin: NodeJS.ReadStream = process.stdin): Promise<void> {
  if (!stdin.isTTY) {
    return new Promise((resolve) => {
      // Give piped-but-live stdin one line; EOF (closed) resolves too.
      const onLine = (): void => {
        stdin.removeListener('readable', onReadable);
        resolve();
      };
      const onReadable = (): void => {
        const chunk = stdin.read();
        if (chunk !== null) onLine();
      };
      stdin.on('readable', onReadable);
      stdin.once('end', () => {
        stdin.removeListener('readable', onReadable);
        resolve();
      });
    });
  }
  const rl = readline.createInterface({ input: stdin, output: process.stderr, terminal: true });
  return new Promise<void>((resolve) => {
    rl.once('line', () => {
      rl.close();
      resolve();
    });
  });
}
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

/** Padding around a screenshot clip: uniform number or per-edge (BackgroundPadding semantics). */
export type ClipPadding = number | { top?: number; bottom?: number; left?: number; right?: number };

/**
 * One measured span on the capture clock (plan 061). `kind: 'action'` markers
 * carry the action's type; scene markers use actionIndex -1. Times are
 * milliseconds from video t=0 (the startRecording() call).
 */
export interface ActionTiming {
  kind: 'scene' | 'action';
  sceneIndex: number;
  actionIndex: number;
  type?: string;
  startMs: number;
  endMs: number;
}

export interface ClipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * One clip path, no branches (plan 031, Design decision 1): every capture
 * computes its clip rect here. `bounds: null` → full viewport. Padding expands
 * the rect and is clamped to `0,0,viewport.w,viewport.h` (R3.3) — clamped
 * values are fine, negative never.
 */
export function computeClipRect(
  bounds: ClipRect | null,
  viewport: { width: number; height: number },
  padding: ClipPadding = 0,
): ClipRect {
  if (!bounds) {
    return { x: 0, y: 0, width: viewport.width, height: viewport.height };
  }
  const p =
    typeof padding === 'number'
      ? { top: padding, bottom: padding, left: padding, right: padding }
      : padding;
  const x = Math.max(0, bounds.x - (p.left ?? 0));
  const y = Math.max(0, bounds.y - (p.top ?? 0));
  const right = Math.min(viewport.width, bounds.x + bounds.width + (p.right ?? 0));
  const bottom = Math.min(viewport.height, bounds.y + bounds.height + (p.bottom ?? 0));
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

/**
 * Resolve a screenshot clip target to its full bounding rect, or null when
 * unresolvable. Mirrors `resolveTargetBounds` (src/targeting.ts) rule for rule
 * — same text/scope/selector precedence, same smallest-visible-element choice,
 * and (since plan 052) the same first-VISIBLE-match rule for selector-only
 * specs — but returns the element's `getBoundingClientRect()` instead of a
 * center point, because clip math needs width/height (plan 031 deviation
 * approved by the operator: targeting.ts itself is out of scope and only
 * exposes the point).
 * Pure evaluate: no cursor movement, no DOM changes.
 */
export async function resolveClipBounds(
  page: Page,
  spec: { selector?: string; text?: string; scope?: string },
): Promise<ClipRect | null> {
  return page.evaluate((s: { selector?: string; text?: string; scope?: string }) => {
    if (s.text) {
      const root: Element = (s.scope && document.querySelector(s.scope)) || document.body;
      // Smallest visible element whose text contains `s.text` — identical
      // two-phase (textContent → innerText) walk to src/targeting.ts.
      let best: HTMLElement | null = null;
      let bestArea = Infinity;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const el = node as HTMLElement;
        const raw = el.textContent ?? '';
        if (!raw || raw.indexOf(s.text) === -1) continue;
        const t = el.innerText ?? '';
        if (t.indexOf(s.text) === -1) continue;
        const r = el.getBoundingClientRect();
        const area = r.width * r.height;
        if (area > 0 && area < bestArea) {
          bestArea = area;
          best = el;
        }
      }
      if (best) {
        let target: Element = best;
        if (s.selector) {
          const desc = best.querySelector(s.selector);
          if (desc) target = desc;
        }
        const rect = target.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
        }
      }
      return null;
    }
    if (s.selector) {
      // Visible-first (plan 052) — identical rule to resolveTargetBounds' selector
      // branch in src/targeting.ts: walk the matches, skip anything with an empty
      // rect or computed visibility:hidden, and take the first survivor. Obsidian
      // mounts hidden duplicates (reading mode's source view), so the first DOM
      // match is often an invisible copy — the clip then resolved to null and the
      // run failed with "screenshot target not found or not visible: …".
      const matches = document.querySelectorAll(s.selector);
      for (let i = 0; i < matches.length; i++) {
        const target = matches[i];
        if (!(target instanceof HTMLElement)) continue;
        const rect = target.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (getComputedStyle(target).visibility === 'hidden') continue;
        return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
      }
    }
    return null;
  }, spec);
}

/**
 * Read the real pixel width from a PNG's IHDR chunk (big-endian uint32 at byte
 * offset 16 — no image library needed). Returns null when the file is missing,
 * unreadable, or not a PNG (the density gate then stays silent instead of
 * guessing). Plan 031, Design decision 4 verification gate (R5.3).
 */
async function readPngWidth(filepath: string): Promise<number | null> {
  try {
    const buf = await readFile(filepath);
    if (buf.length < 24 || buf.readUInt32BE(12) !== 0x49484452) return null; // 'IHDR'
    return buf.readUInt32BE(16);
  } catch {
    return null;
  }
}

export class SceneRunner {
  private page: Page;
  private config: RecorderConfig;
  private log: ReturnType<typeof createLogger>;
  private screenshotIndex = 0;
  private cursorX = 0;
  private cursorY = 0;
  private cdpSession: CDPSession | null = null;
  /** Per-run flag (R5.3): once the 2× override proves ineffective, all later
   *  stills stay at 1× — a wrong-density file is never emitted silently. */
  private densityFallback = false;

  /**
   * Every capture this runner wrote, in order (plan 030: stable ids + manifest
   * input; plan 031 extends entries with capture metadata for plan 032's
   * manifest: format, capture-time pixel dimensions, effective density, and
   * the resolved clip selector).
   */
  readonly captures: Array<{
    id: string | null;
    name: string;
    file: string;
    format: 'png' | 'webp' | 'jpeg';
    width: number;
    height: number;
    density: number;
    clipSelector: string | null;
  }> = [];

  /**
   * Real wall-clock spans of every scene and action (plan 061), measured from
   * the capture clock origin set by markCaptureStart() — that is, video t=0,
   * the moment startRecording() was called. record.ts turns these into
   * `timeline.json`, which is what lets the editor's Review mode map the
   * board's ESTIMATED clip durations onto real video time. Estimates alone
   * drift (a click is assumed 400ms), so this is the difference between
   * "roughly where" and "where".
   *
   * A scene's span covers everything that scene consumed — its actions, its
   * hold, its per-scene screenshot and the trailing scene delay — so scenes
   * are contiguous and a gap between markers is real un-scripted time.
   */
  readonly timings: ActionTiming[] = [];

  /** Video t=0. Set by record.ts via markCaptureStart right after the
   *  screencast starts; until then every span would be relative to
   *  construction time, which means nothing. */
  private captureStartMs = 0;

  /** Per-run scene counter. Deliberately NOT the caller's `index` argument:
   *  passing that in would rename every screenshot (`scene-01-<id>` vs
   *  `scene-<id>`), changing every still file name and every manifest. */
  private sceneCursor = 0;

  /** Declare the capture clock origin (video t=0). */
  markCaptureStart(atMs: number): void {
    this.captureStartMs = atMs;
  }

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

  /** Run a single scene. */
  async runScene(scene: Scene, index?: number): Promise<void> {
    // Plan 061: measured spans for Review. The scene index comes from this
    // runner's own cursor, not the caller's `index` (see sceneCursor).
    const sceneIndex = this.sceneCursor++;
    const sceneStart = Date.now() - this.captureStartMs;

    for (const [actionIndex, action] of scene.actions.entries()) {
      const startMs = Date.now() - this.captureStartMs;
      await this.runAction(action);
      // The trailing actionDelay is real recorded time — it stays INSIDE the
      // action's span, so the next action starts exactly where this one ended.
      await this.page.waitForTimeout(this.config.actionDelay);
      // Plan 091: a record-mode breakpoint did nothing (dispatch returns
      // immediately) — the sidecar must not describe a phantom action. In
      // preview the pause is real, but preview never writes the sidecar.
      const silentSkip = action.type === 'breakpoint' && !this.config.preview;
      if (!silentSkip) {
        this.timings.push({
          kind: 'action',
          sceneIndex,
          actionIndex,
          type: action.type,
          startMs,
          endMs: Date.now() - this.captureStartMs,
        });
      }
    }

    if (scene.duration) {
      await this.page.waitForTimeout(scene.duration * 1000);
    }

    if (this.config.screenshots) {
      const label =
        index !== undefined
          ? `scene-${String(index + 1).padStart(2, '0')}-${scene.id}`
          : `scene-${scene.id}`;
      await this.screenshot({ name: label });
    }

    await this.page.waitForTimeout(this.config.sceneDelay);

    // Closed last so the span covers the hold, the screenshot and the scene
    // delay — i.e. everything this scene put on the tape.
    this.timings.push({
      kind: 'scene',
      sceneIndex,
      actionIndex: -1,
      startMs: sceneStart,
      endMs: Date.now() - this.captureStartMs,
    });
  }

  /** Format a brief summary of an action for CLI output. */
  private formatActionSummary(action: Action): string {
    return formatSummary(action);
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
    if (pos && !this.config.stillsOnly) {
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
      await this.visibleFirst(action.selector!).click(locOpts);
    }
  }

  /**
   * First VISIBLE match for a selector (plan 052).
   *
   * Obsidian keeps hidden duplicates mounted — in reading mode the hidden
   * `.markdown-source-view` renders its own copies of tables, callouts and
   * checkboxes — so a plain `.first()` targets an invisible element and
   * Playwright stalls on its actionability check until the action times out.
   * `filter({ visible: true })` is the same idiom `wait-for` already uses
   * (plan 033) and matches `resolveTargetBounds`' DOM-side rule exactly, so the
   * cursor, the ripple and the click all land on the same element.
   */
  private visibleFirst(selector: string) {
    return this.page.locator(selector).filter({ visible: true }).first();
  }

  /** Execute a single action. */
  async runAction(action: Action): Promise<void> {
    this.log('verbose', `    ${this.formatActionSummary(action)}`);
    switch (action.type) {
      case 'wait':
        await this.page.waitForTimeout(action.ms);
        break;

      case 'breakpoint': {
        // Plan 091 rev. 2026-10-08: the resume is an on-screen Continue pill
        // (top-right, chrome-only — never demo DOM), NOT terminal Enter: the
        // editor's spawned preview has no interactive stdin, and the user's
        // eyes are on Obsidian, not the CLI. Record/stills still skip silently.
        if (!this.config.preview) break;
        const note = action.message ? ` — ${action.message}` : '';
        this.log(
          'normal',
          `\n⏸ breakpoint${note}\n  Interact with the Obsidian window now — click Continue (top-right of the Obsidian window) to resume.`,
        );
        await showBreakpointOverlay(this.page, action.message);
        this.log('normal', '▶ resuming');
        break;
      }

      case 'type':
        if (action.selector) {
          const typePos = await moveCursorToElement(this.page, { selector: action.selector });
          if (typePos) {
            this.cursorX = typePos.x;
            this.cursorY = typePos.y;
          }
          await this.page.waitForTimeout(100);
          // Visible-first (plan 052): typing into a hidden duplicate is the same
          // failure as clicking one, and the cursor above now resolves visible-first.
          await this.visibleFirst(action.selector).click();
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
        // Plan 057: on macOS the context menu is drawn by the OS outside the
        // page, so it is never captured — the recording shows a green ripple
        // and nothing else. Warn at the moment of the mistake; the click still
        // runs (valid on Linux/Windows and for plugins that render their own
        // in-DOM menu). Read the platform at call time, not via the module-level
        // IS_MAC constant, so tests can stub process.platform for both halves.
        if (process.platform === 'darwin') {
          this.log(
            'normal',
            '! right-click on macOS: the context menu is drawn by the OS outside the page and is never captured — the recording shows a green ripple and nothing else. Prefer open-command-palette, open-panel, command, or an in-DOM menu via evaluate.',
          );
        }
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
        if (!this.config.stillsOnly) {
          await showClickHighlight(this.page, action.x, action.y, action.button ?? 'left');
          await this.page.waitForTimeout(200);
        }
        await this.page.mouse.click(action.x, action.y, {
          button: action.button ?? 'left',
        });
        break;
      }

      case 'fill':
        // Plan 088: fail loud like the hover/click guards — a missing target
        // previously surfaced as a silent Playwright timeout attributed to
        // nothing, leaving the rest of the run (and the render cache) looking
        // "done" with wrong footage.
        if (!(await this.visibleFirst(action.selector).isVisible())) {
          throw new Error(`fill target not found or not visible (selector: ${action.selector})`);
        }
        await this.visibleFirst(action.selector).fill(action.text);
        break;

      case 'select':
        // Plan 088: same guard as fill — an unresolvable select target must
        // stop the run with a plain, actionable error.
        if (!(await this.visibleFirst(action.selector).isVisible())) {
          throw new Error(`select target not found or not visible (selector: ${action.selector})`);
        }
        await this.visibleFirst(action.selector).selectOption(action.value);
        break;

      case 'drag': {
        const steps = action.steps ?? 10;
        if (typeof action.from === 'string' && typeof action.to === 'string') {
          // Visible-first (plan 052) on both endpoints — a drag whose anchor is
          // a hidden duplicate either stalls or drags nothing.
          await this.visibleFirst(action.from).dragTo(this.visibleFirst(action.to));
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
          await this.page
            .locator(action.selector)
            .filter({ visible: true })
            .first()
            .waitFor({ state: 'visible', timeout: action.timeout ?? 10_000 });
        } else if (action.text) {
          await this.page.waitForFunction((t) => document.body.innerText.includes(t), action.text, {
            timeout: action.timeout ?? 10_000,
          });
        } else if (action.fn) {
          // Plan 036: normalize definition-style fn strings to invoked
          // predicates, and put the timeout in the OPTIONS slot (third arg) —
          // the second slot is the evaluate arg, so the old call silently used
          // Playwright's 30s default.
          await this.page.waitForFunction(normalizeFnString(action.fn), undefined, {
            timeout: action.timeout ?? 10_000,
          });
        } else {
          throw new Error('wait-for requires selector, text, or fn');
        }
        break;

      case 'evaluate': {
        // Plan 036: same string trap as wait-for fn — a definition-style string
        // used to evaluate to a Function object without running its body.
        const result = await this.page.evaluate(normalizeFnString(action.fn));
        this.log(
          'verbose',
          `    ↳ evaluate → ${JSON.stringify(result)?.slice(0, 200) ?? 'undefined'}`,
        );
        break;
      }

      case 'command':
        await this.runCommand(action.id);
        break;

      case 'open-file':
        await this.openFile(action.name);
        break;

      case 'focus-editor':
        await this.focusActiveEditor(action.position);
        break;

      case 'scroll':
        // Visible-first (plan 052). Safe for off-screen targets: Playwright's
        // `visible` filter means "rendered with a non-empty box", not "inside
        // the viewport", so scrolling an off-screen element still works.
        await this.visibleFirst(action.selector).evaluate(
          (el: any, opts: { dir: string; amount: number }) =>
            el.scrollBy(0, opts.dir === 'down' ? 200 * opts.amount : -200 * opts.amount),
          { dir: action.direction, amount: action.amount ?? 1 },
        );
        break;

      case 'scroll-to':
        await this.visibleFirst(action.selector).scrollIntoViewIfNeeded();
        break;

      case 'overlay-show':
        if (this.config.showOverlays) {
          await showOverlay(
            this.page,
            action.text,
            action.duration,
            action.step,
            action.total,
            action.style,
          );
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
        await this.screenshot(action);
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

      case 'toggle-view': {
        // Probed against the real Obsidian build (plan 050): the reading-mode
        // command is `markdown:toggle-preview` — the `app:toggle-preview` id
        // this action used to execute does not exist in current builds, and
        // executeCommandById silently no-ops on unknown ids.
        //
        // `toggle-view` is ensure-mode, not blind-toggle (plan 050 review):
        // Obsidian keeps BOTH view containers mounted, so the action checks
        // which one is actually visible first. mode:'preview' is a no-op when
        // reading mode is already up; mode:'source' exits reading mode via
        // `markdown:toggle-preview` (the `editor:toggle-source` command only
        // toggles live-preview <-> raw source *within* editing, so it cannot
        // leave reading mode). Fail loud when a needed id is missing (Invariant 6).
        await this.page.evaluate(
          async (mode: string) => {
            const app = (window as any).app;
            const has = (id: string): boolean => !!app.commands.commands?.[id];
            const pick = (ids: string[]): string | undefined => ids.find((id) => has(id));
            const reading = Array.from(document.querySelectorAll('.markdown-reading-view')).some(
              (el: any) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length),
            );

            if (mode === 'preview') {
              if (reading) return; // already reading mode — nothing to do
              const id = pick(['markdown:toggle-preview', 'editor:toggle-preview']);
              if (!id) {
                throw new Error(
                  'toggle-view preview: no reading-mode command found (markdown:toggle-preview) — check the installed Obsidian build',
                );
              }
              app.commands.executeCommandById(id);
              return;
            }

            const id = reading
              ? pick(['markdown:toggle-preview', 'editor:toggle-preview'])
              : pick(['editor:toggle-source']);
            if (!id) {
              throw new Error(
                reading
                  ? 'toggle-view source: no reading-mode command found (markdown:toggle-preview) — check the installed Obsidian build'
                  : 'toggle-view source: no source-mode command found (editor:toggle-source) — check the installed Obsidian build',
              );
            }
            app.commands.executeCommandById(id);
          },
          action.mode === 'preview' ? 'preview' : 'source',
        );
        break;
      }

      case 'highlight': {
        // Reuses resolveClipBounds — the same visible-first, text/scope/selector
        // precedence rule the screenshot clip uses — so a highlight lands on
        // exactly the element a click or a clipped screenshot would (plan 054
        // asked to reuse plan 052's resolution, not fork a third copy).
        const bounds = await resolveClipBounds(this.page, {
          selector: action.selector,
          text: action.text,
          scope: action.scope,
        });
        if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
          const detail = action.text
            ? `text: "${action.text}"`
            : `selector: ${action.selector ?? '(none given)'}`;
          throw new Error(
            `highlight target not found or not visible (${detail}) — give a selector, text, or both`,
          );
        }
        await showSpotlight(this.page, {
          rect: bounds,
          // Only selector-targeted spotlights can re-track; a text match would
          // need the whole two-phase walk re-run per frame for no benefit.
          selector: action.selector,
          duration: action.duration ?? SPOTLIGHT_DEFAULT_DURATION_MS,
        });
        break;
      }

      case 'theme':
        await this.switchTheme(action);
        break;

      case 'toggle-plugin':
        await this.togglePlugin(action);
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
          const mcDetail = mcSpec.text ? `text: "${mcSpec.text}"` : `selector: ${mcSpec.selector}`;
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

  /**
   * Flip Obsidian's base theme mid-run (plan 053) and/or select an installed
   * community CSS theme (plan 085).
   *
   * Probed against the installed 1.13 build rather than assumed, because the
   * obvious implementation is a silent no-op. `app.changeTheme(v)` is
   * literally `vault.setConfig('theme', v)`, and its valid values are
   * Obsidian's own config tokens — `'moonstone'` (light), `'obsidian'` (dark),
   * `'system'`. It does NOT take `'light'`/`'dark'`: measured, an unrecognised
   * value returns normally, writes nothing usable, and leaves the vault on
   * whatever theme it already had. `changeTheme('light')` on a dark vault
   * therefore "works" by accident while `changeTheme('dark')` does nothing at
   * all — indistinguishable from success unless you check.
   *
   * Plan 085 probe: community themes go through `app.customCss.setTheme(name)`
   * (verified live — `vault.getConfig('cssTheme')` flipped AND the theme's CSS
   * landed in the page). `vault.setConfig('cssTheme', …)` alone updates the
   * config without loading the theme's CSS, so it is not the switch. Both
   * paths below verify their flip and never assume (Invariant 6); polling
   * happens on the Node side so no nested helper is declared inside a page
   * body (Invariant 2 — an inline arrow assigned to a const gets `__name`
   * -wrapped by esbuild and dies in the browser as `__name is not defined`).
   *
   * Cache: `computeCache` hashes the script source, so adding or removing a
   * `theme` action changes the key. A run that flips mid-run is one output,
   * keyed by the script that performs the flips — the key does not and should
   * not vary by flip position.
   */
  private async switchTheme(action: { mode?: 'light' | 'dark'; theme?: string }): Promise<void> {
    if (!action.mode && !action.theme) {
      throw new Error(
        'theme action does nothing: set "mode" (light/dark) or "theme" (an installed CSS theme name)',
      );
    }
    // Base mode first, CSS theme second — the community theme ends up the
    // topmost look when both are set in one action.
    if (action.mode) {
      await this.switchBaseTheme(action.mode);
    }
    if (action.theme) {
      await this.switchCssTheme(action.theme);
    }
  }

  /** Base-mode flip (plan 053, unchanged behavior). */
  private async switchBaseTheme(mode: 'light' | 'dark'): Promise<void> {
    // Script-facing names → Obsidian config tokens.
    const value = mode === 'light' ? 'moonstone' : 'obsidian';
    const expected = mode === 'light' ? 'theme-light' : 'theme-dark';

    await this.page.evaluate(
      (arg: { value: string; mode: string }) => {
        // Narrow cast rather than `(window as any)`: the rest of this file uses
        // `any` for Obsidian's untyped app object, but the theme API has a known
        // shape, so it can be typed exactly and keeps the warning count flat.
        const app = (window as { app?: { changeTheme?: (value: string) => void } }).app;
        if (!app || typeof app.changeTheme !== 'function') {
          throw new Error(
            `theme ${arg.mode}: this Obsidian build exposes no app.changeTheme() — runtime theme switching needs an Obsidian build with the app API (check the installed version)`,
          );
        }
        app.changeTheme(arg.value);
      },
      { value, mode },
    );

    // Bounded by attempts AND by wall clock: the attempt cap keeps the loop
    // from spinning freely if page.waitForTimeout ever resolves immediately.
    const deadline = Date.now() + 5_000;
    let current = '';
    for (let attempt = 0; attempt < 200 && Date.now() < deadline; attempt++) {
      current = await this.page.evaluate(
        () => document.body.className.match(/theme-\w+/)?.[0] ?? '',
      );
      if (current === expected) return;
      await this.page.waitForTimeout(25);
    }
    throw new Error(
      `theme ${mode}: Obsidian did not switch (still "${current || 'unset'}", expected "${expected}") — app.changeTheme("${value}") was accepted but had no effect on this vault`,
    );
  }

  /**
   * Select an installed community CSS theme (plan 085).
   *
   * Probe-verified switch: `app.customCss.setTheme(name)`. Two loud guards
   * bracket the call — the API must exist (older/simple builds) and the theme
   * must be installed (Obsidian silently ignores setTheme for an unknown
   * name, so the fail belongs HERE, before the silent no-op). The verify-poll
   * watches `vault.getConfig('cssTheme')`, the observable the probe showed
   * flipping — the same verified-flip contract as the base-mode path.
   */
  private async switchCssTheme(name: string): Promise<void> {
    // Plan 095: resolve the typed name (ci) or its kebab slug against the
    // installed keys and return the RESOLVED key — setup installs community
    // themes under the index's canonical name, so `theme: 'minimal'` must
    // find installed 'Minimal'. All declarations stay inside the evaluate
    // body (Invariant 2).
    const resolvedKey = await this.page.evaluate((themeName: string) => {
      const cc = (
        window as {
          app?: {
            customCss?: { themes?: Record<string, unknown>; setTheme?: (n: string) => void };
          };
        }
      ).app?.customCss;
      if (!cc || typeof cc.setTheme !== 'function') {
        throw new Error(
          `theme "${themeName}": this Obsidian build exposes no app.customCss.setTheme() — community themes need a build with the customCss API (check the installed version)`,
        );
      }
      const keys = Object.keys(cc.themes ?? {});
      const q = themeName.toLowerCase();
      return (
        keys.find((k) => k.toLowerCase() === q) ??
        keys.find((k) => k.toLowerCase().replace(/[^a-z0-9]+/g, '-') === q) ??
        null
      );
    }, name);
    if (!resolvedKey) {
      throw new Error(
        `theme "${name}" is not installed — install it via setup.themes (community name or a local { name, sourceDir } folder) before switching to it`,
      );
    }

    await this.page.evaluate((themeKey: string) => {
      // Narrow casts keep the `any` warning count flat (plan-053 pattern).
      const cc = (window as { app?: { customCss?: { setTheme?: (n: string) => void } } }).app
        ?.customCss;
      cc?.setTheme?.(themeKey);
    }, resolvedKey);

    const deadline = Date.now() + 5_000;
    let current = '';
    for (let attempt = 0; attempt < 200 && Date.now() < deadline; attempt++) {
      current = await this.page.evaluate(() => {
        const app = (
          window as {
            app?: {
              vault: {
                getConfig?: (key: string) => unknown;
                config?: { cssTheme?: unknown };
              };
            };
          }
        ).app;
        const cfg = app?.vault.getConfig
          ? app.vault.getConfig('cssTheme')
          : app?.vault.config?.cssTheme;
        return typeof cfg === 'string' ? cfg : '';
      });
      if (current.toLowerCase() === resolvedKey.toLowerCase()) return;
      await this.page.waitForTimeout(25);
    }
    throw new Error(
      `theme "${name}": Obsidian did not switch (cssTheme still "${current || 'unset'}") — app.customCss.setTheme("${resolvedKey}") was accepted but had no effect on this vault`,
    );
  }

  /**
   * Enable/disable a staged community plugin (plan 096, probe-verified
   * 2026-10-09: `app.plugins.manifests` lists staged-but-disabled plugins on
   * this build — manifests ∪ loaded is the resolution set).
   *
   * Same guard/act/verify shape as switchCssTheme: resolve loudly first
   * (an un-staged plugin is a setup error, not a runtime surprise), act
   * through Obsidian's own load/unload path, then poll-verify the LOADED set.
   * Invariant 2: every helper is declared inside its evaluate body.
   */
  private async togglePlugin(action: { plugin: string; enabled: boolean }): Promise<void> {
    const resolved = await this.page.evaluate((input: string) => {
      const app = (
        window as {
          app?: {
            plugins?: {
              manifests?: Record<string, unknown>;
              plugins?: Record<string, unknown>;
            };
          };
        }
      ).app;
      if (!app?.plugins) {
        throw new Error(
          `toggle-plugin "${input}": this Obsidian build exposes no app.plugins — plugin toggling needs a build with the plugins API (check the installed version)`,
        );
      }
      const keys = new Set([
        ...Object.keys(app.plugins.manifests ?? {}),
        ...Object.keys(app.plugins.plugins ?? {}),
      ]);
      const q = input.trim().toLowerCase();
      return [...keys].find((k) => k.toLowerCase() === q) ?? null;
    }, action.plugin);
    if (!resolved) {
      throw new Error(
        `toggle-plugin: plugin "${action.plugin}" is not staged in this vault — add it to setup.plugins (plan 095 stages plugins at vault setup; strings install from the community index, { id, sourceDir } copies a local build)`,
      );
    }

    if (action.enabled) {
      // Plan-036 proven path: the localStorage gate decides whether
      // loadPlugin actually loads; enablePluginAndSave resolves without
      // loading on the affected 1.13+ builds, so it is never the only step.
      await this.page.evaluate(async (id: string) => {
        const app = (
          window as {
            app?: {
              appId?: string;
              plugins?: { loadPlugin?: (p: string) => Promise<unknown> };
            };
          }
        ).app!;
        localStorage.setItem('enable-plugin-' + app.appId, 'true');
        // Await but do NOT return the loadPlugin result — it resolves to the
        // plugin instance, which Playwright cannot serialize.
        await app.plugins?.loadPlugin?.(id);
      }, resolved);
    } else {
      await this.page.evaluate(async (id: string) => {
        const app = (
          window as {
            app?: { plugins?: { disablePlugin?: (p: string) => Promise<unknown> } };
          }
        ).app;
        // Await-only for the same serialization reason as loadPlugin above.
        await app?.plugins?.disablePlugin?.(id);
      }, resolved);
    }

    // Poll-verify the LOADED set (same verified-flip contract as switchTheme).
    const deadline = Date.now() + 5_000;
    for (let attempt = 0; attempt < 200 && Date.now() < deadline; attempt++) {
      const loaded = await this.page.evaluate(
        (id: string) =>
          !!(window as { app?: { plugins?: { plugins?: Record<string, unknown> } } }).app?.plugins
            ?.plugins?.[id],
        resolved,
      );
      if (loaded === action.enabled) return;
      await this.page.waitForTimeout(25);
    }
    throw new Error(
      `toggle-plugin: plugin "${resolved}" did not ${action.enabled ? 'load' : 'unload'} within 5s — Obsidian accepted the call but the loaded set never changed (see docs/troubleshooting.md for the 1.13 enable-plugin gate)`,
    );
  }

  /** Run an Obsidian command by ID. */
  private async runCommand(commandId: string): Promise<void> {
    // Plan 036: fail fast on unknown ids — executing a command from a plugin
    // that never loaded used to be invisible (fail fast, explain plainly).
    await this.page.evaluate(async (id) => {
      const app = (window as any).app;
      if (!app.commands.commands?.[id]) throw new Error(`Unknown command id "${id}"`);
      app.commands.executeCommandById(id);
    }, commandId);
    await this.page.waitForTimeout(300);
  }

  /** Resolve a drag endpoint (string selector or {x,y} coordinates) to {x,y}. */
  private async resolveDragEndpoint(
    endpoint: string | { x: number; y: number },
  ): Promise<{ x: number; y: number } | null> {
    if (typeof endpoint !== 'string') return endpoint;
    const box = await this.visibleFirst(endpoint).boundingBox();
    if (!box) return null;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /**
   * Focus the active editor by trying multiple selectors.
   *
   * Returns whether a visible editor was found. `position` (plan 051) moves
   * the caret deterministically AFTER the focus click — without it the caret
   * lands wherever the click mapped to, which is how typing into a seeded note
   * ended up inside a callout and silently demoted it.
   */
  private async focusActiveEditor(position?: 'start' | 'end'): Promise<boolean> {
    let focused = false;
    for (const sel of EDITOR_SELECTORS) {
      const el = this.page.locator(sel).first();
      const visible = await el.isVisible().catch(() => false);
      if (visible) {
        await el.click();
        focused = true;
        break;
      }
    }
    if (position) {
      if (!focused) {
        throw new Error(
          `focus-editor position:'${position}' needs a visible editor — none of the known editor selectors matched (open a note first)`,
        );
      }
      await this.moveCaret(position);
    }
    return focused;
  }

  /**
   * Move the caret to the start or end of the active editor via Obsidian's
   * Editor API (plan 051).
   *
   * Not `activeEditor.cm.dispatch(...)` as plan 051 originally specified: the
   * installed build does not expose `cm` on the active editor at all (measured
   * 2026-10-03 — `ae.cm` is undefined), so CodeMirror's selection API is not
   * reachable from the page context. `editor.setCursor` is Obsidian's own
   * documented surface and needs no internals — and it reports failure through
   * a real exception instead of a silent no-op, which the fail-fast invariant
   * (AGENTS.md invariant 6) wants.
   *
   * The body references no module-scope helpers (Invariant 2) and throws with a
   * plain message rather than swallowing an unsupported editor.
   */
  private async moveCaret(position: 'start' | 'end'): Promise<void> {
    await this.page.evaluate((pos) => {
      const app = (window as any).app;
      const view = app?.workspace?.activeEditor;
      const editor = view?.editor;
      if (!editor || typeof editor.setCursor !== 'function') {
        throw new Error(
          `focus-editor position:'${pos}' is unsupported — the active view exposes no editor.setCursor (is this a non-markdown view?)`,
        );
      }
      if (pos === 'start') {
        editor.setCursor(0, 0);
        return;
      }
      const last = editor.lineCount() - 1;
      editor.setCursor(last, editor.getLine(last).length);
    }, position);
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

  /**
   * Take a screenshot. With a stable `id` the file is `<id>.<ext>`
   * (deterministic across runs and reorders, R2.1); without one, the
   * historical `NNN-name.png` numbering is preserved byte-for-byte.
   *
   * Plan 031 capture upgrade: an optional target (`selector`/`text`/`scope`)
   * clips the capture to the element's bounding rect (`padding` expands and is
   * clamped to the viewport); `format`/`quality` choose the encoder; and a
   * `stillsScale > 1` config wraps each capture in a CDP device-metrics
   * override with a loud per-run 1× fallback (R5.3) when the produced image's
   * real width proves the override ineffective.
   */
  private async screenshot(action: {
    name: string;
    id?: string;
    selector?: string;
    text?: string;
    scope?: string;
    padding?: number | { top?: number; bottom?: number; left?: number; right?: number };
    format?: 'png' | 'webp' | 'jpeg';
    quality?: number;
  }): Promise<void> {
    await mkdir(this.config.outputDir, { recursive: true });

    // Formats (R4): fail fast on unsupported runtime values — never silently
    // fall back to another format.
    const format = action.format ?? 'png';
    if (format !== 'png' && format !== 'webp' && format !== 'jpeg') {
      throw new Error(
        `screenshot format "${String(format)}" is not supported — use 'png', 'webp', or 'jpeg'`,
      );
    }
    const quality = action.quality ?? 90;
    if (
      action.quality !== undefined &&
      (!Number.isFinite(quality) || quality < 1 || quality > 100)
    ) {
      throw new Error(
        `screenshot quality must be between 1 and 100 (got ${String(action.quality)})`,
      );
    }

    // Clip target (R3.1/R3.2): resolve exactly like click/hover do — fail fast
    // with a plain error naming the target when unresolvable.
    let bounds: ClipRect | null = null;
    if (action.selector || action.text) {
      bounds = await resolveClipBounds(this.page, {
        selector: action.selector,
        text: action.text,
        scope: action.scope,
      });
      if (!bounds) {
        const target = action.text ? `"${action.text}"` : action.selector;
        throw new Error(`screenshot target not found or not visible: ${target}`);
      }
    }

    const viewport = await this.getViewport();
    const clip = computeClipRect(bounds, viewport, action.padding ?? 0);

    const ext = format === 'jpeg' ? '.jpg' : `.${format}`;
    const filename = action.id
      ? `${action.id}${ext}`
      : `${String(this.screenshotIndex++).padStart(3, '0')}-${action.name}${ext}`;
    const filepath = path.join(this.config.outputDir, filename);

    // png defaults omit type/quality entirely so un-configured captures stay
    // byte-identical to the plan-030 output.
    const opts: Record<string, unknown> = { path: filepath, clip, fullPage: false };
    if (format !== 'png') {
      opts.type = format;
      opts.quality = quality;
    }

    let density = 1;
    const scale = this.config.stillsScale ?? 1;
    if (scale > 1 && !this.densityFallback) {
      density = scale;
      opts.scale = 'device';
    }

    if (density > 1) {
      const session = await this.ensureCdpSession();
      const metrics = {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: density,
        mobile: false,
      };
      await session.send('Emulation.setDeviceMetricsOverride', metrics);
      try {
        await this.page.screenshot(opts as never);
      } finally {
        // Restore even on failure — a stuck override would corrupt every
        // later capture and the video pipeline itself.
        await session.send('Emulation.setDeviceMetricsOverride', {
          ...metrics,
          deviceScaleFactor: 1,
        });
      }
    } else {
      await this.page.screenshot(opts as never);
    }

    // Density verification gate (R5.3): prove the override took effect by
    // reading the PNG's real pixel width. Anything else → loud per-run 1×
    // fallback; never a silently wrong-density file.
    if (density > 1 && format === 'png') {
      const actualWidth = await readPngWidth(filepath);
      const expectedWidth = Math.round(clip.width * density);
      if (actualWidth !== null && actualWidth !== expectedWidth) {
        this.log('normal', '! 2× density unavailable on this build — falling back to 1×');
        this.densityFallback = true;
        density = 1;
      }
    }

    this.log('normal', `    • ${filename}`);
    this.captures.push({
      id: action.id ?? null,
      name: action.name,
      file: filename,
      format,
      width: Math.round(clip.width * density),
      height: Math.round(clip.height * density),
      density,
      clipSelector: action.selector ?? null,
    });
  }

  /** Viewport dims for clip math. connectOverCDP pages report the size set at
   *  launch (harness setViewportSize); the evaluate fallback keeps captures
   *  working if a build reports null. */
  private async getViewport(): Promise<{ width: number; height: number }> {
    const vp = this.page.viewportSize();
    if (vp) return vp;
    return await this.page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));
  }

  /** Lazily attach a CDP session to the page for the density override. */
  private async ensureCdpSession(): Promise<CDPSession> {
    if (!this.cdpSession) {
      this.cdpSession = await this.page.context().newCDPSession(this.page);
    }
    return this.cdpSession;
  }
}
