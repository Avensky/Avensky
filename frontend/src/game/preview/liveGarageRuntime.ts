import type { GarageResidence } from "./GarageResidenceBackdrop";
import { type ReactNode } from "react";
import { Box3, PerspectiveCamera, type Vector3 } from "three";
import { type ActorInput, type EntryMotion } from "./garageEntryInteraction";

export type GarageEntryShot = {
  subject?: "loading" | "ready" | "unavailable";
  framingRevision?: number;
  canApproachFrom?(position: Vector3): boolean;
  frame(camera: PerspectiveCamera, width: number, height: number): void;
  orbit(camera: PerspectiveCamera, yaw: number, pitch: number, bounds?: Box3): void;
  actor?: ActorInput;
};
export type Preview = { room?: ReactNode; loadBayDetail?: boolean; contents: ReactNode; demand: boolean; dpr?: number; shadows: boolean; shot?: GarageEntryShot };
type GarageRuntime = { residence?: GarageResidence; holdFrame?: boolean; detailedBayDoors?: boolean; preview: Preview | null; listeners: Set<() => void>; motion: EntryMotion; input?: AbortController; owner?: string; legacy?: Promise<(next: Preview | null) => void> };
const shared = globalThis as typeof globalThis & { __avenskyGarage?: GarageRuntime };
export const runtime = shared.__avenskyGarage ??= {
  preview: null, listeners: new Set(), motion: { yaw: .055, pitch: 0, dragging: false },
};
export function subscribe(listener: () => void) {
  runtime.listeners.add(listener);
  return () => { runtime.listeners.delete(listener); };
}
// Sign-in can mount this room from a different entry bundle before App starts.
export function setGarageResidence(residence: GarageResidence) {
  if (runtime.residence === residence) return;
  runtime.residence = residence;
  for (const listener of runtime.listeners) listener();
}
// Keep the final rendered garage frame under the incoming world without
// running two render loops while the live world compiles its first frame.
export function holdGarageFrame(hold: boolean) {
  if (Boolean(runtime.holdFrame) === hold) return;
  runtime.holdFrame = hold;
  for (const listener of runtime.listeners) listener();
}
export function setGaragePreview(next: Preview | null) {
  if (next?.loadBayDetail) runtime.detailedBayDoors = true;
  runtime.preview = next;
  for (const listener of runtime.listeners) listener();
  if (runtime.legacy) void runtime.legacy.then(update => update(runtime.preview));
}
export function revealGarage(host: HTMLElement) {
  host.dataset.garageReady = "true";
  document.documentElement.dataset.garageReady = "true";
  window.dispatchEvent(new Event("avensky:garage-ready"));
}


export function getGarageMotion() { return runtime.motion; }
