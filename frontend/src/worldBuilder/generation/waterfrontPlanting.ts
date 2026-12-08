import { footprint, makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { footprintObstacle } from "./westRidgeApproach.ts";
import { isWaterRegion } from "./waterRegions.ts";

import type { WaterfrontStyle } from "./waterfrontDistrict.ts";

type Member = [piece: string, x?: number, z?: number, yaw?: number, scale?: number];
type Group = Member[];
// Neighbours are measured in metres. Allow room to pass a bench, reach the barbecue,
// or wheel a bike up to a rack. Keep a parasol's measured canopy clear of its chairs.
const palm: Group = [["coastal-feather-palm"]];
const shade: Group = [["stage-tree-sycamore", 0, 0, 0, .55]];
const pine: Group = [["stage-tree-pine-torrey-bluff", 0, 0, 0, .74]];
const seating: Group = [["stage-prop-166"], ["stage-prop-78", 2.8, .2]];
const lookout: Group = [["stage-prop-23"], ["stage-prop-166", 3.8, -1.4]];
const cycleStop: Group = [["stage-prop-219"], ["stage-prop-78", 3.4, .4]];
const picnic: Group = [["stage-prop-9"], ["harbor-table", 3.7, .7], ["harbor-chair", 5.3, .7, -90],
  ["harbor-chair", 3.7, 2.4, 180]];
const shadeSeats: Group = [["stage-prop-203"], ["harbor-chair", -2.4, 2.2, -25], ["harbor-chair", 2.4, 2.2, 25]];
const grass: Group = [["scenic-grass-grid-light"]];
const parkGroups: Record<WaterfrontStyle, Group[]> = {
  "yacht-basin": [palm, seating, shade, cycleStop, palm, lookout],
  "marina-cove": [shade, picnic, seating, pine, cycleStop, picnic],
  "dune-beach": [grass, pine, grass, grass],
};

function seeded(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Collision and rendering use this same triangle boundary. A centre over dry land
// is insufficient at a concave shoreline or at the edge of a narrow planter.
function edgeDistance(x: number, z: number, outline: [number, number][]) {
  let nearest = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % outline.length];
    const dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz;
    const t = length2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2)) : 0;
    nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return nearest;
}

export function isWaterfrontGround(item: LayoutObject) {
  return item.solid && item.piece === "terrain-grid" && !/(?:^|-)waterfront-bed$/.test(item.id) && !item.terrain?.trail &&
    (item.terrain?.surface === "sand" || item.terrain?.surface === "grass");
}

function obstacle(item: LayoutObject) {
  const intersects = footprintObstacle(item);
  const reserved = /berth|gangway|pier|pontoon|launch|road|ramp|quay|walk|path|spawn/.test(item.piece);
  return (point: [number, number], radius: number, floor: number) => {
    if (isWaterRegion(item)) return floor < item.position[1] + item.size[1] + .9 && intersects(point, point, radius);
    if (!reserved && item.position[1] + item.size[1] < floor - .15) return false;
    return intersects(point, point, radius + (reserved ? 1.4 : .45));
  };
}

// Face seats towards the nearest water edge on an existing, possibly rotated parcel.
function waterfrontHeading(waters: LayoutObject[], x: number, z: number, fallback: number) {
  let distance = Infinity, heading = fallback;
  for (const tile of waters) {
    const a = tile.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const dx = x - tile.position[0], dz = z - tile.position[2];
    const u = c * dx - s * dz, v = s * dx + c * dz;
    const du = Math.max(-tile.size[0]/2, Math.min(u, tile.size[0]/2)) - u;
    const dv = Math.max(-tile.size[2]/2, Math.min(v, tile.size[2]/2)) - v;
    const gap = du * du + dv * dv;
    if (gap > .001 && gap < distance) {
      distance = gap;
      heading = Math.atan2(c * du + s * dv, -s * du + c * dv) * 180 / Math.PI;
    }
  }
  return heading;
}

function memberObject([piece, , , turn = 0, scale = 1]: Member, id: string, at: V3, yaw: number) {
  if (piece === "scenic-grass-grid-light") {
    const item = colliderBox(id, piece, at, [4.8, .45, 3.5], "#baac71", yaw, false);
    item.name = "Coastal grass drift";
    return item;
  }
  const definition = pieceById(piece);
  if (!definition) throw Error("Missing waterfront library piece: " + piece);
  const item = makePieceObject(definition, id, definition.label, at, yaw + turn);
  item.size = item.size.map(value => value * scale) as V3;
  return item;
}

/** Adds individually editable library objects. Without a selection only the generator's named
 * park and beach are eligible. A selected sand/grass mesh uses its own physical triangles. */
