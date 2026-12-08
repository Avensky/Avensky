import { emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox } from "./excavation.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { landSurvey } from "./landSurvey.ts";
import { marinaOuterWaterX, waterfrontMarina } from "./waterfrontMarina.ts";
import { planWaterfrontParking } from "./waterfrontParking.ts";
import { furnishWaterfront } from "./waterfrontPlanting.ts";
import { yachtClubLanding } from "./yachtClubLanding.ts";
import { workingHarbor, workingHarborNames, type WorkingHarborStyle } from "./workingHarbor.ts";

export const shorelineNames = {
  "yacht-basin": "Yacht basin", "marina-cove": "Marina cove", "dune-beach": "Dune beach",
} as const;
export type ShorelineStyle = keyof typeof shorelineNames;
export const waterfrontNames = {...shorelineNames, ...workingHarborNames, "yacht-club-landing":"Yacht club restaurant"} as const;
export type WaterfrontStyle = keyof typeof waterfrontNames;

export function isWorkingHarborStyle(style: WaterfrontStyle): style is WorkingHarborStyle | "yacht-club-landing" {
  return style === "yacht-club-landing" || Object.hasOwn(workingHarborNames, style);
}

const sea = -2;
const west = -91, halfLength = 125;
const stations = Array.from({ length: 2 * halfLength / 5 + 1 }, (_, i) => i * 5 - halfLength);

// Dimensions are local game metres. A common cross-section connects the park,
// dry sand, intertidal beach and bed along precisely the same triangle edges.
function shoreline(style: ShorelineStyle, seed: number) {
  const phase = (Math.imul(seed ^ (seed >>> 16), 2654435761) >>> 0) / 4294967296 * Math.PI * 2;
  return (z: number) => {
    const ripple = Math.sin(z * .042 + phase) + .5 * Math.cos(z * .082 - phase);
    const cove = Math.exp(-((z - 37) ** 2) / 950);
    const x = style === "yacht-basin" ? 2 + 2.8 * ripple :
      style === "marina-cove" ? 7 - 15 * cove + 3.1 * ripple : 9 + 6 * ripple;
    const width = style === "yacht-basin" ? 13 : style === "marina-cove" ? 18 + 4 * cove : 25;
    const back = x - width;
    const backY = style === "dune-beach" ? .6 + .45 * Math.cos(z * .032 + phase) : .16;
    return { x, back, backY };
  };
}

function terrain(style: ShorelineStyle, shore: ReturnType<typeof shoreline>) {
  const park: V3[][] = [], beach: V3[][] = [], bed: V3[][] = [];
  const waters: LayoutObject[] = [];
  const sheltered = style !== "dune-beach";
  const east = sheltered ? marinaOuterWaterX + 40 : 113;
  const water = (id: string, start: number, end: number, z: number, length: number, open: boolean) => {
    const o = colliderBox(id, open ? "coastal-water-visual" : "excavated-water",
      [(start + end) / 2, sea - .04, z], [end - start, .04, length], open ? "#407f91" : "#578e87", 0, false);
    o.name = open ? "Open coastal water" : "Sheltered marina water";
    waters.push(o);
  };
  for (const [i, z] of stations.entries()) {
    const { x, back, backY } = shore(z);
    // Leave a level inland verge for the access road and grade the backdune above it.
    park.push([[west,-.06,z],[-69,-.06,z],[-48,style === "dune-beach" ? backY + .7 : .2,z],[back,backY,z]]);
    beach.push([[back,backY,z],[(x + back) / 2,(backY + sea) / 2 + .1,z],[x,sea,z],[x + 8,sea - 1.15,z]]);
    bed.push([[x + 8,sea - 1.15,z],[x + 24,sea - 4.5,z],[east,sea - 5.8,z]]);
    if (i) {
      const prev = stations[i - 1];
      // Enclose the tilted waterline between stations. The triangle shore covers
      // the narrow dry lip; no collision slab is added to the water surface.
      water("waterfront-water-" + i, Math.min(x, shore(prev).x) - .35, sheltered ? marinaOuterWaterX : east,
        (prev + z) / 2, z - prev, !sheltered);
    }
  }
  if (sheltered) water("waterfront-seaward", marinaOuterWaterX, east, 0, 2 * halfLength, true);
  return [
    terrainPatch("waterfront-park", style === "dune-beach" ? "Vegetated backdune" : "Waterfront park",
      park, style === "dune-beach" ? "#9a9a68" : "#839369", "terrain-grid", "grass"),
    terrainPatch("waterfront-beach", "Sand beach and intertidal shore", beach, "#d4ba8e", "terrain-grid", "sand"),
    terrainPatch("waterfront-bed", "Submerged sand and channel bed", bed, "#968b70", "terrain-grid", "sand"), ...waters,
  ];
}

