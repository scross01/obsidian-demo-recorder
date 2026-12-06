export type Action =
  | { type: 'wait'; ms: number }
  | { type: 'type'; text: string; selector?: string; delay?: number }
  | { type: 'press'; key: string; repeat?: number }
  | {
      type: 'click';
      selector?: string;
      text?: string;
      scope?: string;
      description?: string;
      offset?: { x: number; y: number };
    }
  | {
      type: 'right-click';
      selector?: string;
      text?: string;
      scope?: string;
      description?: string;
      offset?: { x: number; y: number };
    }
  | {
      type: 'dblclick';
      selector?: string;
      text?: string;
      scope?: string;
      description?: string;
      offset?: { x: number; y: number };
    }
  | { type: 'hover'; selector?: string; text?: string; scope?: string }
  | {
      type: 'mouse-move';
      x?: number;
      y?: number;
      selector?: string;
      text?: string;
      scope?: string;
      offset?: { x: number; y: number };
      steps?: number;
      movement?: 'linear' | 'natural';
      duration?: number;
    }
  | {
      type: 'mouse-click';
      x: number;
      y: number;
      button?: 'left' | 'right';
      movement?: 'linear' | 'natural';
      duration?: number;
    }
  | { type: 'fill'; selector: string; text: string }
  | { type: 'select'; selector: string; value: string }
  | {
      type: 'drag';
      from: string | { x: number; y: number };
      to: string | { x: number; y: number };
      steps?: number;
    }
  | { type: 'wait-for'; selector?: string; text?: string; fn?: string; timeout?: number }
  | { type: 'evaluate'; fn: string; description?: string }
  | { type: 'command'; id: string; description?: string }
  | { type: 'open-file'; name: string }
  | {
      /**
       * Focus the active editor. Without `position` the caret lands wherever
       * Obsidian puts it — plan 051: `focus-editor` clicks the editor's centre,
       * so the caret follows the click. `position` moves it deterministically
       * via Obsidian's Editor API before any typing happens.
       */
      type: 'focus-editor';
      position?: 'start' | 'end';
    }
  | { type: 'scroll'; selector: string; direction: 'up' | 'down'; amount?: number }
  | { type: 'scroll-to'; selector: string }
  | {
      /**
       * Show a keyboard annotation overlay (plan 055 adds the step chip).
       *
       * `step` renders a leading chip like the key chips (`3 / 7`), so a demo
       * stops hard-coding "Step 1:" into its own copy. Additive: hand-written
       * numbering in `text` stays valid and this stays a no-op when omitted.
       */
      type: 'overlay-show';
      text: string;
      duration?: number;
      /** 1-based step number rendered as a leading chip. */
      step?: number;
      /** Total steps, rendered as the chip's denominator. */
      total?: number;
      /**
       * Optional presentation override (plan 101). Additive: omitted renders
       * exactly today's theme-derived overlay. Closed set — unknown sub-keys
       * fail loud at validation. `fontSize` is px (default 18) and must be a
       * finite positive number; `color` defaults to var(--text-normal) and
       * `background` defaults to the theme-derived slab — both are arbitrary
       * CSS the author owns, honored verbatim via CSSOM `setProperty`, with
       * invalid values falling back per-property to the theme default (never
       * breaking layout, per the `src/cards.ts` precedent).
       */
      style?: {
        fontSize?: number;
        color?: string;
        background?: string;
      };
    }
  | {
      /**
       * Draw a short-lived ring + wash around an element — "look here"
       * (plan 054). Target resolution is the same visible-first rule clicks and
       * screenshot clips use, so it lands on the element a click would hit.
       * Non-blocking: the chrome animates in the page and the run continues.
       */
      type: 'highlight';
      selector?: string;
      text?: string;
      scope?: string;
      /** Lifetime in ms (default 1200). */
      duration?: number;
    }
  | { type: 'overlay-hide' }
  | { type: 'cursor-hide' }
  | { type: 'cursor-show' }
  | {
      type: 'screenshot';
      name: string;
      id?: string;
      /** Optional clip target: CSS selector (reuses the click target-resolution rules). */
      selector?: string;
      /** Optional clip target: text to find (smallest visible element containing it). */
      text?: string;
      /** Optional ancestor scope for `text` targeting. */
      scope?: string;
      /** Padding around the clip, clamped to the viewport. Uniform number or per-edge. */
      padding?: number | { top?: number; bottom?: number; left?: number; right?: number };
      /** Output format (default 'png'; extension follows: .png/.webp/.jpg). */
      format?: 'png' | 'webp' | 'jpeg';
      /** Compression quality 1-100 (default 90; only meaningful for webp/jpeg). */
      quality?: number;
    }
  | { type: 'transition'; style: 'fade' | 'cut' | 'dissolve'; duration?: number }
  | { type: 'open-command-palette' }
  | { type: 'open-switcher' }
  | { type: 'toggle-view'; mode?: 'source' | 'preview' }
  | {
      /**
       * Flip Obsidian's base theme mid-run (plan 053). `light`/`dark` are the
       * script-facing names; they map onto Obsidian's own config tokens
       * (`moonstone`/`obsidian`) at the call site — see SceneRunner.switchTheme.
       *
       * Composes with `setup.settings.themeMode`: the setup value seeds the
       * vault, and the last `theme` action wins for the rest of the run.
       */
      type: 'theme';
      /** Base mode flip. Optional when `theme` is set (plan 085); required on its own. */
      mode?: 'light' | 'dark';
      /**
       * Installed CSS theme name (plan 085). Selects a community theme via
       * `app.customCss.setTheme` — the theme must be installed by vault setup
       * (`setup.themes` or a seeded `.obsidian/themes/<name>/`); an uninstalled
       * name fails loud at run time. Composes with `mode`: set both to pin the
       * full look, or pass only `theme` to keep the current base mode.
       */
      theme?: string;
    }
  | {
      /**
       * Enable or disable a staged community plugin mid-run (plan 096).
       * The plugin must already be staged by `setup.plugins` (plan 095);
       * this action flips it at run time — e.g. demo a vault without the
       * plugin, then switch it on. Enable uses Obsidian's own load path
       * (the 1.13 localStorage gate + `loadPlugin`); disable unloads it.
       */
      type: 'toggle-plugin';
      /** Community plugin id or name, matched case-insensitively against staged plugins. */
      plugin: string;
      /** `true` loads+enables the plugin; `false` unloads+disables it. */
      enabled: boolean;
    }
  | { type: 'focus-sidebar'; side?: 'left' | 'right' }
  | { type: 'open-panel'; panel: string }
  | { type: 'open-and-focus'; name: string }
  | {
      /**
       * Debugging pause (plan 091). In `--preview` runs the runner stops,
       * prints `message` and waits for Enter in the terminal while the user
       * interacts with the live Obsidian window; the take resumes untouched.
       * In record mode the action is a silent no-op — breakpoints left in a
       * script never contaminate footage.
       */
      type: 'breakpoint';
      /** Optional note printed when the pause hits. */
      message?: string;
    }
  | { type: 'type-in-file'; name: string; text: string; delay?: number }
  | {
      type: 'move-cursor-to';
      selector?: string;
      text?: string;
      scope?: string;
      x?: number;
      y?: number;
      offset?: { x: number; y: number };
      movement?: 'linear' | 'natural';
      duration?: number;
    };

