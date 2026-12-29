import { createContext } from "react";

import type { GarageWalker } from "./garageWalk.ts";
export { newGarageWalker, type GarageWalker } from "./garageWalk.ts";

export const WalkContext = createContext<GarageWalker | null>(null);

type Input = "keyboard" | "stick" | "touch";
const vectors = { keyboard: [0, 0], stick: [0, 0], touch: [0, 0] };
let redraw: (() => void) | undefined;

export function setWalkInput(source: Input, x: number, y: number) {
  if (!redraw) return false;
  const v = vectors[source];
  if (v[0] !== x || v[1] !== y) {
    v[0] = x;
    v[1] = y;
    redraw();
  }
  return true;
}
export function clearWalkInput() {
  for (const v of Object.values(vectors)) v.fill(0);
  redraw?.();
}
export function bindWalker(invalidate: () => void) {
  redraw = invalidate;
  return () => {
    if (redraw !== invalidate) return;
    redraw = undefined;
    clearWalkInput();
  };
}
export function walkInput() {
  const { keyboard, stick, touch } = vectors;
  const x = keyboard[0] + stick[0] + touch[0], y = keyboard[1] + stick[1] + touch[1];
  const length = Math.max(1, Math.hypot(x, y));
  return { x: x / length, y: y / length };
}
