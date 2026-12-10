import { overlaps, sidewalk, type Site } from "./urbanFootprint.ts";
import { localBounds } from "../roads/layoutSnapping.ts";
import { makePieceObject, partTransform, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { clipFootprint } from "./terrainCuts.ts";
import { terrainIndices, terrainPatch } from "../document/terrainGrid.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import { colliderBox } from "./excavation.ts";
import { laidLot } from "./surfaceParking.ts";

const track = 1.8, walk = sidewalk.width, lotWidth = 16, lotDepth = 18, alley = 6.4;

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
    const heights = side < 0 ? [[-half, sidewalk.height], [half, sidewalk.height]] :
      [[-half, sidewalk.height], [-mouth - 2, sidewalk.height], [-mouth, 0], [mouth, 0], [mouth + 2, sidewalk.height], [half, sidewalk.height]];
    // Match the roundabout walk at the street socket. Keep the track
    // outboard so it never ends against a raised pedestrian curb.
    const left = side < 0 ? -edge - walk : edge;
    const rows = heights.map(([z, y]): V3[] => [
      [left, 0, z], [left + sidewalk.bevel, y, z], [left + walk - sidewalk.bevel, y, z], [left + walk, 0, z],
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

// A ramp can pass above the driveway even when its low end is at street
// height. Clip the actual collision triangles in the zone's local frame.
function pavementBlocks(item: LayoutObject, zone: Site, floor: number, ceiling: number) {
  const grid = item.terrain!;
  const a = item.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const [w,h,d] = item.size, [x,y,z] = item.position;
  const points = grid.points.map(([px,py,pz]): V3 => {
    const dx = x-zone.x + c*px*w + s*pz*d;
    const dz = z-zone.z - s*px*w + c*pz*d;
    return [zone.u*dx + zone.v*dz, y + py*h, zone.u*dz - zone.v*dx];
  });
  const indices = terrainIndices(grid);
  // Leave shared edges open despite rounding of normalized grid vertices.
  const halfW = zone.w/2 - .0001, halfD = zone.d/2 - .0001;
  for (let i = 0; i < indices.length; i += 3) {
    const face = [points[indices[i]], points[indices[i+1]], points[indices[i+2]]];
    const cut = clipFootprint(face, -halfW, halfW, -halfD, halfD);
    if (cut.some(p => p[1] > floor) && cut.some(p => p[1] < ceiling)) return true;
  }
  return false;
}

type AccessZone = Site & { name: string };

function streetFrame(origin: V3, yaw: number, edge: number, span: number) {
  const a = yaw * Math.PI / 180, u = Math.cos(a), v = -Math.sin(a);
  const [x,,z] = origin;
  const zone = (name: string, left: number, right: number, d: number) => {
    const offset = (left + right) / 2;
    return { name, x: x + offset*u, z: z + offset*v, u, v, w: right-left, d };
  };
  const walks = [
    zone("Sidewalk", edge, edge + walk, span),
    zone("Sidewalk", -edge - walk, -edge, span),
  ];
  return { zone, walks };
}

// Use the transformed straight approaches, including arms other than the
// one that snapped. The curved returns are outside these rectangles.
export function checkRoundaboutWalks(existing: LayoutObject[], members: LayoutObject[], pavementY: number) {
  const zones: AccessZone[] = [];
  for (const arm of members) {
    if (!arm.piece.startsWith("section-street-")) continue;
    const profile = roadProfile(arm.piece)!;
    const { walks } = streetFrame(arm.position, arm.yaw, profile.width / 2, arm.size[2]);
    zones.push(...walks);
  }
  checkZones(existing, zones, pavementY);
}

// Check after socket alignment. Keep the entrance through the parking aisle
// clear to the alley, including where it crosses the lowered walk.
export function checkStreetAccess(existing: LayoutObject[], lanes: number, origin: V3, yaw: number) {
  const profile = roadProfile("section-street-" + lanes)!;
  const edge = profile.width / 2, start = edge + walk + track, rear = start + lotWidth;
  const span = profile.piece.size[2];
  const { zone, walks } = streetFrame(origin, yaw, edge, span);
  // Keep the more specific driveway diagnostic where paths cross the
  // lowered entrance. Both paths otherwise run all the way to each socket.
  const zones = [
    zone("Street entrance", edge, rear, alley),
    zone("Visitor parking", start, rear, lotDepth),
    zone("Service alley", rear, rear + alley, span),
    ...walks,
    zone("Bike track", edge + walk, start, span),
    zone("Bike track", -start, -edge - walk, span),
  ];
  checkZones(existing, zones, origin[1]);
}

function checkZones(existing: LayoutObject[], zones: AccessZone[], y: number) {
  for (const item of existing) {
    if (!item.solid || (item.terrain && item.terrain.surface !== "firm")) continue;
    // Allow ground under the kit, but reserve already laid apron surfaces
    // at this level. Three metres is a draft clearance for local access.
    const floor = y + (item.piece === "garage-apron" || item.terrain?.traffic ? -.001 : .001);
    const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const ceiling = y + 3;
    function check(cx: number, cz: number, w: number, d: number, low: number, high: number, rise = 0) {
      const site: Site = {x:cx, z:cz, u:c, v:-s, w, d};
      if (rise) {
        // A graded box rises along its local X axis. Keep only the interval
        // where its top clears the floor and its underside is below headroom.
        const atFloor = (floor - high) / rise;
        const atCeiling = (ceiling - low) / rise;
        const left = Math.max(-.5, Math.min(atFloor, atCeiling));
        const right = Math.min(.5, Math.max(atFloor, atCeiling));
        if (left >= right) return;
        const shift = (left + right) * w / 2;
        site.x += c * shift;
        site.z -= s * shift;
        site.w = (right - left) * w;
      } else if (high <= floor || low >= ceiling) return;
      const hit = zones.find(zone => overlaps(zone, site) && (!item.terrain || pavementBlocks(item, zone, floor, ceiling)));
      if (hit) throw Error(hit.name + " overlaps " + item.name + ". Move or rotate the street and preview again.");
    }
    if (item.parts.length) {
      for (const part of item.parts) {
        if (part.solid === false) continue;
        const {position:[px,py,pz], size:[w,h,d]} = partTransform(item, part);
        check(px,pz,w,d,py-h/2,py+h/2,(part.rise ?? 0) * item.size[1]);
      }
    } else {
      // Catalog objects may have an off-centre pivot.
      const {min,max} = localBounds(item), [ox,oy,oz] = item.position;
      const dx = (min[0]+max[0])/2, dz = (min[2]+max[2])/2;
      check(ox+c*dx+s*dz, oz-s*dx+c*dz, max[0]-min[0], max[2]-min[2], oy+min[1], oy+max[1]);
    }
  }
}
