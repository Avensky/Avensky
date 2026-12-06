import manifest from "../../../../avenlab-server/src/assets/rideshare-seats.json" with { type: "json" };
import type { DriverAppearance } from "../../game/characters/driverAppearance";
import type { HubActor } from "../../game/hub/hubStore";
import type { DispatchBoard, RideShareSeat } from "../../store/missions/dispatchModel";
import { driverCabin } from "./driverCabin.ts";

type Vehicle = keyof typeof manifest.vehicles;
type Layout = keyof typeof manifest.layouts;
export type PassengerCar = NonNullable<DispatchBoard["rideshare_cars"]>[number];
export type PlayerPassenger = { rider: string; driver: string; seat: RideShareSeat };
const empty: readonly PassengerCar[] = [];

/** Ordinary dispatch polls also update distances and offers. Keep the seated
 * batch alive while the occupied cars and seat assignments stay the same. */
export function createPassengerSelector() {
  let last: readonly PassengerCar[] = empty;
  return ({ board }: { board: DispatchBoard | null }) => {
    const next = board?.rideshare_cars ?? empty;
    if (last === next) return last;
    if (last.length !== next.length || !next.every((entry, i) => {
      const previous = last[i];
      return entry.player === previous.player && entry.party === previous.party && entry.seats.length === previous.seats.length &&
        entry.seats.every((seat, j) => seat === previous.seats[j]);
    })) last = next;
    return last;
  };
}

/** A walker moves at snapshot cadence, but acquiring/changing a booked seat is
 * a discrete event. Stable rows keep GPU ownership across ordinary motion. */
export function createPlayerPassengerSelector() {
  let last: readonly PlayerPassenger[] = [];
  let previousActors: Readonly<Record<string, HubActor>> | undefined;
  return ({ actors }: { actors: Readonly<Record<string, HubActor>> }) => {
    if (actors === previousActors) return last;
    previousActors = actors;
    let index = 0;
    let changed: PlayerPassenger[] | undefined;
    for (const id in actors) {
      const cab = actors[id].taxi;
      if (cab?.stage !== "riding" || !cab.driver || !cab.seat) continue;
      const previous = last[index];
      if (!changed && previous?.rider === id && previous.driver === cab.driver && previous.seat === cab.seat) {
        index++;
        continue;
      }
      changed ??= last.slice(0, index);
      changed.push({ rider: id, driver: cab.driver, seat: cab.seat });
      index++;
    }
    if (changed) last = changed;
    else if (index !== last.length) last = last.slice(0, index);
    return last;
  };
}

/** All garage seats face model +Z. Model -X is a rider's right; only
 * the front passenger switches sides with the vehicle's actual driving station. */
export function passengerCabin(vehicle: string | null | undefined, seat: RideShareSeat) {
  const cabin = driverCabin(vehicle);
  if (!cabin || !Object.hasOwn(manifest.vehicles, cabin.model)) return null;
  const profile = manifest.vehicles[cabin.model as Vehicle];
  if (!manifest.layouts[profile.layout as Layout].includes(seat)) return null;
  const front = seat === "front_passenger";
  const third = seat.startsWith("third_row_");
  const depth = front ? 0 : profile.rowDepth[third ? 1 : 0];
  const driverX = cabin.bare.elements[12];
  const outer = profile.layout === "coupe" || third ? Math.abs(driverX) : Math.max(.445, Math.abs(driverX));
  const x = front ? -driverX : seat === "rear_center" ? 0 : seat.endsWith("_right") ? -outer : outer;
  // Lower the rear occupant under sloping coupe glass. The shared hip and
  // crown calibration already handles the vehicle's source floor and roof.
  const lower = front ? 0 : profile.layout === "coupe" ? .12 : .035;
  for (const fit of [cabin.bare, cabin.hat]) {
    fit.elements[12] = x;
    fit.elements[13] -= lower;
    fit.elements[14] -= depth;
  }
  return cabin;
}

// Dispatch shares seat IDs, so a passenger looks the same to both players.
// These are the same untextured character silhouettes used for distant drivers.
const coats = ["#477B83", "#BF7859", "#655C90", "#747E4F", "#6C8BB8", "#965866"];
const skin = ["#C89370", "#805341", "#D9AA8C", "#A86F51"];
export function passengerAppearance(identity: string, member: RideShareSeat | number): DriverAppearance {
  let variant = 0;
  for (const ch of identity + member) variant = (Math.imul(31, variant) + ch.charCodeAt(0)) >>> 0;
  if (typeof member === "number") {
    // Adjacent ordinals should vary the clothing as well as the body shape.
    variant = Math.imul(variant ^ (variant >>> 16), 0x85ebca6b);
    variant = (variant ^ (variant >>> 13)) >>> 0;
  }
  return {
    body: variant % 2 === 0 ? "female" : "male", skin: skin[(variant >>> 4) % skin.length],
    hair: variant % 3 === 0 ? "#69503E" : "#382E2E", hairStyle: variant % 3 === 1 ? "long" : "short",
    headwear: "none", headwearColor: "#323338", top: coats[(variant >>> 7) % coats.length], bottom: "#3F4955",
  };
}
