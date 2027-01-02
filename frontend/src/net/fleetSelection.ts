import { fleetBottleSelection } from "../game/heroes/cabinLayout";
import { fleetSuspension } from "./rideSetup";
import { requestSocial } from "./socialClient";

type Selection =
  | { route: "garage"; ticket?: string; resume?: boolean }
  | { route: "marina" }
  | { route: "picker"; runway?: string }
  | { route: "work" };

/** Keep the server's disjoint payloads explicit. Work equipment is stock.
 * The regional garage accepts running gear and its own ticket, never a runway
 * or a marina bottle. A lobby may wrap the command in its own status UI. */
export function fleetSelection(worldId: number, vehicle: string, selection: Selection) {
  const base = { world_id: worldId, vehicle };
  const action = "staging_fleet_select";
  switch (selection.route) {
    case "work": return [action, base] as const;
    case "garage": return [action, { ...base, garage_departure: selection.ticket,
      garage_start: selection.resume ? "continue" : "home", ...fleetSuspension(vehicle) }] as const;
    case "picker": return [action, { ...base, ...fleetBottleSelection(vehicle), ...fleetSuspension(vehicle),
      ...(selection.runway && { runway_id: selection.runway }) }] as const;
    case "marina": return [action, { ...base, ...fleetBottleSelection(vehicle),
      ...(vehicle === "stage-supra-1998" && fleetSuspension(vehicle)) }] as const;
  }
}

export function selectFleetVehicle(worldId: number, vehicle: string, selection: Selection, timeout?: number) {
  const [action, fields] = fleetSelection(worldId, vehicle, selection);
  return requestSocial(action, fields, timeout);
}
