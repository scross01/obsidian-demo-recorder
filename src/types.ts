export type Action =
  | { type: 'wait'; ms: number }
  | { type: 'type'; text: string; selector?: string; delay?: number }
  | { type: 'press'; key: string; repeat?: number }
  | { type: 'click'; selector: string; description?: string }
  | { type: 'right-click'; selector: string; description?: string; offset?: { x: number; y: number } }
  | { type: 'dblclick'; selector: string; description?: string }
  | { type: 'hover'; selector: string }
  | { type: 'mouse-move'; x: number; y: number; steps?: number }
  | { type: 'mouse-click'; x: number; y: number; button?: 'left' | 'right' }
  | { type: 'fill'; selector: string; text: string }
  | { type: 'select'; selector: string; value: string }
  | { type: 'drag'; from: string; to: string }
  | { type: 'wait-for'; selector?: string; fn?: string; timeout?: number }
  | { type: 'evaluate'; fn: string; description?: string }
  | { type: 'command'; id: string; description?: string }
  | { type: 'open-file'; name: string }
  | { type: 'focus-editor' }
  | { type: 'scroll'; selector: string; direction: 'up' | 'down'; amount?: number }
  | { type: 'scroll-to'; selector: string }
  | { type: 'overlay-show'; text: string; duration?: number }
  | { type: 'overlay-hide' }
  | { type: 'cursor-hide' }
  | { type: 'cursor-show' }
  | { type: 'screenshot'; name: string }
  | { type: 'transition'; style: 'fade' | 'cut' | 'dissolve'; duration?: number }
  | { type: 'open-command-palette' }
  | { type: 'open-switcher' }
  | { type: 'toggle-view' }
  | { type: 'focus-sidebar'; side: 'left' | 'right' }
  | { type: 'open-panel'; panel: string };

export interface Scene {
  id: string;
  name: string;
  actions: Action[];
  narration?: string;
  duration?: number;
  backgroundColor?: string;
}

export interface VideoScript {
  id: string;
  title: string;
  format: 'gif' | 'mp4';
  width: number;
  height: number;
  fps: number;
  scenes: Scene[];
  titleCard?: {
    text: string;
    subtitle?: string;
    duration?: number;
  };
  endCard?: {
    text: string;
    subtitle?: string;
    duration?: number;
  };
}

export interface RecorderConfig {
  outputDir: string;
  ffmpegPath?: string;
  enableTTS: boolean;
  ttsVoice?: string;
  showOverlays: boolean;
  overlayOpacity?: number;
  actionDelay: number;
  sceneDelay: number;
  screenshots: boolean;
}

export interface VaultConfig {
  files: Array<{ path: string; content: string }>;
  plugin?: {
    id: string;
    sourceDir: string;
  };
  settings?: Record<string, unknown>;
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
}

export function defineScript<T extends VideoScript>(script: T): T {
  return script;
}
