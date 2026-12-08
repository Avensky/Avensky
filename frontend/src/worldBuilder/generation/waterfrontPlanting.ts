import { footprint, layoutShapeCount, makePieceObject, MAX_LAYOUT_OBJECTS, MAX_LAYOUT_PARTS, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey, terrainFaces } from "./landSurvey.ts";
import { footprintObstacle } from "./westRidgeApproach.ts";
import { isWaterRegion } from "./waterRegions.ts";
import { planWaterfrontParking } from "./waterfrontParking.ts";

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

type Point = [number, number];
type ShoreContact = {x: number; z: number; level: number};
const generatedGround = /(?:^|-)waterfront-(?:park|beach)$/;

function waterGeometry(tile: LayoutObject) {
  const a = tile.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const hx = tile.size[0]/2, hz = tile.size[2]/2;
  return {
    level: tile.position[1] + tile.size[1],
    // A submerged or buried tile may extend well under the land. Distinguish
    // its actual edge from a point deep inside its plan-view rectangle.
    gap(x: number, z: number) {
      const dx = x - tile.position[0], dz = z - tile.position[2];
      const u = Math.abs(c * dx - s * dz) - hx;
      const v = Math.abs(s * dx + c * dz) - hz;
      return Math.hypot(Math.max(0, u), Math.max(0, v)) + Math.min(0, Math.max(u, v));
    },
    // Step across the nearest tile boundary. A neighbor at the same waterline
    // makes this an internal tile seam, which has no dry shoreline.
    outside(x: number, z: number): Point {
      const dx = x - tile.position[0], dz = z - tile.position[2];
      const u = c*dx-s*dz, v = s*dx+c*dz;
      const ex = Math.abs(u)-hx, ez = Math.abs(v)-hz;
      const ou = ex >= ez || ex > 0 ? (u < 0 ? -1 : 1)*(hx+.35) : u;
      const ov = ez >= ex || ez > 0 ? (v < 0 ? -1 : 1)*(hz+.35) : v;
      return [tile.position[0] + c*ou+s*ov, tile.position[2] - s*ou+c*ov];
    },
  };
}

function* edgeSamples(a: Point, b: Point) {
  const count = Math.max(1, Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1]) / 8));
  for (let i = 0; i < count; i++) yield [a[0]+(b[0]-a[0])*i/count, a[1]+(b[1]-a[1])*i/count] as Point;
}

// Water may stop at a dry parcel edge, or cover a sloping mesh up to an
// intertidal contour. In either case record the actual shoreline on this mesh.
function* shoreContacts(patch: LayoutObject, waters: ReturnType<typeof waterGeometry>[]): Generator<ShoreContact> {
  const [cx, base, cz] = patch.position, radius = Math.hypot(patch.size[0], patch.size[2])/2;
  const nearby = waters.filter(w => w.gap(cx, cz) <= radius + 16 &&
    base + patch.size[1] > w.level + .05 && base <= w.level + 7);
  if (!nearby.length) return;
  const outline = footprint(patch), survey = landSurvey([patch]);
  for (let i = 0; i < outline.length; i++) {
    for (const point of edgeSamples(outline[i], outline[(i+1)%outline.length])) {
      const y = survey(...point);
      if (y === undefined) continue;
      const water = nearby.find(w => {
        if (Math.abs(w.gap(...point)) > 16 || y < w.level - 1 || y > w.level + 7) return false;
        const outside = w.outside(...point);
        return !nearby.some(other => other !== w && Math.abs(other.level-w.level) < .35 && other.gap(...outside) <= 0);
      });
      if (water) yield {x:point[0], z:point[1], level:water.level};
    }
  }
  for (const level of new Set(nearby.map(w => w.level))) {
    if (base >= level || base + patch.size[1] <= level) continue;
    const tiles = nearby.filter(w => w.level === level);
    for (const face of terrainFaces([patch])) {
      const crossing: Point[] = [];
      for (let i = 0; i < 3; i++) {
        const a = face[i], b = face[(i+1)%3];
        if ((a[1] > level) === (b[1] > level)) continue;
        const t = (level-a[1])/(b[1]-a[1]);
        crossing.push([a[0]+(b[0]-a[0])*t, a[2]+(b[2]-a[2])*t]);
      }
      if (crossing.length === 2) for (const point of edgeSamples(crossing[0], crossing[1]))
        if (tiles.some(w => w.gap(...point) <= .05)) yield {x:point[0], z:point[1], level};
    }
  }
}

