import { pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { building } from "./downtownBlocks.ts";
import { colliderBox } from "./excavation.ts";
import type { Point } from "./geoStreets.ts";
import { CARRIER } from "./harborPieces.ts";

import { waterfrontPlaces } from "./waterfrontPlaces.ts";

type LandSite = Exclude<keyof typeof waterfrontPlaces, "waterfront-big-e" | "geo-block-2-landmark">;
type Ground = (x: number, z: number) => number;
type Lot = { x: number; z: number; width: number; depth: number; facing: -1 | 1 };
const stone = "#e9dccc", glass = "#234c60", bronze = "#ac8256";

// The library portico, apparatus bays and clinic entrance face local +Z.
// X and Z below are fractions of the parcel. Heights are authored in metres.
function addPart(site: LayoutObject, x: number, y: number, z: number, w: number,
  h: number, d: number, color: string, solid = false) {
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  site.parts.push({ shape: "box", position: [x, round(y / site.size[1]), z],
    size: [w, round(h / site.size[1]), d], color, solid });
}

export function placePiece(id: string, piece: string, at: V3, yaw = 0, scale = 1) {
  const template = pieceById(piece)!;
  const size = template.size.map(n => n * scale) as V3;
  const item = colliderBox(id, piece, at, size, template.color, yaw, template.solid !== false);
  item.name = template.label;
  item.parts = structuredClone(template.parts);
  return item;
}

export function publicBuilding(site: LayoutObject, id: LandSite) {
  const h = site.size[1];
  const coat = id === "waterfront-fire" ? "#974e3b" : id === "waterfront-police" ? "#596f82" : stone;
  // The occupied envelope ends behind the entry apron. Sink the ground floor
  // far enough into the sloped lot to support its downhill corners.
  addPart(site, 0, (h - 2) / 2, -.04, .94, h + 2, .79, coat, true);
  addPart(site, 0, h, -.04, .97, .36, .82, "#d8c8ae");
  const fire = id === "waterfront-fire";
  for (let y = 2.2; y < h - .9; y += 3.5) {
    for (const side of [-1, 1]) {
      addPart(site, side * .47, y, -.04, .008, 1.5, .68, glass);
      if (!fire || y > 5) addPart(site, side * .28, y, .357, .31, 1.5, .01, glass);
    }
  }
  if (fire) {
    for (const x of [-.25, 0, .25]) {
      addPart(site, x, 1.95, .36, .2, 3.9, .012, "#ac4939");
      addPart(site, x, 2.7, .37, .168, .6, .012, "#294651");
      for (let y = .5; y < 2; y += .55) addPart(site, x, y, .37, .19, .075, .01, bronze);
    }
    addPart(site, 0, 4.5, .40, .89, .32, .11, "#e1b07b", true);
    return;
  }
  addPart(site, 0, 1.7, .36, .16, 3.4, .015, glass);
  addPart(site, 0, 3.7, .403, id === "waterfront-library" ? .78 : .42, .36, .17, bronze, true);
  if (id === "waterfront-library") {
    for (const x of [-.35, -.18, .18, .35]) addPart(site, x, 1.8, .457, .025, 3.6, .04, stone, true);
    // Copper clerestory reads above the neighboring service roofs.
    addPart(site, 0, h + .9, -.08, .57, 1.8, .46, "#628484", true);
  } else if (id === "waterfront-police") {
    addPart(site, 0, 4.65, .36, .39, 1.36, .024, "#1a3854");
    for (const x of [-.14, .14]) addPart(site, x, 4.65, .377, .023, .91, .015, "#e7ba6d");
  } else if (id === "waterfront-hospital") {
    addPart(site, 0, h - 2.9, .36, .2, 4.6, .024, "#225c64");
    for (const x of [-.048, .048]) addPart(site, x, h - 2.9, .379, .027, 3, .014, "#f1f5e8");
    addPart(site, 0, h - 2.9, .378, .081, .48, .014, "#f1f5e8");
    addPart(site, -.25, 4.4, .41, .38, .46, .16, "#41807c", true);
  } else {
    addPart(site, 0, 4.9, .36, .26, 1.35, .024, "#429283");
    addPart(site, -.075, 4.9, .376, .03, .95, .012, "#f7f3df");
    addPart(site, -.075, 4.9, .377, .075, .33, .012, "#f7f3df");
  }
}

function localPoint(lot: Lot, ground: Ground, x: number, z: number): V3 {
  const px = lot.x + x * lot.width * lot.facing;
  const pz = lot.z + z * lot.depth * lot.facing;
  return [px, ground(px, pz), pz];
}

function gasStation(site: LayoutObject, lot: Lot, ground: Ground) {
  const items = [site];
  // Separate shop, overhead canopy and pump islands leave two drive-through
  // aisles clear. There is no floor collider spanning the graded forecourt.
  addPart(site, 0, 1.1, -.33, .76, 5.6, .29, stone, true);
  addPart(site, 0, 2.05, -.18, .64, 2.9, .013, glass);
  addPart(site, 0, 4.08, -.33, .8, .42, .32, "#ac603b");
  addPart(site, 0, 5.55, .17, .91, .5, .48, "#cb754c", true);
  addPart(site, 0, 5.85, .17, .91, .13, .48, stone);
  for (const sign of [-1, 1]) {
    const x = sign * .235;
    addPart(site, x, 1.95, .09, .022, 6.7, .037, "#666e6a", true);
    items.push(placePiece(site.id + "-pump-" + (sign < 0 ? 1 : 2), "stage-prop-41",
      localPoint(lot, ground, x, .22), site.yaw));
  }
  return items;
}

function gardens(site: LayoutObject, lot: Lot, ground: Ground, seed: number) {
  const items = [site];
  // Keep a cross-shaped promenade between the planting beds. The beds,
  // benches and trees meet the terrain independently on every relief profile.
  for (const x of [-.29, .29]) for (const z of [-.25, .25]) {
    const p = localPoint(lot, ground, x, z);
    const y = p[1] - site.position[1];
    addPart(site, x, y - .09, z, .33, .86, .33, "#9a8470", true);
    addPart(site, x, y + .36, z, .31, .12, .30, "#7d984a");
    const species = x * z > 0 ? "stage-tree-birch-1" : "stage-tree-maple-2";
    const tree = placePiece(site.id + "-tree-" + items.length, species,
      [p[0], p[1] + .39, p[2]], (seed % 360 + items.length * 97) % 360, .47);
    // Retain the measured crown dimensions and trunk collision. The common
    // broadleaf renderer supplies wind motion and installed close-up models.
    tree.piece = "street-tree";
    tree.name = "Garden broadleaf";
    items.push(tree);
  }
  for (const sign of [-1, 1]) {
    items.push(placePiece(site.id + "-bench-" + items.length, "stage-prop-166",
      localPoint(lot, ground, sign * .26, 0), sign < 0 ? 0 : 180));
  }
  return items;
}

function makeSite(id: LandSite, lot: Lot, ground: Ground, seed: number) {
  const { x, z, width, depth, facing } = lot;
  const floor = ground(x, z), yaw = facing === 1 ? 0 : 180;
  if (id === "waterfront-harbor-tower") {
    const tower = building({ id, block: "waterfront", x, z, width, depth, height: 83, style: 1 });
    tower.position[1] = floor;
    tower.name = waterfrontPlaces[id].name;
    tower.yaw = yaw;
    addPart(tower, 0, -1, 0, 1, 2, 1, "#908b83", true);
    return [tower];
  }
  const heights = { "waterfront-library": 9, "waterfront-police": 11,
    "waterfront-fire": 8, "waterfront-hospital": 32, "waterfront-clinic": 7,
    "waterfront-fuel": 6, "waterfront-gardens": 2 };
  const site = colliderBox(id, id, [x, floor, z], [width, heights[id], depth], stone, yaw);
  site.name = waterfrontPlaces[id].name;
  site.parts = [];
  if (id === "waterfront-gardens") return gardens(site, lot, ground, seed);
  if (id === "waterfront-fuel") return gasStation(site, lot, ground);
  publicBuilding(site, id);
  if (id === "waterfront-fire") return [site, placePiece(id + "-hydrant", "stage-prop-152",
    localPoint(lot, ground, .44, .46))];
  return [site];
}

// These parcels belong to the two waterfront blocks of the authored pilot.
// Take the rectangle common to both street ends, so the diagonal Pacific
// Highway sidewalk stays clear even at the smallest supported compression.
export function waterfrontBlock(index: 0 | 1, ring: Point[], height: Ground, seed: number): LayoutObject[] {
  const xs = ring.map(p => p[0]).sort((a, b) => a - b);
  const zs = ring.map(p => p[1]);
  const left = xs[1] + 11, right = xs[xs.length - 2] - 11;
  const north = Math.min(...zs), south = Math.max(...zs);
  const pitch = (right - left) / 2;
  const width = Math.min(42, pitch - 4), depth = Math.min(28, (south - north) / 2 - 12);
  const frontages: LandSite[] = index === 0
    ? ["waterfront-hospital", "waterfront-clinic", "waterfront-library", "waterfront-police"]
    : ["waterfront-gardens", "waterfront-harbor-tower", "waterfront-fire", "waterfront-fuel"];
  return frontages.flatMap((id, i) => {
    const x = left + ((i % 2) + .5) * pitch;
    const facing = i < 2 ? -1 : 1;
    const z = (facing < 0 ? north : south) - facing * (9.7 + depth / 2);
    return makeSite(id, { x, z, width, depth, facing }, height, seed);
  });
}

export function waterfrontHarbor(west: number, north: number, south: number) {
  // The same waterline-to-flight-deck offset as the existing full-size
  // Harbor carrier. The surveyed hull stays entirely seaward of the wall.
  const halfBeam = pieceById(CARRIER)!.size[0] / 2;
  const carrier = placePiece("waterfront-big-e", CARRIER, [west - halfBeam - 9, 11, (north + south) / 2]);
  carrier.name = waterfrontPlaces["waterfront-big-e"].name;
  // Keep the visitor stop on the waterfront walkway and the western street
  // in range of GPS. Use the matching optical viewer from the street prop set.
  const viewer = placePiece("waterfront-big-e-entrance", "stage-prop-23",
    [west + 9, 0, (north + south) / 2], 90);
  viewer.name = "Big E viewing point";
  return [carrier, viewer];
}
