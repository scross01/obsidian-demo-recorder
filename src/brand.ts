/**
 * The CLI's branded 3-line header lockup (plan 048) — the same product mark
 * the docs nav renders, in terminal glyphs:
 *
 * ```
 * ╭─┬─╮ ──────────────────────
 * │≡│▶│ Obsidian Demo Recorder
 * ╰─┴─╯ ──────────────────────
 * ```
 *
 * Dependency-free by the repo's rule, and honest about the terminal: colour
 * only where a 256-colour palette is actually usable (NO_COLOR, non-TTY and
 * 16-colour terminals get plain text), box glyphs only in a UTF-8 locale
 * (`=|>` otherwise). Layout constants live here and nowhere else.
 */

/** Colour mode for CLI chrome. 'none' = no escapes emitted at all. */
export type ColorMode = 'none' | '256';

/** Pure capability probe — env and TTY are injectable so tests never mutate globals. */
export function colorMode(
  env: Record<string, string | undefined> = process.env,
  isTTY: boolean = !!process.stdout.isTTY,
): ColorMode {
  // 1-2: hard opt-outs. ODR_NO_BRAND is ours; NO_COLOR is the no-color.org
  // convention (present and non-empty means no colour).
  if (env.ODR_NO_BRAND) return 'none';
  if (env.NO_COLOR) return 'none';
  // 3: escape hatch for screenshots/tests — checked before the TTY test so
  // piping still colours.
  if (env.FORCE_COLOR && env.FORCE_COLOR !== '0') return '256';
  // 4: no terminal, no colour.
  if (!isTTY) return 'none';
  // 5: TERM=dumb or unset means "do not guess".
  if (!env.TERM || env.TERM === 'dumb') return 'none';
  // 6: a real 256-colour (or truecolor) terminal gets the measured palette.
  if (env.TERM.includes('256color') || env.COLORTERM === 'truecolor' || env.COLORTERM === '24bit') {
    return '256';
  }
  // 7: a 16-colour terminal — the brand rule is "leave the mark uncoloured",
  // the default foreground does the work. Deliberate, not an oversight.
  return 'none';
}

/** True when the box-drawing form should be used; false → the pure-ASCII form. */
export function useUtf8Box(env: Record<string, string | undefined> = process.env): boolean {
  if (env.ODR_NO_BRAND) return false;
  // The first set locale variable wins; LC_ALL overrides LC_CTYPE overrides LANG.
  for (const name of ['LC_ALL', 'LC_CTYPE', 'LANG'] as const) {
    const value = env[name];
    if (value) return /utf-?8/i.test(value);
  }
  // No locale signals at all — assume a modern UTF-8 terminal.
  return true;
}

// ── Layout constants (one place, no repetition) ────────────────────────────
// Column accounting: every row is BOX (5) + GAP (1) + tail (22) = 28 columns,
// so the block reads as a clean rectangle. (GAP was 2 until the operator
// reviewed the live output on 2026-10-03 — one space reads tighter beside a
// wordmark that already ends in a space-free run.)

const BOX = ['╭─┬─╮', '│≡│▶│', '╰─┴─╯'];
const BOX_ASCII = ['+-+-+', '|=|>|', '+-+-+'];
const GAP = ' ';
const WORDMARK_PLAIN = 'Obsidian ';
const WORDMARK_ACCENT = 'Demo Recorder';
const RULE_WIDTH = (WORDMARK_PLAIN + WORDMARK_ACCENT).length; // 22
const RULE = { utf8: '─', ascii: '-' } as const;
// 256-colour 99 = #875fff — measured on black 5.11 · #1e1e1e 4.06 · white 4.11
// (the only candidate clearing 4:1 on all three grounds; brand/ascii.md).
const VIOLET = '\x1b[38;5;99m';
// 256-colour 244 = #808080 — measured 5.32 / 4.22 / 3.95; the most even grey
// across grounds (highest floor: 3.95 on white).
const GREY = '\x1b[38;5;244m';
const RESET = '\x1b[0m';

// ── Status glyphs ─────────────────────────────────────────────────────────
// Monoline, monochrome, monospace-safe — no emoji. Every status line in the
// CLI draws from this one set so the output reads as one family:
//   ✓ success   ✗ failure   ! warning   ▸ progress/step   • list item
// Pictographic emoji (✅ ❌ ⚠️ 🔍 🎬 📦 …) render at platform-dependent sizes
// and colours, which is what made the output read as noise.
export const STATUS = {
  ok: '✓',
  fail: '✗',
  warn: '!',
  step: '▸',
  item: '•',
} as const;

/** The 3-line lockup, no trailing newline; '' when the header is disabled. */
export function brandHeader(opts?: { color?: boolean; utf8?: boolean }): string {
  if (process.env.ODR_NO_BRAND) return '';
  const color = opts?.color ?? colorMode() === '256';
  const utf8 = opts?.utf8 ?? useUtf8Box();
  const box = utf8 ? BOX : BOX_ASCII;
  const rule = (utf8 ? RULE.utf8 : RULE.ascii).repeat(RULE_WIDTH);
  // SGR state survives newlines, so each line carries its own reset — a
  // missing one bleeds violet into the rest of the output.
  const wrap = (s: string, code: string): string => (color ? code + s + RESET : s);

  return [
    wrap(box[0], VIOLET) + GAP + wrap(rule, GREY),
    wrap(box[1], VIOLET) + GAP + WORDMARK_PLAIN + wrap(WORDMARK_ACCENT, VIOLET),
    wrap(box[2], VIOLET) + GAP + wrap(rule, GREY),
  ].join('\n');
}

/** Prints the lockup plus a trailing blank line, or nothing at all. */
export function printBrandHeader(): void {
  const header = brandHeader();
  if (header) console.log(header + '\n');
}
