import type { V3 } from "../document/layoutDocument.ts";

export const radius = 120, capSteps = 48, ridgeSteps = 84;
export const north = 280, south = -227;
const span = north - south, turn = Math.PI * radius;

/** Sample two sweeping bends and a winding mountain road between them.
 * The seed changes the ridge line, never the tangent or height of a socket.
 * Heights use nominal chainage, so extra bends only ease the maximum grade. */
export function alpineAlignment(seed: number): V3[] {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error("Use an unsigned 32-bit seed");
  const mix = (Math.imul(seed ^ (seed >>> 16), 2654435761) >>> 0) / 4294967296;
  const phase = mix * 2 * Math.PI, crest = 38 + 7 * Math.cos(phase);
  const at = (x: number, z: number, distance: number): V3 =>
    [x, crest * Math.sin(Math.PI * distance / (2 * turn + span)) ** 2, z];
  const path: V3[] = [[0, 0, north]];
  for (let i = 1; i < capSteps; i++) {
    const a = Math.PI * i / capSteps;
    path.push(at(radius * (Math.cos(a) - 1), north + radius * Math.sin(a), radius * a));
  }
  for (let i = 0; i <= ridgeSteps; i++) {
    const t = i / ridgeSteps, a = Math.PI * t;
    const offset = Math.sin(a) ** 2 * (33 * Math.sin(4 * a + phase) + 8 * Math.sin(5 * a - phase));
    path.push(at(-2 * radius + offset, north - t * span, turn + t * span));
  }
  for (let i = 1; i < capSteps; i++) {
    const a = Math.PI * i / capSteps;
    path.push(at(-radius * (1 + Math.cos(a)), south - radius * Math.sin(a), turn + span + radius * a));
  }
  path.push([0, 0, south]);
  return path;
}
