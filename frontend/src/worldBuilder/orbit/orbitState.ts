import { create } from "zustand";
import { home, type View } from "./orbitCamera";

export function reducedMotion() {
  return document.documentElement.dataset.reduceMotion === "true" ||
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

// Transient view only. Returning from World updates reuses this camera.
export const orbit = create<{
  view: View; spin: boolean | null; entering: number | null; pin: HTMLButtonElement | null;
}>(() => ({ view: home, spin: null, entering: null, pin: null }));
