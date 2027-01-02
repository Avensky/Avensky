import catalog from "../../../avenlab-server/src/assets/models/tricity-buildings.json" with { type: "json" };
import { BufferGeometry, Float32BufferAttribute } from "three";
import { hortonBlockPlan } from "../worldBuilder/generation/cityPlanningBlocks.ts";
import { sanDiegoDistricts } from "../worldBuilder/generation/sanDiegoDistricts.ts";
import { bayLaneProfiles } from "../worldBuilder/roads/bayLaneProfiles.ts";
import { groundAt, roadRows, type Band } from "./bayGround.ts";
import { coastalPalmSites } from "./palmPlacements.ts";
import { coastHeight } from "./regionalRelief.ts";

type Layer = { layer: number; geometry: BufferGeometry };
type Point = [number, number, number];

// Counterpart of the local inverse in regionalRelief. Use only as a district
// reference. Neither an editor coordinate nor a place name supplies pavement.
function location(lon: number, lat: number) {
  const dz = (32.716 - lat) * 110855;
  const dx = (lon + 117.163) * (93714 + .0094 * dz) - .00154 * dz;
  return { x: dx + .25, z: dz + .00154 * dx - 5e-8 * dx * dx + .25 };
}
const sizes = new Map(catalog.assets.map(asset => [asset.id, asset.size]));
const barrio = sanDiegoDistricts.find(site => site.id === "sd-barrio-logan")!;
const park = location(barrio.lon, barrio.lat);
const downtown = location(-117.1604, 32.7126);
const east = sanDiegoDistricts.find(s => s.id === "sd-east-village")!;
const village = location(east.lon, east.lat);
const plat = hortonBlockPlan();
const bridge = bayLaneProfiles.coronado;

