import { canonicalVehicleId } from "../vehicles/vehicleIdentity.ts";

// Copy numbers only choose a device save. Server titles and drive requests
// always use the original chassis ID.
type Changed = (vehicle: string) => boolean;
const listeners = new Set<(changed: Changed) => void>();
const prefix = "avensky.vehicleCopy.1.";
let scope = "";
let active = new Map<string, number>();
let deviceLegacy = false;
let profileLegacy = false;

// Earlier tuning saves were shared by the device. Trial paint and tint
// were shared by a profile. Let just the first career in each scope inherit
// these defaults, leaving the legacy entries intact.
function inherits(key: string, identity: string) {
  try {
    const marker = prefix + key;
    if (localStorage.getItem(marker) == null) localStorage.setItem(marker, identity);
    return localStorage.getItem(marker) === identity;
  } catch { return false; }
}

export function setGarageCopyContext(owner: string | null, slot: string | null, copies: Record<string, number>) {
  const next = owner && slot ? prefix + JSON.stringify([owner, slot]) + "." : "";
  const selected = new Map<string, number>();
  if (next) {
    for (const [vehicle, number] of Object.entries(copies)) {
      if (Number.isSafeInteger(number) && number > 1) selected.set(canonicalVehicleId(vehicle), number);
    }
  }
  const previous = active;
  const careerChanged = next !== scope;
  if (!careerChanged && previous.size === selected.size &&
      [...selected].every(([id, copy]) => previous.get(id) === copy)) return;
  if (careerChanged) {
    deviceLegacy = !!next && inherits("legacyDevice", next);
    profileLegacy = !!next && inherits("legacyProfile." + owner, next);
  }
  scope = next;
  active = selected;
  const changed = (vehicle: string) => {
    const id = canonicalVehicleId(vehicle);
    return careerChanged || previous.get(id) !== selected.get(id);
  };
  listeners.forEach(listener => listener(changed));
}

export function subscribeGarageCopies(listener: (changed: Changed) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function garageCopyKey(vehicle: string, key: string) {
  if (!scope || !vehicle || !key) return key;
  return scope + (active.get(canonicalVehicleId(vehicle)) ?? 1) + "." + key;
}

export function readGarageValue(key: string, profileScoped = false) {
  const raw = localStorage.getItem(key);
  const first = scope + "1.";
  if (raw != null || !(profileScoped ? profileLegacy : deviceLegacy) || !key.startsWith(first)) return raw;
  return localStorage.getItem(key.slice(first.length));
}

export function clearGarageValue(key: string) {
  // A deliberate reset of the original must never re-import a legacy tune.
  if (scope && key.startsWith(scope + "1.")) localStorage.setItem(key, "null");
  else localStorage.removeItem(key);
}
