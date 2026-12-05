import type { V3 } from "../document/layoutDocument.ts";

export const radius = 120, capSteps = 48, ridgeSteps = 84;
// Keep the two 105 m measured portals at their original depth. Doubling
// only their run halves the grade and eases the change in pitch at speed.
export const portalScale = 2, south = -227;
export const north = south + 12 + 240 + 2 * 105 * portalScale + 30 + 15;
const span = north - south, turn = Math.PI * radius;

/** Sample two sweeping bends and a winding mountain road between them.
 * The seed changes the ridge line, never the tangent or height of a socket.
 * Heights use nominal chainage, so extra bends only ease the maximum grade. */
export function alpineAlignment(seed: number, switchbacks = false): V3[] {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error("Use an unsigned 32-bit seed");
  const mix = (Math.imul(seed ^ (seed >>> 16), 2654435761) >>> 0) / 4294967296;
  // Reserve a quarter of the bend climb for the longer traverses. This
  // reduces the vertical step between slabs on the downhill outside lane.
  const phase = mix * 2 * Math.PI, crest = (38 + 7 * Math.cos(phase))*(switchbacks ? .75 : 1);
  // Ease into a constant grade over one bend radius, then ease out at
  // the summit. Spreading the climb limits the height difference between
  // adjacent tilted slabs at the inside and outside wheel tracks.
  const half = turn + span/2, grade = crest/(half-radius);
  function at(x: number, z: number, distance: number): V3 {
    const d = Math.min(distance,2*half-distance);
    const easing = Math.min(d,half-d);
    const rise = grade * (easing < radius ? easing*easing/(2*radius) : easing-radius/2);
    return [x,d<half/2 ? rise : crest-rise,z];
  }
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
