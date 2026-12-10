import { makePieceObject, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import { colliderBox } from "./excavation.ts";
import { laidLot } from "./surfaceParking.ts";

export const streetAccessKits = [2, 4, 6].map(lanes => ({
  id: "street-access-" + lanes,
  name: lanes === 2 ? "Local street · 2 lanes" : "Arterial · " + lanes + " lanes",
  lanes,
  use: "Snap either end to a matching street. Set Y at pavement height. The lot and rear alley sit on local +X. Rotate 180° to switch sides." +
    (lanes > 2 ? " Enter from the near carriageway only." : ""),
}));

/** Keep both endpoints on the shared road profile. The driveway crosses the
 * cycle track and the lowered walk at grade, without adding AI through lanes. */
export function streetAccess(lanes: number): LayoutObject[] {
  const profile = roadProfile("section-street-" + lanes)!;
  const edge = profile.width / 2, span = profile.piece.size[2];
  const track = 1.8, walk = 2.6, lotWidth = 16, lotDepth = 18, alley = 6.4;
  const lotStart = edge + track + walk;
  const objects = [makePieceObject(profile.piece, "street", profile.piece.label, [0, -profile.pavement, 0], 0)];
  for (const side of [-1, 1]) {
    const cycle = colliderBox("cycle-" + side, "garage-apron", [side * (edge + walk + track / 2), -.2, 0],
      [track, .2, span], "#338673");
    cycle.name = "Bike track";
    objects.push(cycle);

    // The lot's central aisle is 6.4 m clear. Lower the entire opening
    // and give pedestrians a two-metre transition at each end.
    const half = span / 2, mouth = alley / 2;
    const heights = side < 0 ? [[-half, .15], [half, .15]] :
      [[-half, .15], [-mouth - 2, .15], [-mouth, 0], [mouth, 0], [mouth + 2, .15], [half, .15]];
    // Match the roundabout walk at the street socket. Keep the track
    // outboard so it never ends against a raised pedestrian curb.
    const left = side < 0 ? -edge - walk : edge;
    const rows = heights.map(([z, y]): V3[] => [
      [left, 0, z], [left + .1, y, z], [left + walk - .1, y, z], [left + walk, 0, z],
    ]);
    objects.push(terrainPatch("walk-" + side, side > 0 ? "Sidewalk · lowered entrance" : "Sidewalk",
      rows, "#cec9ba", "terrain-grid", "firm"));
  }
  objects.push(...laidLot("access", "Visitor parking", {
    x: lotStart + lotWidth / 2, z: 0, w: lotWidth, d: lotDepth, yaw: 0, y: 0,
  }));
  const rear = colliderBox("alley", "garage-apron", [lotStart + lotWidth + alley / 2, -.22, 0],
    [alley, .22, span], "#505458");
  rear.name = "Service alley";
  objects.push(rear);
  return objects;
}