export interface Scene {
  id: string;
  name: string;
  actions: Action[];
  narration?: string;
  duration?: number;
  backgroundColor?: string;
}

export interface CardConfig {
  text: string;
  subtitle?: string;
  duration?: number;
  background?: string;
  color?: string;
  accentColor?: string;
  fontSize?: number;
  fontFamily?: string;
}

export interface ObsidianSettings {
  /** CSS theme name (maps to cssTheme in appearance.json) */
  theme?: string;
  /** Base theme mode: 'light' or 'dark' (maps to theme in appearance.json) */
  themeMode?: 'light' | 'dark';
  baseFontSize?: number;
  readableLineLength?: boolean;
  showFrontmatter?: boolean;
  [key: string]: unknown;
}

export interface ScriptSetup {
  vault?: {
    files?: Array<{ path: string; content: string }>;
  };
  /**
   * Community plugins to stage for the run (plan 095, rev. 2026-10-09).
   * A plain string installs from Obsidian's community index by plugin ID OR
   * display name (case-insensitive) during vault setup — directly from the
   * plugin's GitHub release, because the 1.13 settings window is invisible
   * to Playwright. An object with `sourceDir` copies a local build folder
   * into `.obsidian/plugins/<id>/` pre-launch instead. `enabled: false`
   * stages the files without registering them, so the plugin starts
   * disabled (pair with the `toggle-plugin` action to enable it mid-run).
   * `version` pins a GitHub release TAG (exact, v-prefixed, or v-stripped
   * all resolve); omitted installs the latest release. `sourceDir` +
   * `version` together is invalid — a local build IS its version — and
   * fails loud at record time.
   */
  plugins?: Array<string | { id: string; sourceDir?: string; enabled?: boolean; version?: string }>;
  pluginSettings?: Record<string, unknown>;
  /**
   * Themes to make available to the run (plan 085). A plain string installs a
   * community theme by name from its GitHub release during vault setup; an
   * object WITH `sourceDir` copies a local theme folder into
   * `.obsidian/themes/<name>/` BEFORE launch (Obsidian reads the themes dir at
   * startup, so local themes must be seeded pre-launch — measured in the
   * plan-085 probe); an object WITH `version` (and no `sourceDir`) pins a
   * community release TAG — exact, v-prefixed, or v-stripped all resolve.
   * `sourceDir` + `version` together is invalid — a local build IS its
   * version — and fails loud at record time.
   */
  themes?: Array<string | { name: string; sourceDir: string } | { name: string; version: string }>;
  settings?: ObsidianSettings;
  corePlugins?: Record<string, boolean>;
  windowSize?: { width: number; height: number };
  hideLeftSidebar?: boolean;
  hideRightSidebar?: boolean;
  hideRibbon?: boolean;
  hideStatusBar?: boolean;
}

