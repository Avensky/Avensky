import { registeredMarinaMoorings } from "../../vehicles/marinaCollection.ts";
import { emptyLayout, parseLayout, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox } from "./excavation.ts";
import type { landSurvey } from "./landSurvey.ts";

export const marinaOuterWaterX = 148;

function breakwaters(sea: number) {
  return [[-106,-21],[21,106]].map(([start,end], i) => {
    const rows = Array.from({length: 13}, (_, j): V3[] => {
      const z = start + (end - start) * j / 12;
      const x = marinaOuterWaterX - 3 + 2 * Math.sin(j / 12 * Math.PI);
      const cap = j === 0 || j === 12 ? sea - .3 : sea + 1.25 + .15 * Math.sin(j);
      return [[x - 5,sea - 5.65,z],[x - 1.6,cap,z],[x + 1.6,cap - .12,z],[x + 5,sea - 5.65,z]];
    });
    return terrainPatch("waterfront-breakwater-" + i, "Stone breakwater", rows, "#827c6c", "terrain-grid", "firm");
  });
}

function floatingDock(id: string, label: string, x: number, z: number, width: number, length: number, deck: number) {
  const item = colliderBox(id, "pier", [x,deck - 1.05,z], [width,1.05,length], "#a79373");
  item.name = label;
  for (const side of [-1,1]) item.parts.push(width > length
    ? {shape:"box",position:[0,.70,side * .49],size:[1,.22,.05],color:"#45595a",solid:false}
    : {shape:"box",position:[side * .49,.70,0],size:[.05,.22,1],color:"#45595a",solid:false});
  return item;
}

const cruiser = "flybridge-cruiser", catamaran = "cruising-catamaran", dinghy = "blue-sail-dinghy";
const runabout = "classic-wood-runabout", fishing = "red-center-console";
const basinFleet = [cruiser, runabout, catamaran, cruiser, dinghy, catamaran, fishing, cruiser, catamaran, runabout];
const coveFleet = [dinghy, catamaran, runabout, fishing, cruiser, dinghy, runabout, catamaran, dinghy, cruiser];
const sides = [-1, 1] as const;

