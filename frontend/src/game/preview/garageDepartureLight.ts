import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { nightAt } from "../../world/nightSky";

/** Sample the same sky and buffered simulation time as WorldAtmosphere. */
export function departureDaylight() {
  const map = useWorldStore.getState().map;
  const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
  return 1 - nightAt(map?.sky ?? "starry_night", map?.map_id, time);
}