export function furnishWaterfront(objects: LayoutObject[], style: WaterfrontStyle, seed: number,
    selectedId?: string, spawns: V3[] = []): LayoutObject[] {
  const patches = objects.filter(item => isWaterfrontGround(item) && (selectedId !== undefined
    ? item.id === selectedId : /(?:^|-)waterfront-(?:park|beach)$/.test(item.id)));
  const added: LayoutObject[] = [];
  const ids = new Set(objects.map(o => o.id));
  for (const patch of patches) {
    const outline = footprint(patch), survey = landSurvey([patch]);
    const beside = footprintObstacle(patch);
    const nearby = objects.filter(o => o !== patch && beside([o.position[0], o.position[2]],
      [o.position[0], o.position[2]], Math.hypot(o.size[0], o.size[2]) / 2 + 13));
    const masks = [...nearby, ...added].filter(o => !o.terrain).map(obstacle);
    const waters = objects.filter(isWaterRegion);
    const otherGround = nearby.filter(o => o.terrain);
    const paving = landSurvey(otherGround.filter(o => o.terrain?.trail || o.terrain?.surface === "firm" || o.terrain?.surface === "dirt"));
    const relief = landSurvey(otherGround);
    const sandy = patch.terrain!.surface === "sand", natural = style === "dune-beach";
    const groups = sandy ? (natural ? [grass] : [shadeSeats, grass, shadeSeats]) : parkGroups[style];
    const spacing = natural ? (sandy ? 34 : 29) : sandy ? 33 : 19;
    const [w, , d] = patch.size, nx = Math.min(9, Math.max(1, Math.round(w / spacing))),
      nz = Math.min(9, Math.max(1, Math.round(d / spacing)));
    const angle = patch.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const random = seeded((seed | 0) ^ (sandy ? 0xc1a04 : 0x59ef1));
    const offset = Math.floor(random() * groups.length);
    // A placed district prefixes its ground and children alike. Keeping the ground ID in
    // the slot survives a move, rename of the display label, and reopening the editor.
    const key = patch.id.length <= 68 ? patch.id : patch.id.slice(0, 57) + "-" +
      ([...patch.id].reduce((h, char) => Math.imul(h, 31) + char.charCodeAt(0), 17) >>> 0).toString(36);
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const group = groups[(iz + ix + offset) % groups.length];
      const u = ((ix + .25 + .5 * random()) / nx - .5) * w;
      const v = ((iz + .25 + .5 * random()) / nz - .5) * d;
      const cx = patch.position[0] + c * u + s * v, cz = patch.position[2] - s * u + c * v;
      const turn = group === grass || group === pine || group === shade || group === palm
        ? patch.yaw + random() * 360 : waterfrontHeading(waters, cx, cz, patch.yaw + 90) + (random() - .5) * (sandy ? 32 : 8);
      const a = turn * Math.PI / 180, slot = key + "-waterfront-slot-" + ix + "-" + iz + "-";
      for (const [i, member] of group.entries()) {
        // Chairs stay with their shade and bins with their seating or bike rack.
        if (i && !ids.has(slot + "0")) break;
        const id = slot + i;
        if (ids.has(id)) continue;
        const [, dx = 0, dz = 0] = member;
        const x = cx + Math.cos(a) * dx + Math.sin(a) * dz, z = cz - Math.sin(a) * dx + Math.cos(a) * dz;
        const y = survey(x, z);
        if (y === undefined) continue;
        // Keep the open lower strand free of grass and parasols. On a flat sand
        // parcel the water footprint below supplies the dry-ground check instead.
        if (sandy && patch.size[1] > .5 && y < patch.position[1] + .38 * patch.size[1]) continue;
        const prop = memberObject(member, id, [x, y, z], turn);
        const [width, , depth] = prop.size, radius = Math.hypot(width, depth) / 2;
        if (edgeDistance(x, z, outline) < radius + .4 ||
            spawns.some(([sx,,sz]) => Math.hypot(x - sx, z - sz) < 4 + radius)) continue;
        const floor = survey.footprint(x, z, width, depth, prop.yaw);
        if (!floor || paving.footprint(x, z, width + 2, depth + 2, prop.yaw)) continue;
        const tree = prop.piece.startsWith("stage-tree-") || prop.piece === "coastal-feather-palm";
        // The parasol has one pole. Its canopy still reserves full clearance over the beach.
        const footWidth = tree ? .65 : prop.piece === "stage-prop-203" ? .35 : 0;
        const feet = footWidth ? survey.footprint(x, z, footWidth, footWidth, prop.yaw) : floor;
        const tolerance = member[0] === "scenic-grass-grid-light" ? 1.4 : .17;
        if (!feet || feet.high - feet.low > tolerance || (relief(x, z) ?? -Infinity) > y + .12 ||
            masks.some(test => test([x, z], radius, floor.low))) continue;
        added.push(prop);
        ids.add(id);
        masks.push(obstacle(prop));
      }
    }
  }
  return added;
}
