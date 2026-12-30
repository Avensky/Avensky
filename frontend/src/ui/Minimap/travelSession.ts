import { useHubStore } from "../../game/hub/hubStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useCityChart } from "./cityChartStore";
import { footTravelReady, soloTravelMember, soloTravelVehicle, travelMode, type TravelSession } from "./testTravel";

export function stillSolo({access,player,vehicle,walking}: TravelSession) {
  const current = useCityChart.getState().view;
  const map = useWorldStore.getState().map;
  const hub = useHubStore.getState();
  const actor = hub.world === access.world ? hub.actors[player] : undefined;
  return current?.travel === access && map?.map_id === "binational_practice" && map.combat_allowed === false &&
    map.combat_world_id === access.world && map.map_revision === current.revision &&
    travelMode(access,vehicle,actor) === (walking ? "walking" : "driving") &&
    (!walking || (hub.pending === null && footTravelReady(actor))) &&
    soloTravelMember(access, useSocialStore.getState()) === player &&
    soloTravelVehicle(access, player, useMotionView.getState()) === vehicle;
}