function shoreParcels(objects: LayoutObject[], scopeIds: ReadonlySet<string> | undefined, allContacts: boolean) {
  const waters = objects.filter(isWaterRegion).map(waterGeometry);
  const sites = new Map<LayoutObject, ShoreContact[] | undefined>();
  for (const item of objects) {
    if (!isWaterfrontGround(item) || (scopeIds && !scopeIds.has(item.id))) continue;
    if (generatedGround.test(item.id)) {
      sites.set(item, undefined);
      continue;
    }
    const contacts = shoreContacts(item, waters);
    if (allContacts) {
      const points = [...contacts];
      if (points.length) sites.set(item, points);
    } else if (!contacts.next().done) sites.set(item, undefined);
  }
  return sites;
}

export function waterfrontAreaSites(objects: LayoutObject[], scopeIds?: ReadonlySet<string>): LayoutObject[] {
  return [...shoreParcels(objects, scopeIds, false).keys()];
}

type FurnishedSite = {site: LayoutObject; addedPieces: LayoutObject[]};
type BudgetLimit = "objects" | "shapes";
type FurnishingPlan = {sites: FurnishedSite[]; possibleCount: number; capacityLimited: boolean; limits: BudgetLimit[]; parkingLots: number};

export function planWaterfrontAreaFurnishings(objects: LayoutObject[], style: WaterfrontStyle, seed: number,
    scopeIds?: ReadonlySet<string>, spawns: V3[] = [], includeParking = false): FurnishingPlan {
  return budgetedFurnishings(objects, shoreParcels(objects, scopeIds, true), style, seed, spawns, includeParking);
}

export function planWaterfrontPatchFurnishings(objects: LayoutObject[], style: WaterfrontStyle, seed: number,
    selectedId: string, spawns: V3[] = [], includeParking = false): FurnishingPlan {
  const patch = objects.find(o => o.id === selectedId && isWaterfrontGround(o));
  return budgetedFurnishings(objects, new Map(patch ? [[patch, undefined]] : []), style, seed, spawns, includeParking);
}

export function furnishWaterfrontAreas(objects: LayoutObject[], style: WaterfrontStyle, seed: number,
    scopeIds?: ReadonlySet<string>, spawns: V3[] = []): FurnishedSite[] {
  return planWaterfrontAreaFurnishings(objects, style, seed, scopeIds, spawns).sites;
}

