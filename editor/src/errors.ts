/**
 * Plan 090: map save-validation error strings to timeline clip keys so the
 * board can outline the offending actions. `validateScriptModel` prefixes
 * per-action errors with `scene N action M` (1-based, human-facing) — the
 * parser converts those into `sceneIndex:actionIndex` keys (0-based, model
 * space). Scene-level and meta errors carry no action part and never map.
 */
export function errorClips(errors: string[]): Set<string> {
  const out = new Set<string>();
  for (const err of errors) {
    const m = err.match(/^scene (\d+) action (\d+)/);
    if (m) out.add(`${Number(m[1]) - 1}:${Number(m[2]) - 1}`);
  }
  return out;
}
