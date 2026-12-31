import { availableSlots, normalizeBodyKit, type BodyKit, type KitStyle } from "./bodyKits.ts";
import { fitsHood, normalizeHood, trailFor, type TrailKit, type HoodOptions } from "./hoodOptions.ts";

export type SharedParts = BodyKit & HoodOptions & {trailKit?:TrailKit};

// Import upgrades only. Factory choices on a donor must never erase
// another car's draft, and no donor-specific paint, plates or wheels cross.
export function sharedUpgrades(from: string, to: string, saved: SharedParts): SharedParts {
  const patch: SharedParts = {};
  if (from === to) return patch;
  const kit = normalizeBodyKit(saved, from);
  for (const slot of availableSlots(to)) {
    if (kit[slot] !== "factory") patch[slot] = kit[slot];
  }
  if (fitsHood(from) && fitsHood(to)) {
    const trail = trailFor(saved.trailKit,from);
    if (trail !== "factory") patch.trailKit = trail;
    const hood = normalizeHood(saved, from);
    if (hood.hoodShell !== "factory") patch.hoodShell = hood.hoodShell;
    if (hood.hoodVents !== "factory") patch.hoodVents = hood.hoodVents;
  }
  return patch;
}

export function wingGain(vehicle: string, spoiler?: KitStyle) {
  if (!availableSlots(vehicle).includes("spoiler")) return 0;
  return spoiler === "track" ? .01 : spoiler === "sport" ? .005 : 0;
}
