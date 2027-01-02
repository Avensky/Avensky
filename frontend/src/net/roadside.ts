import { requestSocial } from "./socialClient";

export type RoadsideControl = "status" | "road" | "air_down" | "call" | "hail" | "assist" | "cancel" | "right";
type Action =
  | { command: Exclude<RoadsideControl, "right"> | "rejoin" }
  | { command: "right_status"; target: string }
  | { command: "right"; id: string };

/** Keep driver controls, map rejoin and assistance on foot on one protocol.
 * A righting offer is scoped to a target. Acting requires its server ticket. */
export function requestRoadside(world: number | null | undefined, action: Action) {
  if (world == null) throw Error("Reconnect to the world before requesting assistance.");
  if (action.command === "right" && !action.id) throw Error("Request a current righting offer.");
  return requestSocial("roadside", { world, ...action });
}
