import { useHubStore } from "../game/hub/hubStore";
import { canReachHubCar } from "../game/hub/hubTargeting";
import { useGarageParking } from "../game/preview/garageParkingStore";
import { useUIStore } from "../store/menus/uiStore";
import { useGameStore } from "../store/presentation/gameStore";
import { boardRadio, setRadioInRange, setRadioSubmerged, stopRadio, useRadioStore } from "../store/radio/radioStore";
import { useNetworkStore } from "../store/session/networkStore";
import { vehicleSystems } from "../vehicles/vehicleSystems";

function radioLocation(): "away" | "near" | "aboard" | "underwater" {
  const ui = useUIStore.getState();
  if (ui.overlay === "world_builder" || useGameStore.getState().editor) return "away";
  const garage = useGarageParking.getState();
  if (ui.screen === "main" || (ui.screen === "sandbox" && garage.committingDeparture)) {
    const aboard = !garage.vehicleLoadFailed && (garage.driving || garage.departurePhase === "rolling" ||
      garage.departurePhase === "outside");
    return aboard ? "aboard" : "away";
  }
  if (ui.screen !== "sandbox" || ui.isModeLoading || ui.overlay === "team_lineup" ||
      ui.overlay === "match_results" || ui.overlay === "vehicle_select") return "away";

  const net = useNetworkStore.getState(), hub = useHubStore.getState();
  if (!net.connected || !net.playerId || net.room_id === null ||
      (hub.world !== null && hub.world !== net.room_id)) return "away";
  const car = net.getMe();
  if (!car?.vehicle_id || car.room_id !== net.room_id) return "away";
  // Rust sends "vehicle" for ground vehicles. Older clients also use "car".
  const kind: string = car.kind;
  if ((kind !== "vehicle" && kind !== "car") || vehicleSystems(car.vehicle_id) !== "road") return "away";

  // The parked car stays in the snapshot while its driver walks. Only its
  // own radio can play this listener's playlist, regardless of camera aim.
  const walker = hub.actors[net.playerId];
  if (car.health?.defeated) {
    return !walker && car.health.last_damage_kind === "water" ? "underwater" : "away";
  }
  return !walker ? "aboard" : canReachHubCar(walker.feet, car) ? "near" : "away";
}

/** Follow the listener even when the HUD is hidden or the driving view
 * unmounts. Snapshot updates never schedule a React render here. */
export function installRadioRange() {
  let seated = false;
  const update = () => {
    const location = radioLocation();
    const entering = !seated && location === "aboard";
    seated = location === "aboard" || location === "underwater";
    setRadioSubmerged(location === "underwater");
    const inRange = location !== "away";
    if (useRadioStore.getState().inRange !== inRange) void setRadioInRange(inRange);
    if (entering) void boardRadio();
  };
  const subscriptions = [
    useUIStore.subscribe((ui, last) => {
      if (ui.screen === "welcome" && last.screen !== ui.screen) stopRadio();
      if (ui.screen !== last.screen || ui.overlay !== last.overlay || ui.isModeLoading !== last.isModeLoading) update();
    }),
    useGarageParking.subscribe(update),
    useGameStore.subscribe((game, last) => { if (game.editor !== last.editor) update(); }),
    useNetworkStore.subscribe((net, last) => {
      if (net.snapshot !== last.snapshot || net.connected !== last.connected ||
          net.room_id !== last.room_id || net.playerId !== last.playerId) update();
    }),
    useHubStore.subscribe((hub, last) => {
      if (hub.actors !== last.actors || hub.world !== last.world) update();
    }),
  ];
  update();
  return () => {
    for (const unsubscribe of subscriptions) unsubscribe();
    setRadioSubmerged(false);
    void setRadioInRange(false);
  };
}
