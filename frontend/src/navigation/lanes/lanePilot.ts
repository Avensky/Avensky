import { distance, interpolate, type LanePoint } from "./drivingLanes.ts";
import { lapPace } from "./lapPace.ts";
import type { LaneCircuit } from "./quayCircuit.ts";
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function pilotCourse(circuit: Pick<LaneCircuit, "points">, paced = false) {
  let at = 0;
  const spans = circuit.points.slice(1).map((b, i) => {
    const a = circuit.points[i], length = distance(a, b), start = at;
    at += length;
    return { a, b, length, start, end: at };
  });
  function spanIndex(m: number) {
    let lo = 0, hi = spans.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (spans[mid].end < m)
        lo = mid + 1;
      else
        hi = mid;
    }
    return lo;
  }
  function sample(m: number) {
    const s = spans[spanIndex(m)];
    return interpolate(s.a, s.b, clamp((m - s.start) / s.length, 0, 1));
  }
  return { length: at, spans, spanIndex, sample, pace: paced ? lapPace(at, sample) : null };
}

export type PilotCourse = ReturnType<typeof pilotCourse>;

export type DriverPose = {
  x: number;
  z: number;
  yaw: number;
  speed: number;
};

export function startPilot(course: PilotCourse): DriverPose {
  const { a, b } = course.spans[0];
  return { x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), speed: 0 };
}
/** Pure pursuit reads the car's actual pose. A stopped or blocked car makes
 * no progress. Normalized controls can also feed an external simulation. */

export function driveLane(course: PilotCourse, car: DriverPose, previous: number) {
  let best = Infinity, metres = previous;
  for (let i = course.spanIndex(previous); i < course.spans.length; i++) {
    const s = course.spans[i];
    if (s.start > previous + 12)
      break;
    const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z;
    const t = clamp(((car.x - s.a.x) * dx + (car.z - s.a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const p = interpolate(s.a, s.b, t), gap = Math.hypot(car.x - p.x, car.z - p.z);
    if (gap < best) {
      best = gap;
      metres = Math.max(previous, s.start + t * s.length);
    }
  }
  const look = course.pace ? clamp(2.5 + car.speed * .45, 3, 16) : clamp(2.5 + car.speed * .25, 3, 6);
  const p = course.sample(metres + look), angle = Math.atan2(p.x - car.x, p.z - car.z) - car.yaw;
  const steering = clamp(Math.atan2(2 * 2.6 * Math.sin(angle), Math.max(1, Math.hypot(p.x - car.x, p.z - car.z))) / .68, -1, 1);
  const ahead = course.sample(metres + 13), bend = Math.abs(Math.sin(Math.atan2(ahead.x - p.x, ahead.z - p.z) - car.yaw));
  // Anticipate brake response without accelerating early out of a corner.
  const target = course.pace
    ? Math.min(course.pace.target(metres), course.pace.target(metres + car.speed * .4))
    : Math.max(3.1, 13 - 11 * Math.max(bend, Math.abs(steering)));
  return { metres, steering, paced: !!course.pace, throttle: clamp((target - car.speed) * .65, 0, 1), brake: clamp((car.speed - target) * .4, 0, 1),
    finished: metres >= course.length - .5 && Math.hypot(car.x - course.spans.at(-1)!.b.x, car.z - course.spans.at(-1)!.b.z) < 1.2 };
}
/** Editor bicycle model. The pilot steers and brakes; the preview never snaps it onto a lane. */

export function previewStep(car: DriverPose, control: ReturnType<typeof driveLane>, dt: number) {
  car.speed = Math.max(0, car.speed + (control.throttle * 3.5 - control.brake * 6.5 - (control.paced ? .02 : .10) * car.speed) * dt);
  car.yaw += car.speed / 2.6 * Math.tan(control.steering * .68) * dt;
  car.x += Math.sin(car.yaw) * car.speed * dt;
  car.z += Math.cos(car.yaw) * car.speed * dt;
}

export const linePoints = (points: LanePoint[]) => points.map(p => p.x.toFixed(2) + "," + p.z.toFixed(2)).join(" ");
