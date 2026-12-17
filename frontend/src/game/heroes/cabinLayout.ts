import { create } from "zustand";
import type { CabinLayout } from "../preview/cabinMount";

const key = (model: string) => "avensky-cabin-layout-v1:" + model;
function read(model: string): CabinLayout {
  try {
    const value = localStorage.getItem(key(model));
    if (value === "bottle" || value === "pair" || value === "empty") return value;
  } catch { /* Storage may be unavailable. */ }
  return "seat";
}

export const useCabinLayout = create<Record<string, CabinLayout>>(() => ({
  brz: read("brz"), mini: read("mini"),
}));

export function setCabinLayout(model: string, layout: CabinLayout) {
  if (model !== "brz" && model !== "mini") return;
  useCabinLayout.setState({ [model]: layout });
  try { localStorage.setItem(key(model), layout); } catch { /* Session only. */ }
}
