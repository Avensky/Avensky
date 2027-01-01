import { useMemo } from "react";
import { create } from "zustand";
import { isMiata } from "../miataBase";
import { miataFactory, type MiataBody } from "../tools/miataBody";

// The paint key already contains the profile, career, edition and copy.
// A review tab may try the parts without writing an owner's configuration.
const useBodies = create<Record<string, MiataBody>>(() => ({}));
function read(slot: string) {
  if (slot && !slot.startsWith("avensky.trialPaint.preview.")) {
    try {
      const saved = JSON.parse(localStorage.getItem(slot) ?? "null");
      if (typeof saved?.roadster === "boolean" && typeof saved.cleanDeck === "boolean")
        return {roadster:saved.roadster as boolean, cleanDeck:saved.cleanDeck as boolean};
    } catch { /* Keep the original equipment. */ }
  }
  return miataFactory;
}

export function useMiataStyle(id: string, key: string) {
  const slot = key && isMiata(id) ? key + ".mx5.1" : "";
  const initial = useMemo(() => read(slot), [slot]);
  const body = useBodies(s => s[slot] ?? initial);
  function change(next: MiataBody) {
    if (!slot) return;
    useBodies.setState({[slot]:next});
    if (!slot.startsWith("avensky.trialPaint.preview.")) {
      try { localStorage.setItem(slot, JSON.stringify(next)); } catch { /* Session only. */ }
    }
  }
  return {body, change};
}
