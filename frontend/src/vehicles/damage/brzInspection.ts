import type { Object3D } from "three";

// Opening either BRZ door temporarily splits shared trim, changes window
// geometry and moves the two camera owners. Return its lease before taking
// a damage pose, including a hit on a parked car with the window lowered.
const releases = new WeakMap<Object3D, Set<() => void>>();

export function bindBrzInspection(model: Object3D, release: () => void) {
  const leases = releases.get(model) ?? new Set<() => void>();
  leases.add(release);
  releases.set(model, leases);
  return () => { leases.delete(release); };
}

export function closeBrzInspection(visual: Object3D) {
  releases.get(visual.getObjectByName("VEHICLE_ROOT") ?? visual)?.forEach(release => release());
}
