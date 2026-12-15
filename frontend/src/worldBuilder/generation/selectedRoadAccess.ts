import type { WorldLayout } from "../document/layoutDocument.ts";
import { selectedRoundaboutAccess } from "./roundabouts.ts";
import { selectedStreetAccess } from "./streetAccess.ts";

/** Resolve a saved road using its placement's sockets in both Connect and Review. */
export function selectedRoadAccess(layout: Pick<WorldLayout, "groups" | "objects">, streetId: string) {
  return streetId.startsWith("scene-circle-")
    ? selectedRoundaboutAccess(layout, streetId)
    : selectedStreetAccess(layout, streetId);
}
