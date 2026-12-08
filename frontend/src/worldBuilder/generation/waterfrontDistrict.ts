import { registeredMarinaMoorings } from "../../vehicles/marinaCollection.ts";
import { emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox } from "./excavation.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { landSurvey } from "./landSurvey.ts";
import { planWaterfrontParking } from "./waterfrontParking.ts";
import { furnishWaterfront } from "./waterfrontPlanting.ts";

export const waterfrontNames = {
  "yacht-basin": "Yacht basin", "marina-cove": "Marina cove", "dune-beach": "Dune beach",
} as const;
export type WaterfrontStyle = keyof typeof waterfrontNames;

const sea = -2;
const deck = sea + 0.82;
const west = -91, east = 113, halfLength = 125;
const stations = Array.from({ length: 2 * halfLength / 5 + 1 }, (_, i) => i * 5 - halfLength);

// Dimensions are local game metres. A common cross-section connects the park,
// dry sand, intertidal beach and bed along precisely the same triangle edges.
function shoreline(style: WaterfrontStyle, seed: number) {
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

function terrain(style: WaterfrontStyle, shore: ReturnType<typeof shoreline>) {
  const park: V3[][] = [], beach: V3[][] = [], bed: V3[][] = [];
  const waters: LayoutObject[] = [];
  const sheltered = style !== "dune-beach";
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
      water("waterfront-water-" + i, Math.min(x, shore(prev).x) - .35, sheltered ? 74 : east,
        (prev + z) / 2, z - prev, !sheltered);
    }
  }
  if (sheltered) water("waterfront-seaward", 74, east, 0, 2 * halfLength, true);
  return [
    terrainPatch("waterfront-park", style === "dune-beach" ? "Vegetated backdune" : "Waterfront park",
      park, style === "dune-beach" ? "#9a9a68" : "#839369", "terrain-grid", "grass"),
    terrainPatch("waterfront-beach", "Sand beach and intertidal shore", beach, "#d4ba8e", "terrain-grid", "sand"),
    terrainPatch("waterfront-bed", "Submerged sand and channel bed", bed, "#968b70", "terrain-grid", "sand"), ...waters,
  ];
}

