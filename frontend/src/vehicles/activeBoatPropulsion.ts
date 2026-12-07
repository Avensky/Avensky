import { crewedKayak } from "../game/social/kayakSeat";
import type { MotionState } from "../store/session/networkViews";
import { unpoweredBoatPropulsion } from "./boatPropulsion";

export function activeBoatPropulsion(state: Pick<MotionState, "snapshot" | "playerId" | "getMe">) {
  const guest = crewedKayak(state.snapshot?.entities ?? [], state.playerId);
  return unpoweredBoatPropulsion(guest?.vehicle_id ?? state.getMe()?.vehicle_id);
}