export function waterfrontMarina(style: "yacht-basin" | "marina-cove", shoreX: number, pierZ: number,
    sea: number, ground: ReturnType<typeof landSurvey>, seed: number) {
  const yacht = style === "yacht-basin", deck = sea + .82;
  const quayX = yacht ? 32 : 30, quayWidth = 3.2;
  const landward = quayX - quayWidth / 2, seaward = quayX + quayWidth / 2;
  const dockZs = yacht ? [-52, 0, 52] : [-72, -18];
  const south = dockZs[0] - 6, north = dockZs[dockZs.length - 1] + 6;
  const ramp = sides.map(side => {
    const z = pierZ + side * 1.45;
    return [[shoreX,ground(shoreX,z)! + .035,z],[landward,deck,z]] as V3[];
  });
  const shared = [
    terrainPatch("waterfront-gangway", "Shore-to-pontoon gangway", ramp, "#bbab8d", "terrain-grid", "firm"),
    floatingDock("waterfront-pontoon", "Marginal walkway", quayX, (south+north)/2, quayWidth, north-south, deck),
  ];
  for (const [team,z,yaw] of [["red",-88,0],["blue",88,180]] as const) {
    const berth = colliderBox("naval-berth-" + team, "naval-berth", [marinaOuterWaterX+20,sea,z], [12,.04,24], "#60b6b0", yaw, false);
    berth.name = team === "red" ? "South recreational launch berth" : "North recreational launch berth";
    shared.push(berth);
  }
  const hulls = parseLayout({...emptyLayout(COASTAL_MAP_ID), objects:registeredMarinaMoorings.map(hull =>
    ({...hull, position:[0,sea - hull.draft,0]}))}).objects;
  const templates = new Map(hulls.map(o => [o.piece.slice("stage-marina-".length), o]));
  const firstMooring = new Set<string>();
  function moor(template: LayoutObject, key: string, label: string, x: number, z: number, yaw: number): LayoutObject {
    const slug = template.piece.slice("stage-marina-".length);
    const id = "marina-moored-waterfront-" + (firstMooring.has(slug) ? key : slug);
    firstMooring.add(slug);
    return {...structuredClone(template), id, name:label + " · " + template.name,
      position:[x,template.position[1],z], yaw};
  }

  const fleet = yacht ? basinFleet : coveFleet;
  const dockWidth = yacht ? 3 : 2.6, fingerWidth = yacht ? 1.4 : 1.2, fenderGap = yacht ? .4 : .3;
  // The marginal walkway links every dock to the same gangway. Ten boats on
  // each side share five finger piers in pairs, each within easy boarding reach.
  const rows = dockZs.map((z, index) => {
    const pieces: LayoutObject[] = [];
    const letter = String.fromCharCode(65 + index), dock = "waterfront-dock-" + letter.toLowerCase();
    // Leave a turning radius between the first occupied slip and the marginal walk.
    let nextX = seaward + 8.5;
    for (let pair = 0; pair < 5; pair++) {
      const slips = sides.flatMap((side, row) => sides.map((tie, col) => {
        const slot = 2 * pair + col;
        const offset = ((seed >>> 0) % fleet.length + 3 * index + 7 * row) % fleet.length;
        const smallCraft = !yacht && index === 0 && row === 0 && pair === 0;
        const slug = smallCraft ? (col === 0 ? "solo-wood-kayak" : "tandem-wood-kayak") : fleet[(slot + offset) % fleet.length];
        return {side, tie, number:slot+1, boat:templates.get(slug)};
      }));
      // Use the beam of the larger hull on each edge of the opposing fingers.
      // A catamaran therefore reserves its full width on both sides of the main
      // dock before the next finger station is laid out.
      const beam = (tie: number) => Math.max(...slips.filter(s => s.tie === tie).map(s => s.boat?.size[0] ?? 3));
      const x = nextX + beam(-1) + fenderGap + fingerWidth/2;
      for (const side of sides) {
        const members = slips.filter(s => s.side === side);
        const length = Math.max(5, ...members.map(s => (s.boat?.size[2] ?? 7) * .94));
        const edge = z + side * dockWidth/2;
        const row = side === 1 ? "N" : "S", number = pair + 1;
        pieces.push(floatingDock("waterfront-finger-" + letter + "-" + row + number, "Dock " + letter + " · finger " + row + number,
          x, edge + side * length/2, fingerWidth, length, deck));
        for (const slip of members) if (slip.boat) {
          const [hullBeam,,hullLength] = slip.boat.size, bowGap = hullLength > 8 ? .8 : .5;
          const slipName = letter + "-" + row + slip.number;
          pieces.push(moor(slip.boat, slipName, "Slip " + slipName, x + slip.tie * ((fingerWidth + hullBeam)/2 + fenderGap),
            edge + side * (hullLength/2 + bowGap), side === 1 ? 180 : 0));
        }
      }
      nextX = x + fingerWidth/2 + fenderGap + beam(1) + 1.25;
    }
    const end = nextX + 1;
    pieces.push(floatingDock(dock + "-walk", "Dock " + letter + " · main walk", (seaward + end)/2, z, end-seaward, dockWidth, deck));
    return {id:dock, name:"Dock " + letter, pieces, parentId:"waterfront-slips"};
  });
  if (yacht) {
    const large = templates.get("stepped-glass-superyacht");
    // South of the gangway, the outer end offers a straight 60 m departure.
    if (large) shared.push(moor(large, "superyacht", "South end side tie", landward - large.size[0]/2 - .8,
      south + 3 + large.size[2]/2, 0));
    shared.push(...breakwaters(sea));
  }
  return {shared, rows};
}