type Ground = ReturnType<typeof landSurvey>;
function access(style: ShorelineStyle, shore: ReturnType<typeof shoreline>, ground: Ground, pierZ: number) {
  const dunes = style === "dune-beach";
  const surface = (x: number, z: number): V3 => [x, ground(x, z)! + .035, z];
  const parkPathX = (z: number) => dunes ? -53 + 3 * Math.sin(z * .043) : shore(z).back - 8;
  const walkWidth = dunes ? 2 : 3.8;
  const promenade = stations.map(z => [surface(parkPathX(z) - walkWidth / 2, z), surface(parkPathX(z) + walkWidth / 2, z)]);
  const sandEnd = dunes ? shore(pierZ).x - 5 : shore(pierZ).back;
  const across = (id: string, label: string, z: number, x0: number, x1: number, width: number, pavement: boolean) => {
    const steps = Math.ceil((x1 - x0) / 2);
    const rows = [-1,1].map(side => Array.from({length: steps + 1}, (_, i) =>
      surface(x0 + (x1 - x0) * i / steps, z + side * width / 2)));
    return terrainPatch(id, label, rows, pavement ? "#b8b0a1" : "#ad977a", "terrain-grid", pavement ? "firm" : "dirt");
  };
  const objects = [
    ...landscapeRoad([[ -80,0,-halfLength ],[ -80,0,halfLength ]], "waterfront", () => "Waterfront access road"),
    terrainPatch("waterfront-promenade", dunes ? "Backdune walking trail" : "Waterfront promenade",
      promenade, dunes ? "#ad977a" : "#bdb4a4", "terrain-grid", dunes ? "dirt" : "firm"),
    across("waterfront-access-path", dunes ? "Marked beach access" : "Shore entrance", pierZ, -75.5, sandEnd, dunes ? 2 : 3.8, !dunes),
  ];
  if (style === "marina-cove") {
    // A separate drive-to-water route ends below the waterline. Keep the
    // public bathing beach north of this access and away from the dock fingers.
    objects.push(across("waterfront-launch", "Small-craft launch ramp", 17, -75.5, shore(17).x + 9, 6, true));
  }
  return { objects, promenade };
}

function parkingFootpath(apron: LayoutObject, promenade: V3[][], ground: Ground) {
  // The district's north–south road has room for parking only on the park side.
  // Meet the open east end of its aisle and share the promenade's actual edge.
  const [cx, base, cz] = apron.position, x0 = cx + apron.size[0] / 2;
  const edges = [cz - 1.2, ...stations.filter(z => Math.abs(z - cz) < 1.2), cz + 1.2];
  const ends = edges.map(z => {
    const i = stations.findIndex(next => next >= z);
    const a = promenade[i - 1][0], b = promenade[i][0], t = (z - a[2]) / (b[2] - a[2]);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), z] as V3;
  });
  const steps = Math.max(2, Math.ceil(Math.max(...ends.map(point => point[0] - x0)) / 2));
  const rows = ends.map(([endX, endY, z]) => Array.from({length: steps + 1}, (_, i): V3 => {
    const x = x0 + (endX - x0) * i / steps;
    const y = i === 0 ? base + apron.size[1] : i === steps ? endY : ground(x, z)! + .035;
    return [x, y, z];
  }));
  return terrainPatch("waterfront-parking-walk", "Parking to promenade", rows, "#bdb4a4", "terrain-grid", "firm");
}

export function waterfrontDistrict(style: WaterfrontStyle, seed: number, includeParking = false): WorldLayout {
  if (!Object.hasOwn(waterfrontNames, style) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw Error("Choose a waterfront style and a whole seed from 0 to 4294967295.");
  if (style === "yacht-club-landing") return yachtClubLanding(seed);
  if (isWorkingHarborStyle(style)) return workingHarbor(style, seed);
  // Leave a complete 60 m hull length in navigable water beyond the yacht berth.
  const shore = shoreline(style, seed), pierZ = style === "marina-cove" ? -49 : style === "yacht-basin" ? 20 : 0;
  const land = terrain(style, shore), survey = landSurvey(land);
  const { objects: routes, promenade } = access(style, shore, survey, pierZ);
  const docks = style === "dune-beach" ? {shared:[], rows:[]} : waterfrontMarina(style, shore(pierZ).back, pierZ, sea, survey, seed);
  const spawns = [
    {id:"spawn-red-1",team:"red",position:[-82,0,-72] as V3,yaw:0},
    {id:"spawn-blue-1",team:"blue",position:[-78,0,72] as V3,yaw:180},
  ];
  const site = [...land, ...routes, ...docks.shared, ...docks.rows.flatMap(row => row.pieces)];
  const starts = spawns.map(s => s.position);
  const parking = includeParking && style !== "dune-beach" ? planWaterfrontParking(site, land[0], seed, starts) : [];
  const apron = parking.find(item => item.piece === "garage-apron");
  if (apron) parking.push(parkingFootpath(apron, promenade, survey));
  const planting = furnishWaterfront([...site, ...parking], style, seed, undefined, starts);
  const groups = [
    {id:"waterfront-shore", name:"Shore and water", pieces:land, parentId:null},
    {id:"waterfront-access", name:"Public waterfront access", pieces:routes, parentId:null},
    {id:"waterfront-slips", name:"Docks and slips", pieces:docks.shared, parentId:null},
    ...docks.rows,
    {id:"waterfront-parking", name:"Visitor parking", pieces:parking, parentId:null},
    {id:"waterfront-furnishings", name:"Park planting and furnishings", pieces:planting, parentId:null},
  ].filter(g => g.pieces.length);
  return parseLayout({...emptyLayout(COASTAL_MAP_ID), title:waterfrontNames[style], repeat:false, ground:false,
    objects:groups.flatMap(g => g.pieces), spawns, groups:groups.map(g => ({
      id:g.id, name:g.name, kind:g.parentId ? "block" : "district", parentId:g.parentId, objectIds:g.pieces.map(o => o.id),
    }))});
}