export interface StillnessConfig {
  /** 'only' = capture stills without video; 'with-video' = today's behavior (default). */
  mode?: 'only' | 'with-video';
  /** Device scale factor for stills capture (plan 031 implements capture; validated here). */
  scale?: number;
}

export interface VideoScript {
  id: string;
  title: string;
  format: 'gif' | 'mp4';
  width: number;
  height: number;
  fps: number;
  scenes: Scene[];
  macros?: Record<string, (...args: any[]) => Action[]>;
  titleCard?: CardConfig;
  endCard?: CardConfig;
  settings?: ObsidianSettings;
  corePlugins?: Record<string, boolean>;
  setup?: ScriptSetup;
  stills?: StillnessConfig;
}

export interface BackgroundPadding {
  /** Pixels of desktop visible above the recording. */
  top: number;
  /** Pixels of desktop visible below the recording. */
  bottom: number;
  /** Pixels of desktop visible to the left of the recording. */
  left: number;
  /** Pixels of desktop visible to the right of the recording. */
  right: number;
}

export interface BackgroundConfig {
  /** Path to desktop wallpaper image. Omit to use color fallback. */
  imagePath?: string;
  /** Solid color fallback when no imagePath is given (e.g. "#2e2e2e"). */
  color?: string;
  /** Enable window drop shadow (default: true). */
  shadow?: boolean;
  /** Background padding around the recording. A single number applies uniformly.
   *  Accepts a number (uniform) or an object with top/bottom/left/right (default: 40). */
  padding?: number | BackgroundPadding;
  /** gblur sigma for shadow (default: 12). */
  shadowBlur?: number;
  /** Shadow opacity 0-1 (default: 0.45). */
  shadowOpacity?: number;
  /** Shadow horizontal offset in px (default: 6). */
  shadowOffsetX?: number;
  /** Shadow vertical offset in px (default: 6). */
  shadowOffsetY?: number;
}

export type LogLevel = 'quiet' | 'normal' | 'verbose';

export interface RecorderConfig {
  outputDir: string;
  ffmpegPath?: string;
  showOverlays: boolean;
  /** Show the DOM cursor overlay (default: true; `--no-cursor` sets false). */
  showCursor?: boolean;
  actionDelay: number;
  sceneDelay: number;
  screenshots: boolean;
  logLevel?: LogLevel;
  movement?: 'linear' | 'natural';
  /** Stills-only mode: no title/end cards, no cursor/overlays, no video pipeline. */
  stillsOnly?: boolean;
  /** Device scale factor for stills capture (plan 031): >1 wraps captures in a
   *  CDP device-metrics override with a loud 1× fallback when the build refuses. */
  stillsScale?: number;
  /** Plan 091: preview mode — `breakpoint` actions pause for interaction and
   *  wait for Enter in the terminal. In record mode they are silent no-ops. */
  preview?: boolean;
  /** Plan 091: test seam — the resume implementation. Defaults to the exported
   *  `waitForEnter` (terminal Enter; resolves immediately on non-TTY stdin). */
  waitForEnter?: () => Promise<void>;
}

export interface VaultConfig {
  files: Array<{ path: string; content: string }>;
  plugin?: {
    id: string;
    sourceDir: string;
  };
  /** Local theme folders copied into `.obsidian/themes/<name>/` at setup (plan 085). */
  themes?: Array<{ name: string; sourceDir: string }>;
  settings?: Record<string, unknown>;
  corePlugins?: Record<string, boolean>;
}

export interface HarnessConfig {
  vaultDir: string;
  userDataDir: string;
  cdpPort: number;
  obsidianPath?: string;
  obsidianCommand?: string;
  width: number;
  height: number;
  fps: number;
  outputPath: string;
  pluginTimeout?: number;
  frameDuplication?: boolean;
  logLevel?: LogLevel;
  /** libx264 CRF (lower = higher quality / larger file). Default 23. */
  crf?: number;
  /** libx264 preset (ultrafast…medium). Default 'ultrafast'. */
  preset?: string;
  /** CDP readiness deadline in ms. Default 60_000; tests use a short value. */
  cdpTimeoutMs?: number;
  /** Called from the signal handler after cleanup (e.g. remove temp dirs). */
  onInterrupt?: () => Promise<void>;
  /** Desktop background image/color behind the recording. */
  background?: BackgroundConfig;
}

export function macros<T extends (...args: any[]) => Action[]>(
  fn: T,
  ...args: Parameters<T>
): ReturnType<T> {
  return fn(...args) as ReturnType<T>;
}

export function defineScript<T extends VideoScript>(script: T): T {
  return script;
}
