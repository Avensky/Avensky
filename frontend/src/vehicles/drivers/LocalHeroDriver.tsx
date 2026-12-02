import { HubAvatar } from "../../game/hub/HubAvatars";
import { useHubStore } from "../../game/hub/hubStore";
import { useHubTransitionStore } from "../../game/hub/hubTransitionStore";
import { snapshotEntity, useNetworkStore } from "../../store/session/networkStore";
import type { RosterEntity } from "../rosterSelector";
import { driverCabin } from "./driverCabin";

/** Only the local occupied car receives the detailed selected hero. On-foot
 * and entry/exit presentation acquire this same leased model in HubAvatar. */
export function LocalHeroDriver({ car }: { car: RosterEntity }) {
  const occupied = useNetworkStore(s => Boolean(snapshotEntity(s.snapshot, car.id)?.driver));
  const walking = useHubStore(s => Boolean(s.actors[car.id]));
  const transitioning = useHubTransitionStore(s => Boolean(s.transitions[car.id]
    || s.preparing?.actorId === car.id || s.awaiting?.actorId === car.id));
  if (!occupied || walking || transitioning || !driverCabin(car.vehicle_id)) return null;
  return <HubAvatar id={car.id} drivingCar={car} />;
}
