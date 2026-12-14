import type { LanePoint } from "./drivingLanes.ts";

/** Dry-road targets for the editor driver, in m/s. Sample by distance so
 * changing the number of lane connectors doesn't change the braking plan. */
export function lapPace(length: number, sample: (metres: number) => LanePoint) {
  const count = Math.min(8192, Math.max(12, Math.ceil(length / 2))), step = length / count;
  const points = Array.from({length: count}, (_, i) => sample(i * step));
  const offset = Math.min(Math.floor(count / 4), Math.max(1, Math.round(6 / step)));
  const speeds = points.map((p, i) => {
    const a = points[(i + count - offset) % count], b = points[(i + offset) % count];
    const ux = p.x - a.x, uz = p.z - a.z, vx = b.x - p.x, vz = b.z - p.z;
    const before = Math.max(.001, Math.hypot(ux, uz)), after = Math.max(.001, Math.hypot(vx, vz));
    const run = (before + after) / 2;
    const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) / run;
    const gradeIn = (p.y - a.y) / before, gradeOut = (b.y - p.y) / after;
    const vertical = Math.abs(gradeOut - gradeIn) / run;
    // Reserve grip for steering, limit suspension load changes through dips
    // and crests, and cap the preview at 144 km/h on open straights.
    return Math.max(3, Math.min(40, Math.sqrt(4 / turn), Math.sqrt(4.5 / vertical)));
  });
  // v² = u² + 2as. The second pass brings braking across the start stripe.
  for (let j = count * 2 - 1; j >= 0; j--) {
    const i = j % count, next = (i + 1) % count;
    const grade = (points[next].y - points[i].y) / step;
    const deceleration = Math.max(1, 3.2 + 9.81 * grade);
    speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[next] ** 2 + 2 * step * deceleration));
  }
  function target(metres: number) {
    const at = metres / step, i = Math.floor(at) % count;
    return speeds[i] + (speeds[(i + 1) % count] - speeds[i]) * (at - Math.floor(at));
  }
  // A standing start cannot reach every local speed limit. Only mark
  // sustained braking that the preview can actually approach, ignoring
  // small fluctuations between road segments on a steady curve.
  const reachable = [0];
  for (let i = 1; i < count; i++)
    reachable.push(Math.min(speeds[i], Math.sqrt(reachable[i - 1] ** 2 + 2 * 3.5 * step)));
  const braking = points.flatMap((a, i) => {
    const j = (i + 1) % count, b = points[j];
    const ahead = Math.min(count - 1, i + 2 * offset);
    const slowing = reachable[i] > reachable[j] && reachable[i] - reachable[ahead] > 1;
    return slowing ? [`M${a.x.toFixed(2)} ${a.z.toFixed(2)}L${b.x.toFixed(2)} ${b.z.toFixed(2)}`] : [];
  }).join("");
  return { target, braking };
}
