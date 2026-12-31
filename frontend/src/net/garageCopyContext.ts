import { canonicalVehicleId } from "../vehicles/vehicleIdentity.ts";

// The device cache and the signed-in running gear save use the same copy.
// Ownership and drive requests still use the original chassis ID.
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

export function setGarageCopyContext(owner: string | null, slot: string | null, copies: Record<string, number>, fitted: Record<string,string> = {}) {
  const next = owner && slot ? prefix + JSON.stringify([owner, slot]) + "." : "";
  const selected = new Map<string, number>();
  if (next) {
    for (const [vehicle, number] of Object.entries(copies)) {
      if (Number.isSafeInteger(number) && number > 1) selected.set(canonicalVehicleId(vehicle), number);
    }
    // An equipped conversion carries the selected base truck's copy number.
    for (const [base, build] of Object.entries(fitted)) {
      if (typeof build === "string") selected.set(canonicalVehicleId(build), selected.get(canonicalVehicleId(base)) ?? 1);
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

export function garageCopyNumber(vehicle: string) {
  return active.get(canonicalVehicleId(vehicle)) ?? 1;
}

export function garageCopyKey(vehicle: string, key: string) {
  if (!scope || !vehicle || !key) return key;
  return scope + garageCopyNumber(vehicle) + "." + key;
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