type Ground = ReturnType<typeof landSurvey>;
function access(style: WaterfrontStyle, shore: ReturnType<typeof shoreline>, ground: Ground, pierZ: number) {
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

function breakwater() {
  return [[-106,-21],[21,106]].map(([start,end], i) => {
    const rows = Array.from({length: 13}, (_, j): V3[] => {
      const z = start + (end - start) * j / 12;
      const x = 73 + 2 * Math.sin(j / 12 * Math.PI);
      const cap = j === 0 || j === 12 ? sea - .3 : sea + 1.25 + .15 * Math.sin(j);
      return [[x - 5,sea - 5.65,z],[x - 1.6,cap,z],[x + 1.6,cap - .12,z],[x + 5,sea - 5.65,z]];
    });
    return terrainPatch("waterfront-breakwater-" + i, "Stone breakwater", rows, "#827c6c", "terrain-grid", "firm");
  });
}

function floatingDock(id: string, label: string, x: number, z: number, width: number, length: number) {
  const item = colliderBox(id, "pier", [x,deck - 1.05,z], [width,1.05,length], "#a79373");
  item.name = label;
  // A shallow fender on each long edge and one solid deck underfoot.
  for (const side of [-1,1]) item.parts.push(width > length
    ? {shape:"box",position:[0,.70,side * .49],size:[1,.22,.05],color:"#45595a",solid:false}
    : {shape:"box",position:[side * .49,.70,0],size:[.05,.22,1],color:"#45595a",solid:false});
  return item;
}

function marina(style: "yacht-basin" | "marina-cove", shore: ReturnType<typeof shoreline>, pierZ: number, ground: Ground) {
  const yacht = style === "yacht-basin";
  const spineX = yacht ? 35 : 34, spineWidth = yacht ? 3.4 : 2.2;
  const objects: LayoutObject[] = [];
  const anchor = shore(pierZ).back, end = spineX - spineWidth / 2;
  const rows = [-1,1].map(side => {
    const z = pierZ + side * 1.45;
    return [[anchor,ground(anchor,z)! + .035,z],[end,deck,z]] as V3[];
  });
  objects.push(terrainPatch("waterfront-gangway", "Shore-to-pontoon gangway", rows, "#bbab8d", "terrain-grid", "firm"),
    floatingDock("waterfront-pontoon", "Walkable floating pontoon", spineX, yacht ? pierZ - 20 : pierZ, spineWidth, yacht ? 116 : 22));
  for (const [team, z, yaw] of [["red", -88, 0], ["blue", 88, 180]] as const) {
    const berth = colliderBox("naval-berth-" + team, "naval-berth", [96,sea,z], [12,.04,24], "#60b6b0", yaw, false);
    berth.name = team === "red" ? "South recreational launch berth" : "North recreational launch berth";
    objects.push(berth);
  }
  // Validate the same installed hull templates the playable marina uses, with
  // their origins positioned at their individual draft below this waterline.
  const hulls = parseLayout({...emptyLayout(COASTAL_MAP_ID), objects:registeredMarinaMoorings.map(hull =>
    ({...hull, position:[0,sea - hull.draft,0]}))}).objects;
  const hull = (slug: string) => hulls.find(item => item.piece === "stage-marina-" + slug);
  const moor = (template: LayoutObject, x: number, z: number, yaw: number) => {
    const slug = template.piece.slice("stage-marina-".length);
    objects.push({ ...structuredClone(template), id: "marina-moored-waterfront-" + slug,
      position: [x,template.position[1],z], yaw });
  };
  let fingerCount = 0;
  function finger(side: -1 | 1, along: number, length: number, boat?: string, tieEdge = 1) {
    const width = yacht ? 1.6 : 1.15;
    const inner = spineX + side * spineWidth / 2, z = pierZ + along;
    objects.push(floatingDock("waterfront-finger-" + fingerCount, "Finger pier " + (fingerCount + 1),
      inner + side * length / 2, z, length, width));
    fingerCount++;
    const vessel = boat && hull(boat);
    if (!vessel) return;
    const [beam,,hullLength] = vessel.size;
    // All eight fitted hulls use local +Z for the bow. Turn toward the headwalk
    // and leave boarding clearance between the measured beam and finger fender.
    moor(vessel, inner + side * (hullLength / 2 + (yacht ? .8 : .45)),
      z + tieEdge * ((width + beam) / 2 + (yacht ? .4 : .22)), side * -90);
  }
  if (yacht) {
    // The deep seaward row takes the wider boats. Smaller craft use the
    // landward row north of the gangway and leave through its north end.
    finger(1, -65, 16, "flybridge-cruiser");
    finger(1, -54, 16);
    finger(1, 12, 13, "cruising-catamaran");
    finger(1, 23, 13);
    finger(-1, 12, 7.4, "classic-wood-runabout");
    finger(-1, 23, 7.4, "red-center-console", -1);
    const large = hull("stepped-glass-superyacht");
    if (large) moor(large, spineX - (spineWidth + large.size[0]) / 2 - .8, pierZ - 75 + large.size[2] / 2, 0);
    objects.push(...breakwater());
  } else {
    finger(1, -6, 5.6, "blue-sail-dinghy");
    finger(1, 6, 5.6);
    finger(-1, -6, 5.5, "tandem-wood-kayak", -1);
    finger(-1, 6, 4.7, "solo-wood-kayak");
  }
  return objects;
}

export function waterfrontDistrict(style: WaterfrontStyle, seed: number, includeParking = false): WorldLayout {
  if (!Object.hasOwn(waterfrontNames, style) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw Error("Choose a waterfront style and a whole seed from 0 to 4294967295.");
  // Leave a complete 60 m hull length in navigable water beyond the yacht berth.
  const shore = shoreline(style, seed), pierZ = style === "marina-cove" ? -49 : style === "yacht-basin" ? 20 : 0;
  const land = terrain(style, shore), survey = landSurvey(land);
  const { objects: routes, promenade } = access(style, shore, survey, pierZ);
  const docks = style === "dune-beach" ? [] : marina(style, shore, pierZ, survey);
  const spawns = [
    {id:"spawn-red-1",team:"red",position:[-82,0,-72] as V3,yaw:0},
    {id:"spawn-blue-1",team:"blue",position:[-78,0,72] as V3,yaw:180},
  ];
  const site = [...land, ...routes, ...docks], starts = spawns.map(s => s.position);
  const parking = includeParking && style !== "dune-beach" ? planWaterfrontParking(site, land[0], seed, starts) : [];
  const apron = parking.find(item => item.piece === "garage-apron");
  if (apron) parking.push(parkingFootpath(apron, promenade, survey));
  const planting = furnishWaterfront([...site, ...parking], style, seed, undefined, starts);
  const groups = [
    {id:"waterfront-shore", name:"Shore and water", pieces:land},
    {id:"waterfront-access", name:"Public waterfront access", pieces:routes},
    {id:"waterfront-slips", name:"Docks and slips", pieces:docks},
    {id:"waterfront-parking", name:"Visitor parking", pieces:parking},
    {id:"waterfront-furnishings", name:"Park planting and furnishings", pieces:planting},
  ].filter(g => g.pieces.length);
  return parseLayout({...emptyLayout(COASTAL_MAP_ID), title:waterfrontNames[style], repeat:false, ground:false,
    objects:groups.flatMap(g => g.pieces), spawns, groups:groups.map(g => ({
      id:g.id, name:g.name, kind:"district", parentId:null, objectIds:g.pieces.map(o => o.id),
    }))});
}
