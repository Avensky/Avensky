export type RadialPoint = { x: number; y: number; disabled?: boolean };
export type RadialDirection = "left" | "right" | "up" | "down";

const TAU = Math.PI * 2;
const OUTER_RADIUS = 49;
const INNER_RADIUS = 27;
const LABEL_RADIUS = 38;

function validCount(count: number) {
  return Number.isSafeInteger(count) && count >= 2;
}

function pointAt(angle: number, radius: number): RadialPoint {
  return { x: 50 + Math.sin(angle) * radius, y: 50 - Math.cos(angle) * radius };
}

const coordinate = (value: number) => Number(value.toFixed(4));
const svgPoint = ({ x, y }: RadialPoint) => `${coordinate(x)} ${coordinate(y)}`;

/** A clockwise annular sector in a 100 × 100 viewbox; index zero points up. */
export function radialSector(index: number, count: number) {
  if (!validCount(count) || !Number.isInteger(index) || index < 0 || index >= count)
    throw new RangeError("A radial sector needs a valid index and at least two sectors.");

  const step = TAU / count;
  const gap = Math.min(Math.PI / 225, step * 0.06);
  const middle = index * step;
  const start = middle - step / 2 + gap;
  const end = middle + step / 2 - gap;
  const outerStart = pointAt(start, OUTER_RADIUS);
  const outerEnd = pointAt(end, OUTER_RADIUS);
  const innerStart = pointAt(start, INNER_RADIUS);
  const innerEnd = pointAt(end, INNER_RADIUS);
  const path = `M ${svgPoint(outerStart)} A ${OUTER_RADIUS} ${OUTER_RADIUS} 0 0 1 ${svgPoint(outerEnd)} L ${svgPoint(innerEnd)} A ${INNER_RADIUS} ${INNER_RADIUS} 0 0 0 ${svgPoint(innerStart)} Z`;

  // Percentage polygons keep the pointer hit area circular at every CSS size.
  // Three-degree samples differ from the rendered arc by under 0.02 viewbox units.
  const samples = Math.ceil((end - start) / (Math.PI / 60));
  const outline: RadialPoint[] = [];
  for (let i = 0; i <= samples; i++) outline.push(pointAt(start + (end - start) * i / samples, OUTER_RADIUS));
  for (let i = samples; i >= 0; i--) outline.push(pointAt(start + (end - start) * i / samples, INNER_RADIUS));
  const clipPath = `polygon(${outline.map(({ x, y }) => `${coordinate(x)}% ${coordinate(y)}%`).join(", ")})`;
  return { path, clipPath, label: pointAt(middle, LABEL_RADIUS) };
}

/** x points right and y points down; both are relative to the wheel's half-size. */
export function radialIndexAt(
  x: number,
  y: number,
  count: number,
  { deadzone = 0.28, maxRadius = Infinity }: { deadzone?: number; maxRadius?: number } = {},
): number | null {
  if (!validCount(count) || !Number.isFinite(x) || !Number.isFinite(y) ||
    !Number.isFinite(deadzone) || deadzone < 0 || !(maxRadius > 0) ||
    (maxRadius !== Infinity && !Number.isFinite(maxRadius))) return null;
  const radius = Math.hypot(x, y);
  if (radius <= deadzone || radius > maxRadius) return null;
  const angle = (Math.atan2(x, -y) + TAU) % TAU;
  return Math.floor(angle / (TAU / count) + 0.5) % count;
}

/** Follow the visible layout, skipping unavailable choices; no hidden wraparound. */
export function radialNeighbor(
  current: number,
  direction: RadialDirection,
  points: readonly RadialPoint[],
): number | null {
  const origin = points[current];
  const vector = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[direction];
  if (!Number.isInteger(current) || !origin || !vector ||
    !Number.isFinite(origin.x) || !Number.isFinite(origin.y)) return null;
  let best: number | null = null;
  let bestScore = Infinity;
  points.forEach((point, index) => {
    if (index === current || point.disabled || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    const dx = point.x - origin.x, dy = point.y - origin.y;
    const forward = dx * vector[0] + dy * vector[1];
    if (forward <= 0.000001) return;
    // Favor a nearby, aligned target over jumping across the ring to a distant one.
    const sideways = dx * vector[1] - dy * vector[0];
    const score = forward + 2 * sideways * sideways / forward;
    if (score < bestScore - 0.000001) { best = index; bestScore = score; }
  });
  return best;
}
