import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

/** Two edges of each cross-section, in the object's normalized local space.
 * The saved stations are the source for both visible and authoritative meshes.
 * No hidden collision boxes or independently resampled physics curve exist. */
export type RoadSection = [V3, V3];
export type RoadSurface = { version: 1; sections: RoadSection[]; thickness: number };
export type RoadCurve = { point: (t: number) => V3; tangent: (t: number) => V3 };
export type RoadRibbonOptions = {
  width: number;
  thickness?: number;
  color?: string;
  /** Radians of banking about the forward tangent; zero keeps both edges level. */
  bank?: (t: number) => number;
  chordError?: number;
  maxStep?: number;
};
export const ROAD_SURFACE_MAX_SECTIONS = 257;
/** Global saved/rendered/physical ribbon complexity, separate from the legacy
 * shape count. Mirrors world/road_surface.rs; each station adds four vertices
 * and fewer than eight triangles, even when collision is disabled. */
export const MAX_ROAD_SURFACE_STATIONS = 16_384;
const add = (a: V3, b: V3): V3 => a.map((n, i) => n + b[i]) as V3;
const sub = (a: V3, b: V3): V3 => a.map((n, i) => n - b[i]) as V3;
const mul = (a: V3, n: number): V3 => a.map(v => v * n) as V3;
const dot = (a: V3, b: V3) => a.reduce((n, v, i) => n + v * b[i], 0);
const length = (a: V3) => Math.hypot(...a);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => mul(a, 1 / length(a));
const lerp = (a: V3, b: V3, t: number): V3 => add(a, mul(sub(b, a), t));
const finite = (p: unknown): p is V3 => Array.isArray(p) && p.length === 3 && p.every(n => typeof n === "number" && Number.isFinite(n));

export function validateRoadSurface(value: unknown): asserts value is RoadSurface {
  const surface = value as RoadSurface | undefined;
  if (!surface || surface.version !== 1 || !Array.isArray(surface.sections) ||
    surface.sections.length < 2 || surface.sections.length > ROAD_SURFACE_MAX_SECTIONS ||
    !Number.isFinite(surface.thickness) || surface.thickness <= 0 || surface.thickness > 1)
    throw Error("Invalid continuous road surface");
  for (const section of surface.sections) {
    if (!Array.isArray(section) || section.length !== 2 || section.some(p => !finite(p) || p.some(n => Math.abs(n) > 2)) || length(sub(section[1], section[0])) < 1e-5)
      throw Error("Invalid road cross-section");
  }
  // Upward winding and a nonzero area reject folded/self-crossing adjacent
  // stations before they reach a native collision builder.
  for (let i = 1; i < surface.sections.length; i++) {
    const [a, b] = surface.sections[i - 1], [c, d] = surface.sections[i];
    if (cross(sub(c, a), sub(b, a))[1] <= 1e-9 || cross(sub(c, b), sub(d, b))[1] <= 1e-9)
      throw Error("Road stations must advance without folding");
  }
}

/** Closed, welded strip. Ordering is mirrored exactly in world/road_surface.rs. */
export function roadSurfaceMesh(surface: RoadSurface) {
  const vertices: V3[] = surface.sections.flatMap(([left, right]) => [left, right,
    add(left, [0, -surface.thickness, 0]), add(right, [0, -surface.thickness, 0])]);
  const indices: [number, number, number][] = [];
  for (let i = 0; i + 1 < surface.sections.length; i++) {
    const a = i * 4, b = a + 4;
    indices.push([a, b, a + 1], [a + 1, b, b + 1],
      [a + 2, a + 3, b + 2], [a + 3, b + 3, b + 2],
      [a, a + 2, b], [a + 2, b + 2, b],
      [a + 1, b + 1, a + 3], [a + 3, b + 1, b + 3]);
  }
  const end = vertices.length - 4;
  indices.push([0, 1, 2], [1, 3, 2], [end, end + 2, end + 1], [end + 1, end + 2, end + 3]);
  return { vertices, indices };
}

export function roadWorldSections(item: LayoutObject): RoadSection[] {
  if (!item.roadSurface) return [];
  const yaw = item.yaw * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
  const world = (p: V3): V3 => {
    const [x, y, z] = p.map((n, i) => n * item.size[i]);
    return [item.position[0] + c * x + s * z, item.position[1] + y, item.position[2] - s * x + c * z];
  };
  return item.roadSurface.sections.map(([a, b]) => [world(a), world(b)]);
}

/** Adaptive sampling checks the center and both edges at quarter stations.
 * The 2 m spacing and 1 degree tangent guards also bound support-normal jumps.
 * Exact shared endpoints are kept when chunks split; there are no overlapping
 * top faces, step-like transverse caps, or independent render/physics LODs. */
