/**
 * Lucide icon mapping for timeline clips (plan 034 polish): each action type,
 * card, dead-time, and overlay clip draws one Lucide icon (lucide.dev, ISC)
 * instead of the ACTION_SUMMARY emoji — those emoji stay in CLI verbose
 * logging, where a terminal is the right home for them.
 *
 * Clip labels keep their text from ACTION_SUMMARY; the icon is drawn beside
 * the label by TimelineTab from this table. An action type added to types.ts
 * without an entry here falls back to CircleDashed — add it when you add the
 * action.
 */
import type { Component } from 'vue';
import {
  Braces,
  Camera,
  ChevronsUpDown,
  Clapperboard,
  Command,
  CornerDownLeft,
  Crosshair,
  CircleDashed,
  FileText,
  Hand,
  Hourglass,
  Keyboard,
  List,
  Locate,
  MousePointer2,
  MoveHorizontal,
  PanelLeft,
  PanelLeftOpen,
  PanelRight,
  Pause,
  PenLine,
  Power,
  Shuffle,
  Sparkles,
  SquarePen,
  Sun,
  Tag,
  Terminal,
  TextCursorInput,
  Timer,
  type LucideProps,
} from 'lucide-vue-next';
import type { Action } from '../../src/types.js';

export type IconComponent = Component<LucideProps>;

/** Icon per action type — keyed off the same union as ACTION_SUMMARY. */
export const ACTION_ICONS: Record<Action['type'], IconComponent> = {
  wait: Hourglass,
  type: Keyboard,
  press: CornerDownLeft,
  click: MousePointer2,
  'right-click': MousePointer2,
  dblclick: MousePointer2,
  hover: Hand,
  'mouse-move': Crosshair,
  'mouse-click': Crosshair,
  'move-cursor-to': Crosshair,
  fill: TextCursorInput,
  select: TextCursorInput,
  drag: MoveHorizontal,
  'wait-for': Timer,
  evaluate: Braces,
  command: Terminal,
  'open-file': FileText,
  'focus-editor': SquarePen,
  'open-and-focus': FileText,
  scroll: ChevronsUpDown,
  'scroll-to': Locate,
  'overlay-show': Tag,
  highlight: Sparkles,
  'overlay-hide': Tag,
  'cursor-hide': MousePointer2,
  'cursor-show': MousePointer2,
  screenshot: Camera,
  transition: Shuffle,
  'open-command-palette': Command,
  'open-switcher': List,
  'toggle-view': PanelLeft,
  theme: Sun,
  'toggle-plugin': Power,
  'focus-sidebar': PanelLeftOpen,
  'open-panel': PanelRight,
  'type-in-file': PenLine,
  breakpoint: Hand, // plan 091: "stop here" — Pause is taken by dead-time clips
};

/** Icon for non-action clips: cards, dead time. Overlay clips are actions. */
export const KIND_ICONS: Record<'card' | 'dead', IconComponent> = {
  card: Clapperboard,
  dead: Pause,
};

export function clipIcon(clip: {
  kind: 'card' | 'action' | 'dead' | 'overlay';
  action: Action | null;
}): IconComponent {
  if (clip.kind === 'card') return KIND_ICONS.card;
  if (clip.kind === 'dead') return KIND_ICONS.dead;
  if (clip.action) return ACTION_ICONS[clip.action.type] ?? CircleDashed;
  return CircleDashed;
}
