import { emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { withLayoutMap, type MapDocument } from "../document/mapDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { coastalTerrain } from "./coastalTerrain.ts";
import { colliderBox, excavateRoute } from "./excavation.ts";
import { floorOverlap } from "./excavationProfile.ts";
import { guardrailRun } from "./harborPieces.ts";

import { lakeOverlook, lakeTerrain } from "./lakeOverlook.ts";
import { placePiece } from "./waterfrontCivics.ts";

export type LakeRecipe = { seed: number; relief: "hills" | "peaks"; forest: "sparse" | "dense" };
export const lakeDefault: LakeRecipe = { seed: 17, relief: "peaks", forest: "dense" };
const count = 144, enter = 77, leave = 95, datum = -6;
const tau = Math.PI * 2;
const rounded = (n: number) => Math.round(n * 1e5) / 1e5;
const point = (x: number, y: number, z: number): V3 => [rounded(x), rounded(y), rounded(z)];
const mix = (a: V3, b: V3, t: number): V3 => a.map((v,i) => v + (b[i]-v)*t) as V3;

function randomStream(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Keep road, planting and relief streams independent so changing tree
 * density leaves every wheel contact untouched. */
export function lakeAlignment(seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error("Enter a seed from 0 to 4294967295");
  const random = randomStream(seed), phase = random()*tau, bend = random()*tau;
  const centers = Array.from({ length: count }, (_, i) => {
    const a = tau*i/count;
    const r = 1 + .085*Math.sin(3*a+phase) + .044*Math.sin(5*a+bend) + .018*Math.cos(8*a+phase);
    return point(161*r*Math.cos(a), 2.6*Math.sin(2*a+phase)+1.3*Math.cos(3*a), 128*r*Math.sin(a));
  });
  return centers.map((center, i) => {
    const a = tau*i/count, prev = centers[(i+count-1)%count], next = centers[(i+1)%count];
    const dx = next[0]-prev[0], dz = next[2]-prev[2], length = Math.hypot(dx,dz);
    // Use the road normal near the shoulder and radial offsets farther out
    // to keep distant ridges from folding across the inside of a bend.
    const at = (offset: number, y: number) => {
      const near = Math.sign(offset)*Math.min(9, Math.abs(offset)), far = offset-near;
      return point(center[0] + near*dz/length + far*Math.cos(a), y,
        center[2] - near*dx/length + far*Math.sin(a));
    };
    const bank = 21 + 3*Math.sin(4*a+bend) + 2*Math.cos(7*a+phase)
      + 11*Math.pow((1+Math.cos(3*a+phase))/2, 6);
    return { center, at, a, bank, shore: at(-bank, datum), tunnel: i >= enter && i < leave };
  });
}
type Section = ReturnType<typeof lakeAlignment>[number];

/** Rasterize the shoreline into non-overlapping water runs. Extend boundary
 * cells just under the bank, including rows with multiple inlets. */
export function lakeWater(shore: V3[], prefix = "aster", title = "Lake Aster", level = datum,
    piece: "excavated-water" | "coastal-water-visual" = "coastal-water-visual") {
  const objects: LayoutObject[] = [], step = 4;
  const minZ = Math.floor(Math.min(...shore.map(p => p[2])) / step)*step;
  const maxZ = Math.max(...shore.map(p => p[2]));
  for (let z = minZ; z < maxZ; z += step) {
    const intervals: number[][] = [], crossings: number[] = [];
    shore.forEach((p,i) => {
      const q = shore[(i+1)%shore.length], lo = Math.min(p[2],q[2]), hi = Math.max(p[2],q[2]);
      if (hi < z || lo > z+step) return;
      const x = (v: number) => p[0]+(q[0]-p[0])*(v-p[2])/(q[2]-p[2]);
      if (lo === hi) intervals.push([Math.min(p[0],q[0]), Math.max(p[0],q[0])]);
      else {
        const l = x(Math.max(z,lo)), r = x(Math.min(z+step,hi));
        intervals.push([Math.min(l,r), Math.max(l,r)]);
        if (lo <= z+step/2 && hi > z+step/2) crossings.push(x(z+step/2));
      }
    });
    crossings.sort((a,b) => a-b);
    for (let i=0; i+1<crossings.length; i+=2) intervals.push([crossings[i],crossings[i+1]]);
    const runs: number[][] = [];
    for (const [l,r] of intervals.sort((a,b) => a[0]-b[0])) {
      const last = runs.at(-1);
      if (last && l-1 <= last[1]) last[1] = Math.max(last[1],r+1);
      else runs.push([l-1,r+1]);
    }
    for (const [l,r] of runs) {
      const water = colliderBox(prefix+"-water-"+objects.length, piece,
        [(l+r)/2,level-.04,z+step/2], [r-l,.04,step], "#23616b", 0, false);
      water.name = title+" · water";
      objects.push(water);
    }
  }
  coastalTerrain(objects,objects.slice());
  return objects;
}

export function paintHighway(road: LayoutObject, clearWidth=9) {
  road.color = "#424749";
  const slab = road.parts[0], tilted = !!slab.rise, width = road.size[tilted ? 2 : 0];
  const span = road.size[tilted ? 0 : 2];
  // Floors overlap across the full shoulder. Carrying that overlap into
  // the double yellow creates visible forks on every tight bend. The
  // widest center stripe needs only 0.18 m * tan(15°) at either end.
  const center = 1 - (floorOverlap((width-2)*Math.cos(Math.PI/6)) - .1) / span;
  // Paint is attached to the editable grade. Only the first part bears tires.
  for (const stripe of [-clearWidth/2+.2,-.12,.12,clearWidth/2-.2]) {
    const y = slab.size[1] + .018/road.size[1], h = .018/road.size[1];
    const ratio = Math.abs(stripe) > 1 ? 1 : center;
    road.parts.push({ ...slab, ...(slab.rise ? {rise:slab.rise*ratio} : {}), solid:false, color: Math.abs(stripe) > 1 ? "#e3e3d9" : "#e9b949",
      position: tilted ? [0,y,-stripe/width] : [stripe/width,y,0],
      size: tilted ? [ratio,h,.12/width] : [.12/width,h,ratio] });
  }
}

/** Shared grade and lane paint for both open and closed routes. Repeat the
 * first point once at the end to close a lap. */
export function landscapeRoad(path: V3[], prefix: string, name: (index:number) => string) {
  const roads: LayoutObject[] = [];
  for (let i=0; i<path.length-1; i+=24) {
    const points = path.slice(i,i+25);
    const result = excavateRoute(emptyLayout(COASTAL_MAP_ID), { points, kind:"road", width:9, height:6,
      depth:4, resolution:2, rails:false, waterfall:false });
    for (const road of result.doc.objects) {
      const n = roads.length;
      road.id = prefix+"-road-"+n;
      road.name = name(n) + " · "+(n+1);
      paintHighway(road);
      roads.push(road);
    }
  }
  return roads;
}

function tunnel(route: Section[], relief: number) {
  const lining: V3[][] = [], cover: V3[][] = [];
  for (let i=enter; i<=leave; i++) {
    const {at,center:[,y]} = route[i], t = (i-enter)/(leave-enter);
    const rise = 10 + relief * Math.sin(Math.PI*t) * (.75+.09*Math.sin(i*1.2));
    const inside = [at(-6.1,y-.22)], outside = [at(-9,y-.22)];
    for (let k=0; k<=12; k++) {
      const angle = Math.PI*k/12;
      inside.push(at(-6.1*Math.cos(angle),y+4.5+2.6*Math.sin(angle)));
      outside.push(at(-8.6*Math.cos(angle),y+6+(rise-6)*Math.sin(angle)));
    }
    inside.push(at(6.1,y-.22)); outside.push(at(9,y-.22));
    lining.push(inside.reverse()); cover.push(outside);
  }
  // The shared rain and audio queries read the existing roof pieces. Nest a
  // narrow weather barrier between the curved lining and the ridge surface.
  const roof = route.slice(enter,leave).map(({center:a},i) => {
    const b = route[enter+i+1].center, dx = b[0]-a[0], dz = b[2]-a[2];
    const span = Math.hypot(dx,dz);
    // Overlap at bends but tuck the ends behind the two portal faces.
    const before = i === 0 ? -.65 : .8, after = enter+i+1 === leave ? -.65 : .8;
    const mid = mix(a,b,.5+(after-before)/(2*span));
    mid[1] = Math.max(a[1],b[1]) + 7.3;
    const barrier = colliderBox("aster-roof-"+i, "excavated-tunnel-roof", mid,
      [10.6,.15,span+before+after], "#939490", Math.atan2(dx,dz)*180/Math.PI);
    barrier.name = "Tunnel · weather barrier";
    return barrier;
  });
  return [
    ...roof,
    terrainPatch("aster-vault", "Tunnel · vaulted lining", lining, "#939490", "tunnel-lining"),
    terrainPatch("aster-ridge", "Tunnel · ridge", cover, "#687b48", "terrain-grid", "grass"),
    ...[0,leave-enter].map((i,end) => terrainPatch("aster-portal-"+end, "Tunnel · portal "+(end+1),
      end ? [cover[i],lining[i].slice().reverse()] : [lining[i].slice().reverse(),cover[i]], "#a4a59b", "tunnel-lining")),
  ];
}

/** Produce ordinary editor objects for a new, independently saved project. */
export function lakeAster(recipe: LakeRecipe = lakeDefault): WorldLayout {
  const route = lakeAlignment(recipe.seed), high = recipe.relief === "peaks";
  const rubble = randomStream(recipe.seed ^ 0x4c16), trees = randomStream(recipe.seed ^ 0x7213);
  const phase = rubble()*tau;
  const rows = route.map(({at,a,bank,shore,center:[,y]},i) => {
    const ridge = (high ? 66 : 32) * (.63+.22*Math.cos(5*a+phase)+.13*Math.sin(11*a)+.10*rubble());
    const mouth = Math.max(0, Math.min(1,(i-enter+3)/4,(leave+3-i)/4));
    const heights = [y+.2, y+2+3*rubble(), y+5+4*rubble(), y+ridge*.49, y+ridge*.82,
      y+ridge, y+ridge*.84, y+ridge*.59, y+ridge*.34, datum-4];
    const outer = [11,16,24,33,45,59,75,92,116,145].map((d,j) =>
      at(d, heights[j] + (j<4 ? mouth*(high ? 20 : 11)*(1-j/5) : 0)));
    return [at(-bank-14,datum-14), at(-bank-5,datum-4), shore,
      at(-bank+3,datum+1.9), at(-12,y-.6), at(-9,y-.22), at(-6,y-.22),
      at(6,y-.22),at(9,y-.22), ...outer];
  });
  rows.push(rows[0]);
  const garden = lakeOverlook(route, rows);
  const terrain = lakeTerrain(rows,route,high,phase);
  const water = lakeWater(route.map(r => r.shore),"aster","Lake Aster",datum,"excavated-water");
  const roads = landscapeRoad([...route.map(r=>r.center),route[0].center], "aster",
    n => route[n].tunnel ? "Ridge tunnel" : "Lake road");
  const bore = tunnel(route, high ? 31 : 16);
  const rails: LayoutObject[] = [], planting: LayoutObject[] = [];
  route.forEach(({at,center:[,y],tunnel},i) => {
    const next = route[(i+1)%count];
    if (!tunnel) {
      const a = at(-5.55,y), b = next.at(-5.55,next.center[1]);
      rails.push(...guardrailRun("aster-rail-"+i,a[0],a[2],b[0],b[2],(a[1]+b[1])/2,b[1]-a[1]));
    }
    // Barycentric placement on actual triangles, clear of the road and bore.
    const scatter = (j: number, u: number, v: number) =>
      mix(mix(rows[i][j],rows[i+1][j],u),rows[i][j===9?11:j+1],v);
    for (let k=0; k<3; k++) {
      const column = 9 + Math.floor(trees()*7), j = column===10 ? 9 : column;
      const pos = scatter(j,trees(),trees()*.9);
      const h = 8+trees()*13, species = trees() < .58 ? "pine" : "spruce";
      const edge=rows[i][j===9?11:j+1], start=rows[i][j];
      const slope = Math.abs(edge[1]-start[1]) / Math.hypot(edge[0]-start[0],edge[2]-start[2]);
      if ((i>=28 && i<=36 && j<=13) || slope > 1.05 || (recipe.forest === "sparse" && k > 0)) continue;
      pos[1] -= .35;
      const tree = placePiece("aster-pine-"+i+"-"+k,"stage-tree-"+species+"-2",pos,i*137%360,h/24);
      tree.solid=false;
      tree.name="Ridge "+species;
      planting.push(tree);
    }
    for (const j of [2,12]) {
      if (rubble() < .32) continue;
      const p = scatter(j,rubble(),rubble()*.55), w = j===2 ? 1+rubble()*3 : 3+rubble()*7;
      if (j===12 && i>=28 && i<=36) continue;
      p[1] -= w*.31;
      const stone = colliderBox("aster-stone-"+i+"-"+j,"scenic-rock",p,[w,w*.79,w*.88],
        ["#79796d","#656961","#858578"][i%3],i*83%360,false);
      stone.name = j===2 ? "Shore rock" : "Rock outcrop";
      planting.push(stone);
    }
  });
  const groups = [
    ["circuit","Lake road",roads.concat(rails)], ["pass","Ridge tunnel",bore],
    ["terrain","Hills and water",terrain.concat(water)], ["forest","Pines and rock",planting], ["overlook","Lake Aster Overlook",garden],
  ] as const;
  const spawns = (["red","blue"] as const).map((team,i) => {
    const n = 10+i*3, a = route[n].center, b = route[n+1].center;
    return { id:"spawn-"+team+"-1",team,position:mix(a,b,.5),yaw:Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI };
  });
  return parseLayout({ ...emptyLayout(COASTAL_MAP_ID), title:"Lake Aster · "+recipe.seed, repeat:false, ground:false,
    spawns, objects:[...water,...terrain,...bore,...roads,...rails,...planting,...garden],
    groups:groups.map(([id,name,items]) => ({id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)})) });
}

export function lakeMap(layout: WorldLayout, description = "Lakeside circuit with a covered mountain pass"): MapDocument {
  return withLayoutMap({ schema_version:2, map_id:layout.map_id, sky:"foggy_day",
    coordinate_system:{units:"meters",up_axis:"y",forward_axis:"+z"}, cell:[1000,1000],
    surface:{road_y:0}, layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},
    visuals:[], roads:[], buildings:[], metadata:{name:layout.title,description} }, layout);
}