// Objects batch by the shared 3D / road camera material number. These
// are visual shells only, with no world IDs, road faces or game authority.
export type BridgeParts = {
  compileRange?:[number,number];
  edge:(start:Point,end:Point,side:number)=>void;
  pier:(x:number,y:number,z:number,height:number,depth:number,paint:boolean)=>void;
};
export function loganScenery(x: number, z: number, sectors: readonly Layer[][], distant: boolean, relief = coastHeight, hardware?:BridgeParts): Layer[] {
  const range = distant ? 3072 : 160;
  if (!sectors.length || x < -1100 - range || x > 3200 + range || z < -300 - range || z > 3400 + range) return [];
  const rows = roadRows(sectors, true);
  if (!rows.size) return [];
  const earth = sectors.flat().filter(s => s.layer === 1).map(s => s.geometry);
  const height = (cx: number, cz: number) => Math.abs(cx-x) < 400 && Math.abs(cz-z) < 400
    ? groundAt(earth, cx, cz, relief) : relief(cx, cz);
  const batches = new Map<number, number[]>();
  function quad(layer: number, a: Point, b: Point, c: Point, d: Point) {
    let out = batches.get(layer);
    if (!out) { out = []; batches.set(layer, out); }
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  function box(layer: number, cx: number, y: number, cz: number, w: number, h: number, d: number) {
    const l = cx - w/2, r = cx + w/2, n = cz - d/2, s = cz + d/2, t = y + h;
    quad(layer, [l,t,n],[l,t,s],[r,t,s],[r,t,n]);
    quad(layer, [l,y,s],[l,y,n],[r,y,n],[r,y,s]);
    quad(layer, [l,y,s],[r,y,s],[r,t,s],[l,t,s]);
    quad(layer, [r,y,n],[l,y,n],[l,t,n],[r,t,n]);
    quad(layer, [l,y,n],[l,y,s],[l,t,s],[l,t,n]);
    quad(layer, [r,y,s],[r,y,n],[r,t,n],[r,t,s]);
  }
  function clear(cx: number, cz: number, w: number, d: number, below = Infinity) {
    for (let r = Math.floor(cx - w/2 - 3); r <= cx + w/2 + 3; r++) {
      for (const b of rows.get(r) ?? []) {
        if (Math.min(b.left, b.right) < below && b.hi >= cz - d/2 - 3 && b.lo <= cz + d/2 + 3) return false;
      }
    }
    return true;
  }

  // Cross-section of the reviewed parapet (fit-coronado-crossing.mjs,
  // 9559a36d): 1.04 m high, .18 m wide, skirt .35 m below the deck.
  // Follow adjacent measured edges only. Reject tapers, tails, low streets
  // and surface conflicts. Never interpolate a missing strip or a connection.
  const mid = (a: Band) => (a.lo + a.hi) / 2;
  for (const [r, bands] of rows) {
    if(hardware?.compileRange && (r<hardware.compileRange[0] || r>=hardware.compileRange[1]))continue;
    if (r < -1050 || r > 2700 || Math.abs(x - r) > range) continue;
    for (const a of bands) {
      const u = mid(a), y = Math.min(a.left, a.right);
      if (u < 1500 || u > 3360 || Math.abs(u - z) > range || a.overlap || y < 5) continue;
      const ground = coastHeight(r, u);
      const atPark = Math.hypot(r - park.x, u - park.z) < 520;
      if (y - ground < 5 || (ground >= 0 && !atPark)) continue;
      const b = rows.get(r + 1)?.find(next => !next.overlap && Math.abs(next.lo - a.lo) < 2.5 &&
        Math.abs(next.hi - a.hi) < 2.5 && Math.abs(next.left - a.left) < .45 && Math.abs(next.right - a.right) < .45);
      if (!b || Math.abs(b.hi - b.lo - (a.hi - a.lo)) > .3) continue;
      const factor = Math.hypot(1, mid(b) - u);
      const width = (a.hi - a.lo) / factor;
      if (width < 5 || width > bridge.width + 5 || (ground < 0 && width < bridge.width - .5)) continue;
      const conflict = (span: Band, line: Band[]) => line.some(other => other !== span &&
        other.hi > span.lo - .5 && other.lo < span.hi + .5 &&
        Math.min(span.left,span.right) - Math.max(other.left,other.right) < 6.6 &&
        Math.min(other.left,other.right) - Math.max(span.left,span.right) < 4.8);
      if (conflict(a, bands) || conflict(b, rows.get(r+1)!)) continue;
      for (const side of [-1, 1]) {
        const edge = side < 0 ? a.lo : a.hi, next = side < 0 ? b.lo : b.hi;
        const h = side < 0 ? a.left : a.right, k = side < 0 ? b.left : b.right;
        const inset = side * factor * Math.min(.18, bridge.curbMargin);
        const face = (layer: number, start: number, end: number, i: number, j: number) => {
          const left: Point = [r,h+start,edge-i], right: Point = [r+1,k+start,next-i];
          const top: Point = [r,h+end,edge-j], far: Point = [r+1,k+end,next-j];
          if (side > 0) quad(layer, left, right, far, top);
          else quad(layer, right, left, top, far);
        };
        face(14, -1.8, -.35, 0, 0);
        if(hardware) {
          hardware.edge([r,h,edge],[r+1,k,next],side);
          continue;
        }
        face(8, -.35, 1.04, 0, 0);
        face(17, 1.04, 1.04, 0, inset);
        face(7, 1.04, 0, inset, inset);
      }
      quad(8, [r,a.left-1.8,a.lo], [r+1,b.left-1.8,b.lo], [r+1,b.right-1.8,b.hi], [r,a.right-1.8,a.hi]);
      // Reuse the 2.8 m bay-pier shaft from regionalExpansion. Suppress
      // supports through a lower road and leave the high channel open.
      if (r % (atPark ? 36 : 72) || y > 52 || !clear(r, u, 3, 3, y - 2)) continue;
      const base = ground < 0 ? -5 : height(r, u) - 2;
      if (base > y - 6) continue;
      if(hardware) {
        hardware.pier(r,base,u,y-base-.9,Math.min(10,width-1),atPark && ground>0);
        continue;
      }
      box(8, r, base, u, 2.8, y - base - .9, 2.8);
      box(7, r, y - 1.8, u, 3.2, 1.4, Math.min(10, width - 1));
      if (atPark && ground > 0) {
        for (const [i, color] of [14,16,11,17,9,16].entries()) {
          box(color, r, base + 2 + i * .56, u, 2.86, .55, 2.86);
        }
      }
    }
  }

  if(hardware?.compileRange)return [];
  // Fit shells to dry terrain only. Do not project the profile onto a
  // sloped turnout or use an elevated road as a building foundation.
  const occupied: {x: number; z: number; w: number; d: number}[] = [];
  function lot(cx: number, cz: number, w: number, d: number) {
    if (Math.abs(cx-x) > range || Math.abs(cz-z) > range ||
        (Math.abs(cx-2980) < 32 + w/2 && Math.abs(cz-1615) < 34 + d/2) ||
        occupied.some(p => Math.abs(p.x-cx) < (p.w+w)/2 && Math.abs(p.z-cz) < (p.d+d)/2) ||
        !clear(cx, cz, w, d)) return;
    let high = height(cx, cz), low = high;
    for (const i of [-.5, .5]) for (const j of [-.5, .5]) {
      const h = height(cx+w*i, cz+d*j);
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
    if (!Number.isFinite(low+high) || low <= 0 || high - low > 4.8) return;
    occupied.push({ x: cx, z: cz, w, d });
    return high;
  }
  function building(id: string, cx: number, cz: number, layer: number, scale = 1, rotate = false) {
    const size = sizes.get("tricities-" + id);
    if (!size) return;
    const w = size[rotate ? 2 : 0] * scale, d = size[rotate ? 0 : 2] * scale, h = size[1] * scale;
    const y = lot(cx, cz, w + .6, d + .6);
    if (y == null) return;
    const near = Math.hypot(cx - x, cz - z) < 420;
    box(8, cx, y - 5, cz, w, 5.35, d);
    box(layer, cx, y + .35, cz, w, h - .55, d);
    box(h > 17 ? 17 : 11, cx, y + h - .2, cz, w + .5, .4, d + .5);
    if (h > 14) box(8, cx + w*.14, y+h+.2, cz, w*.39, 1.9, d*.43);
    // A shallow window belt on each floor up close, one band in the distance.
    for (let dy = h - 2.8; dy > 1; dy -= near ? 3.5 : h) {
      box(layer === 9 ? 15 : 9, cx, y+dy, cz, w + .1, 1.32, d + .1);
    }
    if (near) {
      box(10, cx, y + .3, cz, w*.28, 2.85, d+.16);
      box(15, cx, y + .3, cz, w*.19, 2.44, d+.2);
      box(16, cx, y + 3.15, cz, w*.32, .23, d+.5);
    }
  }
  const palms=coastalPalmSites();
  function palm(cx: number, cz: number, h: number) {
    if (Math.hypot(cx-x, cz-z) > 640) return;
    if (lot(cx,cz,4.6,4.6)==null) return;
    // Ground the roots at the center of the reserved lot on sloped land.
    palms.plant(cx,height(cx,cz),cz,h+.73,2.3);
  }
  // binationalDistricts' paired Horton lots in the uncompressed frame.
  // Retain the catalog shell dimensions and the original shop selection.
  const shops = ["shop-03b-3x2-level-1","cafe","arcade","tower","bookstore","corneroffice","retailtower","comedy"];
  for (let i = 0; i < plat.parcels.length; i += 2) {
    const a = plat.parcels[i], b = plat.parcels[i+1];
    const id = shops[(i/2*3 + Math.floor(i/12)) % shops.length], size = sizes.get("tricities-" + id);
    if (size) building(id, downtown.x + a.x, downtown.z + (a.z+b.z)/2, [9,10,7][(i/2)%3],
      Math.min(1,(2*a.depth-1.3)/size[0],(a.width-1.5)/size[2]), true);
  }
  // The former central-san-diego.mjs skyline terrace, relative to its
  // own district reference instead of the 1:8 world coordinates.
  building("retailtower", village.x+53, village.z-50, 10, 1.07);
  building("tower", village.x+81, village.z-53, 9, 1.13);
  building("office", village.x+104, village.z-48, 7, .84);
  building("tower", village.x+107, village.z+11, 8, 1.13, true);
  building("corneroffice", village.x+133, village.z+14, 10, .76);
  building("arcade", village.x+135, village.z+91, 11, .88);
  building("bookstore", village.x+135, village.z+116, 10);

  // Local offsets from scripts/barrio-logan.mjs and central-san-diego.mjs
  // (8936913b). Rebase the court one 72 m lot west of the family driveway,
  // on the existing street datum. Keep the bay and street departure clear.
  const homeX = 2980 - 72, streetZ = 1644;
  const cottages = ["ridge-bungalow","ridge-courtyard-house","ridge-duplex","ridge-bungalow"];
  for (const [i, u] of [-9.35,11.2,27.8,44].entries()) {
    building(cottages[i], homeX+u, streetZ+17, [10,9,12,11][i]);
    building(cottages[i], homeX-6+i*18, streetZ-76, [11,10,9,7][i]);
  }
  building("suburbs-park-apartments", homeX-4.6, streetZ+47.9, 10);
  building("suburbs-elm-apartments", homeX+44, streetZ+47.8, 11);
  for (const [i,id] of ["suburbs-maple-house","suburbs-juniper-house","suburbs-willow-court","suburbs-linden-house"].entries())
    building(id, homeX-6+i*18, streetZ-27, [10,11,7,9][i]);
  for (const [i,[u,v]] of [[-14,26],[53.8,23],[8.4,50.8],[31.6,49.2],[20,41.1],[20,48],[-10,-13],[10,-13],[33,-13],[55,-13]].entries())
    palm(homeX+u, streetZ+v, 8+i%3);

  // Chicano Park reference at Logan Avenue. Keep planting and original
  // geometric color panels clear of the actual road and the space beneath
  // stacked approaches. No reproduced mural artwork or added paths.
  for (const [i,offset] of [-55,-36,-20,20,36,55].entries()) {
    palm(park.x+offset, park.z-36, 8+i%3);
    palm(park.x-offset, park.z+36, 9+i%2);
    const cx = park.x+offset, cz = park.z + (i%2 ? 17 : -17);
    const y = lot(cx, cz, 5, 2);
    if (y == null) continue;
    box(7,cx,y-2,cz,5,5,.65);
    for (const [j,color] of [14,11,16,10,9].entries()) {
      box(color,cx+j-2,y+.25,cz,.98,2.6,.71);
      box(17,cx+j-2,y+.4+Math.abs(j-2)*.62,cz,.98,.48,.74);
    }
  }
  return palms.bind([...batches].map(([layer, positions]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return { layer, geometry };
  }));
}
