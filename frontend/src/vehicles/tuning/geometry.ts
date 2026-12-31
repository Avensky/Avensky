import dimensions from "./dimensions.json" with { type: "json" };
import { factoryAxles } from "../tools/factoryWheelFit.ts";
import { stagingModelScale } from "../stagingModelScale.ts";
export type Axle = "front" | "rear";
export type Adjustments = { travel: number; offset: number; width: number; height: number };
export const limits = { travel: [-80, 80], offset: [-50, 65], width: [-30, 70], height: [-55, 75] } as const;
export const surfaces = ["Factory", "Pearl", "Carbon", "Brushed"] as const;
export type Surface = (typeof surfaces)[number];
export const baseAxle: Adjustments = { travel: 0, offset: 0, width: 0, height: 0 };
export const testLimits = {
  spring: [70, 160],
  damping: [20, 120],
  bias: [45, 85],
  brakes: [60, 175],
  drag: [20, 65],
  speed: [10, 120],
} as const;
export type Tune = { front: Adjustments; rear: Adjustments; surface: Surface } & Record<
  keyof typeof testLimits,
  number
>;
export const zero: Tune = {
  front: { ...baseAxle },
  rear: { ...baseAxle },
  surface: "Factory",
  spring: 100,
  damping: 62,
  bias: 62,
  brakes: 100,
  drag: 32,
  speed: 60,
};
export function validTune(t: unknown): t is Tune {
  if (!t || typeof t !== "object") return false;
  const values = t as Tune;
  const check = (obj: unknown, ranges: Record<string, readonly [number, number]>) =>
    !!obj &&
    typeof obj === "object" &&
    Object.entries(ranges).every(([k, [lo, hi]]) => {
      const v = (obj as Record<string, number>)[k];
      return Number.isInteger(v) && v >= lo && v <= hi;
    });
  return (
    check(values, testLimits) &&
    check(values.front, limits) &&
    check(values.rear, limits) &&
    surfaces.includes(values.surface)
  );
}
const shell = (model: string) => model === "stage-supra-1998" ? "supra-1998" : model;
export function hasProfile(model: string) {
  return Object.hasOwn(dimensions, shell(model));
}
export function profile(model: string) {
  if (!hasProfile(model)) throw Error("Unmeasured vehicle");
  const source = dimensions[shell(model) as keyof typeof dimensions];
  if (shell(model) === "supra-1998") {
    const scale = stagingModelScale(model);
    const axle = (a: {z:number;track:number;width:number}) => ({
      z: a.z * scale, track: (a.track + .034) * scale,
      width: a.width * scale,
    });
    return { ...source, width: source.width * scale, height: (source.height + .050) * scale,
      front: axle(source.front), rear: axle(source.rear) };
  }
  const mounts = factoryAxles.get(model);
  return mounts ? { ...source, front: { ...source.front, ...mounts.front },
    rear: { ...source.rear, ...mounts.rear } } : source;
}
export function axleFit(model: string, t: Tune, key: Axle) {
  const a = profile(model)[key],
    q = t[key];
  return {
    z: a.z + q.travel / 1000,
    track: a.track + (2 * q.offset) / 1000,
    width: a.width + q.width,
    scale: 1 + q.width / a.width,
  };
}
export function shift(model: string, t: Tune, key: Axle, side: number) {
  const q = t[key];
  const scale = stagingModelScale(model);
  return { x: (Math.sign(side) * q.offset) / (1000 * scale), z: q.travel / (1000 * scale), width: axleFit(model, t, key).scale };
}
// Offline chassis heights in metres from vehicle_setup.rs. The older Supra is a scale proxy.
const heights: Record<string, number> = {
  ae86: 0.5,
  cx30: 0.58,
  mini: 0.47,
  fortuner: 0.64,
  landcruiser: 0.67,
  sierra: 0.68,
  camaro: 0.53,
  charger70: 0.53,
  "supra-1998": 0.39,
  "stage-supra-1998": 0.408 * stagingModelScale("stage-supra-1998"),
};
export type TestInputs = {
  mass: number;
  brake_force: number;
  mu_base: number;
  front?: number;
  roadMM: number;
  spring?: number;
};
export function evaluate(model: string, t: Tune, s: TestInputs) {
  const p = profile(model),
    front = axleFit(model, t, "front"),
    rear = axleFit(model, t, "rear");
  const span = front.z - rear.z,
    cgZ = s.front !== undefined ? p.rear.z + ((p.front.z - p.rear.z) * s.front) / 100 : 0;
  const load = (cgZ - rear.z) / span;
  const cg =
    (heights[model] ?? 0.46) + (s.roadMM + t.front.height * load + t.rear.height * (1 - load)) / 1000;
  // Brake torque is split before axle grip limits. Solve m*a*h/L weight transfer analytically.
  const gravity = 9.81,
    mu = s.mu_base,
    b = t.bias / 100;
  const frontLimit = (mu * gravity * load) / Math.max(0.0001, b - (mu * cg) / span);
  const rearLimit = (mu * gravity * (1 - load)) / (1 - b + (mu * cg) / span);
  const available = (s.brake_force * t.brakes) / 100 / s.mass;
  const decel = Math.min(available, frontLimit, rearLimit);
  const limiting = decel === available ? "Brakes" : decel === frontLimit ? "Front grip" : "Rear grip";
  const projected = p.height * p.width * 0.82;
  const cda = (t.drag / 100) * projected,
    k = 0.5 * 1.225 * cda;
  const speed = t.speed * 0.44704;
  const stop = (s.mass / (2 * k)) * Math.log1p((k * speed ** 2) / (s.mass * decel));
  const drag = k * speed ** 2;
  const stiffness = (t.spring / 100) * (1 + (s.spring ?? 0) * 0.1);
  const freq = 1.55 * Math.sqrt(stiffness);
  return {
    front,
    rear,
    span,
    load,
    cg,
    cgZ,
    brakingLoad: load + (decel * cg) / (gravity * span),
    decel,
    stop,
    drag,
    cda,
    projected,
    limiting,
    freq,
    dragHP: (drag * speed) / 745.7,
    rollFraction: (cg / ((front.track + rear.track) * 0.5)) * 0.5,
    outer: Math.max(...(["front", "rear"] as const).map((a) => t[a].offset + t[a].width / 2)),
    inner: Math.max(...(["front", "rear"] as const).map((a) => -t[a].offset + t[a].width / 2)),
  };
}
// Damped step response to releasing a 32 mm compression, including critical and overdamped cases.
export function settle(seconds: number, freq: number, z: number) {
  const x = 2 * Math.PI * freq * seconds;
  if (Math.abs(z - 1) < 1e-6) return -32 * Math.exp(-x) * (1 + x);
  const w = Math.sqrt(Math.abs(1 - z * z));
  return (
    -32 *
    Math.exp(-z * x) *
    (z > 1 ? Math.cosh(w * x) + (z / w) * Math.sinh(w * x) : Math.cos(w * x) + (z / w) * Math.sin(w * x))
  );
}
