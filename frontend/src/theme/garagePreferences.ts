import { sanitizeGarageEffects, type GarageEffects } from "../store/preferences/garageEffects.ts";

export function applyGaragePreferences(root: HTMLElement, effects: GarageEffects, reducedMotion: boolean, contrast: boolean) {
  // Writing the same data attribute still wakes DOM mutation observers.
  function set(key: string, value: string) {
    if (root.dataset[key] !== value) root.dataset[key] = value;
  }
  set("garageBrightness", String(effects.accentBrightness));
  set("garageGlow", String(!contrast && effects.bloom ? effects.bloomStrength : 0));
  set("garageRack", String(effects.rackBrightness));
  set("garageWork", String(effects.workBrightness));
  set("garageCeiling", String(effects.ceilingBrightness));
  set("garageEnvironment", String(effects.environmentReflections));
  set("garageFloor", effects.floorFinish);
  set("garageReflectivity", String(effects.floorReflections ? effects.reflectionStrength : 0));
  set("reduceMotion", String(reducedMotion));
  set("highContrast", String(contrast));
}

// The public sign-in entry has no game store. Hydrate the same saved values before the first frame.
export function restoreGaragePreferences(root: HTMLElement) {
  if (root.dataset.garageBrightness !== undefined) return;
  try {
    const saved = JSON.parse(localStorage.getItem("avenlab-preferences-v1") ?? "{}")?.state;
    applyGaragePreferences(root, sanitizeGarageEffects(saved?.garageEffects), saved?.reducedMotion === true, saved?.highContrast === true);
  } catch { /* A fresh or storage-restricted session uses the scene defaults. */ }
}
