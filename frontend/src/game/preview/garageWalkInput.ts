import { createContext, useSyncExternalStore } from "react";

import { GARAGE_PARKING } from "./garageServiceLayout.ts";
import { newGarageWalker, type GarageWalker, type GarageReach } from "./garageWalk.ts";
export { newGarageWalker, type GarageWalker } from "./garageWalk.ts";

export const WalkContext = createContext<GarageWalker | null>(null);

type Input = "keyboard" | "stick" | "touch";
const vectors = { keyboard: [0, 0], stick: [0, 0], touch: [0, 0] };
const run = { keyboard: false, stick: false, touch: false };
let parkedWalker: GarageWalker | undefined;
let nearby: GarageReach | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const currentReach = () => nearby;
export function useGarageReach() {
  return useSyncExternalStore(subscribe, currentReach, currentReach);
}
export function setGarageReach(next?: GarageReach) {
  if (next === nearby) return;
  nearby = next;
  for (const listener of listeners) listener();
}

// Preserve the last committed pose through the station round trip. Never
// transfer a different account or career's position to the newly chosen rig.
export function roomWalker(owner: string): GarageWalker {
  if (parkedWalker?.owner === owner) return parkedWalker;
  const walker = newGarageWalker(Math.PI + .22, owner);
  return Object.assign(walker, { x: GARAGE_PARKING.position[0] + 2.4, z: GARAGE_PARKING.position[2] + 1.7 });
}
let binding: { redraw: () => void; ready: () => boolean } | undefined;

export function setWalkInput(source: Input, x: number, y: number, sprint = false) {
  if (!binding?.ready()) return false;
  const v = vectors[source];
  if (v[0] !== x || v[1] !== y || run[source] !== sprint) {
    run[source] = sprint;
    v[0] = x;
    v[1] = y;
    binding.redraw();
  }
  return true;
}
export function walkSprinting() {
  return run.keyboard || run.touch || (run.stick && Math.hypot(vectors.stick[0], vectors.stick[1]) > .55);
}
export function clearWalkInput() {
  run.touch = run.keyboard = run.stick = false;
  for (const v of Object.values(vectors)) v.fill(0);
  binding?.redraw();
}
export function bindWalker(redraw: () => void, walker?: GarageWalker, ready = () => true) {
  if (walker) parkedWalker = walker;
  const owner = { redraw, ready };
  binding = owner;
  return () => {
    if (binding !== owner) return;
    binding = undefined;
    setGarageReach();
    clearWalkInput();
  };
}
export function walkInput() {
  const { keyboard, stick, touch } = vectors;
  const x = keyboard[0] + stick[0] + touch[0], y = keyboard[1] + stick[1] + touch[1];
  const length = Math.max(1, Math.hypot(x, y));
  return { x: x / length, y: y / length };
}