// Admit complete, physically viable slots (one seating area, picnic spot or planting)
// in rounds so that earlier beaches cannot consume every remaining piece or shape.
function budgetedFurnishings(objects: LayoutObject[], parcels: Map<LayoutObject, ShoreContact[] | undefined>,
    style: WaterfrontStyle, seed: number, spawns: V3[], includeParking: boolean): FurnishingPlan {
  const sites: FurnishedSite[] = [...parcels.keys()].map(site => ({site, addedPieces:[]}));
  const possible = new Set<string>(), limits = new Set<BudgetLimit>();
  let piecesLeft = MAX_LAYOUT_OBJECTS - objects.length, shapesLeft = MAX_LAYOUT_PARTS - layoutShapeCount(objects);
  let occupied = objects;
  function admit(site: FurnishedSite, slot: LayoutObject[]) {
    for (const item of slot) possible.add(item.id);
    const cost = layoutShapeCount(slot);
    if (slot.length > piecesLeft) limits.add("objects");
    if (cost > shapesLeft) limits.add("shapes");
    if (slot.length > piecesLeft || cost > shapesLeft) return false;
    site.addedPieces.push(...slot);
    piecesLeft -= slot.length;
    shapesLeft -= cost;
    return true;
  }

  // Reserve complete entrances and aisles before trying furniture on the surrounding lawn.
  let parkingLots = 0;
  if (includeParking && style !== "dune-beach") for (const result of sites) {
    if (result.site.terrain?.surface !== "grass") continue;
    const contacts = parcels.get(result.site);
    const nearShore = contacts && ((x: number, z: number, y: number) =>
      contacts.some(p => y <= p.level + 7 && Math.hypot(x - p.x, z - p.z) <= 90));
    const lot = planWaterfrontParking(occupied, result.site, seed, spawns, nearShore);
    if (lot.length && admit(result, lot)) {
      occupied = [...occupied, ...lot];
      parkingLots++;
    }
  }
  for (;;) {
    const proposals = furnishSites(occupied, parcels, style, seed, spawns);
    const rounds = Math.max(0, ...proposals.map(s => s.slots.length));
    const accepted: LayoutObject[] = [];
    for (let round = 0; round < rounds; round++) for (const [i, proposal] of proposals.entries()) {
      const slot = proposal.slots[round];
      if (slot && admit(sites[i], slot)) accepted.push(...slot);
    }
    // A group excluded at capacity may have blocked a smaller neighboring group
    // during its geometric trial. Use any residual room now, in this same preview.
    if (!limits.size || !accepted.length || piecesLeft <= 0 || shapesLeft <= 0) break;
    occupied = [...occupied, ...accepted];
  }
  return {sites, possibleCount:possible.size, capacityLimited:limits.size > 0, limits:[...limits], parkingLots};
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
    ? item.id === selectedId : generatedGround.test(item.id)));
  return furnishSites(objects, new Map(patches.map(p => [p, undefined])), style, seed, spawns).flatMap(s => s.addedPieces);
}

function furnishSites(objects: LayoutObject[], sites: Map<LayoutObject, ShoreContact[] | undefined>, style: WaterfrontStyle,
    seed: number, spawns: V3[]) {
  const result: (FurnishedSite & {slots: LayoutObject[][]})[] = [];
  const added: LayoutObject[] = [];
  const ids = new Set(objects.map(o => o.id));
  for (const [patch, contacts] of sites) {
    const addedPieces: LayoutObject[] = [];
    const slots: LayoutObject[][] = [];
    result.push({site:patch, addedPieces, slots});
    const outline = footprint(patch), survey = landSurvey([patch]);
    const beside = footprintObstacle(patch);
    const nearPatch = (o: LayoutObject) => {
      const point: Point = [o.position[0], o.position[2]];
      return o !== patch && beside(point, point, Math.hypot(o.size[0], o.size[2])/2 + (isWaterRegion(o) ? 65 : 13));
    };
    const nearby = objects.filter(nearPatch);
    const masks = [...nearby.filter(o => !o.terrain), ...added.filter(nearPatch)].map(obstacle);
    const shoreWater = nearby.filter(isWaterRegion);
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
        ? patch.yaw + random() * 360 : waterfrontHeading(shoreWater, cx, cz, patch.yaw + 90) + (random() - .5) * (sandy ? 32 : 8);
      const a = turn * Math.PI / 180, slot = key + "-waterfront-slot-" + ix + "-" + iz + "-";
      const slotMembers: LayoutObject[] = [];
      for (const [i, member] of group.entries()) {
        // Chairs stay with their shade and bins with their seating or bike rack.
        if (i && !ids.has(slot + "0")) break;
        const id = slot + i;
        if (ids.has(id)) continue;
        const [, dx = 0, dz = 0] = member;
        const x = cx + Math.cos(a) * dx + Math.sin(a) * dz, z = cz - Math.sin(a) * dx + Math.cos(a) * dz;
        const y = survey(x, z);
        if (y === undefined || Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 100000) continue;
        // A single surveyed terrain mesh can extend inland or up a coastal cliff.
        if (contacts && !contacts.some(p => y <= p.level + 7 && Math.hypot(x-p.x, z-p.z) <= (sandy ? 32 : 48))) continue;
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
        addedPieces.push(prop);
        slotMembers.push(prop);
        ids.add(id);
        masks.push(obstacle(prop));
      }
      if (slotMembers.length) slots.push(slotMembers);
    }
  }
  return result;
}
