import profiles from "../../../avenlab-server/src/assets/staging-air-water-controls.json" with { type: "json" };

export type UnpoweredBoatPropulsion = "sail" | "paddle";
type Point = [number, number, number];
const byId = new Map(profiles.map(profile => [profile.id, profile]));

export function unpoweredBoatPropulsion(id?: string | null): UnpoweredBoatPropulsion | undefined {
  const propulsion = id && byId.get(id)?.propulsion;
  return propulsion === "sail" || propulsion === "paddle" ? propulsion : undefined;
}

/** Pan centers measured on the helm mesh relative to its keel. The operator is seat zero. */
export function kayakSeat(id?: string | null, index = 0): Point | undefined {
  const seat = id ? byId.get(id)?.seats?.[index] : undefined;
  return seat ? [seat[0], seat[1], seat[2]] : undefined;
}

export function kayakSeatAtWaterline(id?: string | null, index = 0): Point | undefined {
  const seat = kayakSeat(id, index);
  const profile = id ? byId.get(id) : undefined;
  return seat && profile ? [seat[0], seat[1] - profile.draft, seat[2]] : undefined;
}

export function kayakSeatEye(id?: string | null, index = 0): Point | undefined {
  const seat = kayakSeatAtWaterline(id, index);
  return seat ? [seat[0], seat[1] + .74, seat[2]] : undefined;
}

export function windBearingLabel(angle: number | null) {
  if (angle === null) return "Calm";
  const degrees = Math.round(Math.abs(angle));
  if (degrees === 0) return "Dead ahead";
  if (degrees === 180) return "Astern";
  return `${degrees}° ${angle > 0 ? "starboard" : "port"}`;
}