export function roadRibbonFromCurve(id: string, name: string, curve: RoadCurve, options: RoadRibbonOptions): LayoutObject[] {
  const { width, thickness = .4, chordError = .01, maxStep = 2 } = options;
  if (![width, thickness, chordError, maxStep].every(Number.isFinite) || width < 4 || width > 96 ||
    thickness < .1 || thickness > 2 || chordError < .001 || chordError > .05 || maxStep < .25 || maxStep > 4)
    throw Error("Invalid road width, thickness or curve precision");
  type Sample = { t: number; center: V3; tangent: V3; edges: RoadSection };
  const sample = (t: number): Sample => {
    const center = curve.point(t), raw = curve.tangent(t), bank = options.bank?.(t) ?? 0;
    if (!finite(center) || !finite(raw) || Math.hypot(raw[0], raw[2]) < 1e-7 ||
      Math.abs(raw[1]) / Math.hypot(raw[0], raw[2]) > .300001 || !Number.isFinite(bank) || Math.abs(bank) > Math.PI / 6)
      throw Error("Road needs a finite tangent, grade at most 30% and bank at most 30°");
    const tangent = unit(raw), right = unit([raw[2], 0, -raw[0]]), up = cross(tangent, right);
    const offset = mul(add(mul(right, Math.cos(bank)), mul(up, Math.sin(bank))), width / 2);
    return { t, center, tangent, edges: [sub(center, offset), add(center, offset)] };
  };
  const stations: Sample[] = [sample(0)];
  const refine = (a: Sample, b: Sample, depth: number) => {
    const checks = [.25, .5, .75].map(f => sample(a.t + (b.t - a.t) * f));
    let error = 0;
    checks.forEach((p, i) => {
      const f = (i + 1) / 4;
      error = Math.max(error, length(sub(p.center, lerp(a.center, b.center, f))),
        ...p.edges.map((edge, side) => length(sub(edge, lerp(a.edges[side], b.edges[side], f)))));
    });
    const resolved = error <= chordError && length(sub(b.center, a.center)) <= maxStep &&
      dot(a.tangent, b.tangent) >= Math.cos(Math.PI / 180);
    if (resolved) { stations.push(b); return; }
    if (depth >= 20 || stations.length > 16384) throw Error("Road curve is too complex; shorten the section");
    refine(a, checks[1], depth + 1); refine(checks[1], b, depth + 1);
  };
  // Seed 16 intervals so closed/looping curves cannot alias a single chord.
  for (let i = 0; i < 16; i++) refine(stations.at(-1)!, sample((i + 1) / 16), 0);
  const result: LayoutObject[] = [];
  const bounds = (entries: Sample[]) => {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const sample of entries) for (const p of sample.edges) for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], p[axis] - (axis === 1 ? thickness : 0));
      max[axis] = Math.max(max[axis], p[axis]);
    }
    return { min, max };
  };
  let first = 0;
  while (first < stations.length - 1) {
    let end = first + 1;
    while (end + 1 < stations.length && end - first + 2 <= ROAD_SURFACE_MAX_SECTIONS) {
      const { min, max } = bounds(stations.slice(first, end + 2));
      if (max.some((n, i) => n - min[i] > 480)) break;
      end++;
    }
    const entries = stations.slice(first, end + 1), { min, max } = bounds(entries);
    const position: V3 = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
    const size = max.map((n, i) => Math.max(.02, n - min[i])) as V3;
    const local = (p: V3): V3 => p.map((n, i) => (n - position[i]) / size[i]) as V3;
    const roadSurface: RoadSurface = { version: 1, thickness: thickness / size[1], sections: entries.map(p => p.edges.map(local) as RoadSection) };
    validateRoadSurface(roadSurface);
    result.push({ id: `${id}-${result.length}`, name, piece: "continuous-road", position, size, yaw: 0,
      color: options.color ?? "#414b54", locked: false, solid: true, parts: [], roadSurface });
    first = end;
  }
  return result;
}

/** Cubic Hermite interpolation uses one tangent per control point, preserving
 * position and tangent/grade continuity. Analytic fixtures can use FromCurve to
 * retain their exact circular/elliptical shape instead of fitting control points. */
export function roadRibbonFromPoints(id: string, name: string, points: V3[], options: RoadRibbonOptions): LayoutObject[] {
  if (points.length < 2 || points.length > 1025 || points.some(p => !finite(p))) throw Error("Use 2–1025 road control points");
  const distances = points.slice(1).map((p, i) => length(sub(p, points[i])));
  if (distances.some(n => n < .25)) throw Error("Road control points must be at least 0.25 m apart");
  const tangents = points.map((p, i): V3 => {
    if (!i) return unit(sub(points[1], p));
    if (i === points.length - 1) return unit(sub(p, points[i - 1]));
    return mul(add(unit(sub(p, points[i - 1])), unit(sub(points[i + 1], p))), .5);
  });
  const accumulated = [0]; distances.forEach(d => accumulated.push(accumulated.at(-1)! + d));
  const total = accumulated.at(-1)!;
  const evaluate = (t: number, derivative: boolean): V3 => {
    const distance = Math.min(total, Math.max(0, t * total));
    let i = 0; while (i < distances.length - 1 && accumulated[i + 1] < distance) i++;
    const span = distances[i], u = (distance - accumulated[i]) / span, u2 = u * u, u3 = u2 * u;
    const weights = derivative ? [6 * u2 - 6 * u, 3 * u2 - 4 * u + 1, -6 * u2 + 6 * u, 3 * u2 - 2 * u] :
      [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2];
    return [0, 1, 2].map(axis => points[i][axis] * weights[0] + span * tangents[i][axis] * weights[1] +
      points[i + 1][axis] * weights[2] + span * tangents[i + 1][axis] * weights[3]) as V3;
  };
  return roadRibbonFromCurve(id, name, { point: t => evaluate(t, false), tangent: t => evaluate(t, true) }, options);
}
