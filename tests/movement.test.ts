import { describe, it, expect } from 'vitest';
import { naturalPath, easeInOutCubic } from '../src/movement.js';

/**
 * Reference implementation — the ORIGINAL formulas copied verbatim from
 * runner.ts at baseline (59544fa). If `naturalPath` ever drifts from this,
 * the extraction failed and the DOM cursor would desync from the real mouse.
 */
function referencePath(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  numSteps = 25,
): Array<{ x: number; y: number }> {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const arc = Math.min(dist * 0.15, 40);
  const midX = (fromX + toX) / 2 + (-dy / (dist || 1)) * arc;
  const midY = (fromY + toY) / 2 + (dx / (dist || 1)) * arc;
  const ease = (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= numSteps; i++) {
    const t = ease(i / numSteps);
    const u = 1 - t;
    out.push({
      x: Math.round(u * u * fromX + 2 * u * t * midX + t * t * toX),
      y: Math.round(u * u * fromY + 2 * u * t * midY + t * t * toY),
    });
  }
  return out;
}

function maxPerpDeviation(
  pts: Array<{ x: number; y: number }>,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): number {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const len = Math.hypot(dx, dy) || 1;
  // perpendicular component of (p - from) relative to the from→to axis
  const perp = Math.abs((-dy * (pts[0].x - fromX) + dx * (pts[0].y - fromY)) / len);
  let max = 0;
  for (const p of pts) {
    const d = Math.abs((-dy * (p.x - fromX) + dx * (p.y - fromY)) / len);
    if (d > max) max = d;
  }
  void perp;
  return max;
}

describe('movement (ARCH-02 single source)', () => {
  it('horizontal path: 26 points, endpoints, reference equality', () => {
    const pts = naturalPath(0, 0, 100, 0);
    expect(pts.length).toBe(26);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 100, y: 0 });
    expect(pts).toEqual(referencePath(0, 0, 100, 0));
  });

  it('diagonal arc path matches reference point-for-point', () => {
    const pts = naturalPath(500, 500, 10, 900);
    expect(pts).toEqual(referencePath(500, 500, 10, 900));
    expect(pts[0]).toEqual({ x: 500, y: 500 });
    expect(pts[pts.length - 1]).toEqual({ x: 10, y: 900 });
  });

  it('arc never exceeds the 40px cap on a long path', () => {
    const pts = naturalPath(0, 0, 10000, 5000);
    expect(pts).toEqual(referencePath(0, 0, 10000, 5000));
    const dev = maxPerpDeviation(pts, 0, 0, 10000, 5000);
    expect(dev).toBeLessThanOrEqual(40.5); // rounding slack of 1px allowed
    expect(pts[pts.length - 1]).toEqual({ x: 10000, y: 5000 });
  });

  it('short path: arc proportional to distance (15%)', () => {
    const pts = naturalPath(0, 0, 100, 0);
    const dev = maxPerpDeviation(pts, 0, 0, 100, 0);
    // arc cap min(100*0.15, 40) = 15
    expect(dev).toBeLessThanOrEqual(15.5);
    expect(dev).toBeGreaterThan(5);
  });

  it('custom steps control point count', () => {
    const pts = naturalPath(0, 0, 50, 50, { steps: 10 });
    expect(pts.length).toBe(11);
    expect(pts).toEqual(referencePath(0, 0, 50, 50, 10));
  });

  it('degenerate: from === to → all points identical, no NaN', () => {
    const pts = naturalPath(120, 80, 120, 80);
    expect(pts.length).toBe(26);
    for (const p of pts) {
      expect(p.x).toBe(120);
      expect(p.y).toBe(80);
      expect(Number.isNaN(p.x)).toBe(false);
      expect(Number.isNaN(p.y)).toBe(false);
    }
  });

  it('easeInOutCubic endpoints and midpoint', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBeCloseTo(1, 10);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 10);
  });

  it('easeInOutCubic is monotonically non-decreasing on samples', () => {
    let prev = -Infinity;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = v;
    }
  });
});
