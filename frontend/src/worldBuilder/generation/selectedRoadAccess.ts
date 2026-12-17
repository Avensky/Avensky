import type { WorldLayout } from "../document/layoutDocument.ts";
import { selectedRoundaboutAccess } from "./roundabouts.ts";
import { selectedStreetAccess } from "./streetAccess.ts";
import { selectedTurningStreetAccess } from "./turningStreets.ts";

/** Resolve a saved road using its placement's sockets in both Connect and Review. */
export function selectedRoadAccess(layout: Pick<WorldLayout, "groups" | "objects">, streetId: string) {
  return streetId.startsWith("scene-circle-")
    ? selectedRoundaboutAccess(layout, streetId)
    : streetId.startsWith("scene-roundabout-") || streetId.startsWith("scene-cul-de-sac-")
      ? selectedTurningStreetAccess(layout, streetId)
    : selectedStreetAccess(layout, streetId);
}
