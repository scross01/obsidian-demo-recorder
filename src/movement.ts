export interface PathPoint {
  x: number;
  y: number;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Quadratic-bezier natural path with perpendicular arc capped at
 * min(15% of distance, 40px), ease-in-out cubic timing
 * (DESIGN.md "Cursor → Motion (natural)").
 *
 * Returns steps+1 points from `from` to `to` (inclusive), easing applied —
 * index i corresponds to time i/steps of the duration. Both the DOM cursor
 * and the real Playwright mouse consume this same array, so they cannot
 * drift apart by construction.
 */
export function naturalPath(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  options: { steps?: number; durationMs?: number } = {},
): PathPoint[] {
  const numSteps = options.steps ?? 25;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const arc = Math.min(dist * 0.15, 40);
  const midX = (fromX + toX) / 2 + (-dy / (dist || 1)) * arc;
  const midY = (fromY + toY) / 2 + (dx / (dist || 1)) * arc;

  const points: PathPoint[] = [];
  for (let i = 0; i <= numSteps; i++) {
    const t = easeInOutCubic(i / numSteps);
    const u = 1 - t;
    const px = Math.round(u * u * fromX + 2 * u * t * midX + t * t * toX);
    const py = Math.round(u * u * fromY + 2 * u * t * midY + t * t * toY);
    points.push({ x: px, y: py });
  }
  return points;
}
