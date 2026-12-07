import type { LayoutObject } from "../document/layoutDocument.ts";
import { partTransform } from "../document/layoutDocument.ts";
import { excavationRun } from "./excavationProfile.ts";
import { landSurvey } from "./landSurvey.ts";
import { waterAt } from "./miniSanDiegoGeo.ts";
import { isWaterRegion } from "./waterRegions.ts";

export type CoastalPlant = "agave" | "sage" | "buckwheat" | "poppy" | "rush";
type Habitat = "bluff" | "shore" | "garden";
export type Planting = { species: CoastalPlant; x: number; y: number; z: number; size: number; yaw: number; road: string };
const palettes: Record<Habitat, CoastalPlant[]> = {
  bluff: ["sage", "buckwheat", "poppy", "sage", "agave", "rush"],
  shore: ["rush", "sage", "poppy", "buckwheat", "agave", "sage", "rush", "poppy"],
  garden: ["agave", "sage", "poppy", "buckwheat", "agave"],
};
const habitats = new Map<string, Habitat>([
  ["sd-summit", "bluff"], ["sd-torrey", "bluff"], ["sd-foothills", "bluff"],
  ["sd-strand", "shore"], ["sd-harbor", "shore"], ["sd-mission", "shore"],
  ["sd-island", "garden"], ["sd-city-embarcadero", "garden"], ["sd-city-market", "garden"],
  ["sd-city-broadway", "garden"], ["sd-city-park", "garden"],
]);
const stature: Record<CoastalPlant,number> = {agave:1.42, sage:1.67, buckwheat:1.54, poppy:1.22, rush:1.08};
const widths: Record<CoastalPlant, number> = { agave: .68, sage: .56, buckwheat: .53, poppy: .32, rush: .42 };
export const plantingRadius = (species: CoastalPlant, size: number) => size * widths[species];

function sampler(key: string) {
  let state = 17;
  for (const char of key) state = Math.imul(state, 31) + char.charCodeAt(0);
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

type Mask = { x: number; z: number; halfX: number; halfZ: number; c: number; s: number; water?: number };
const cell = (n: number) => Math.floor(n / 20);
function plantingMasks(objects: LayoutObject[]) {
  const cells = new Map<string, Mask[]>();
  for (const item of objects) {
    const wet = isWaterRegion(item);
    if ((item.terrain && !/-path(?:-|$)/.test(item.id)) || !(item.solid || wet || item.model || item.vehicle || /pier|pontoon|gangway|harbor-(table|chair|news|lamp)/.test(item.piece))) continue;
    const tree = item.id.startsWith("scene-sd-tree-");
    const deck = item.piece === "excavated-road" && item.parts[0] ? partTransform(item, item.parts[0]) : null;
    const [x,,z] = deck?.position ?? item.position, [w,,d] = deck?.size ?? item.size;
    const angle = item.yaw * Math.PI / 180;
    // Keep full solid road panels, including their fitted miters. The trunk
    // occupies soil while the high canopy can shade a shorter planting.
    const halfX = tree ? .55 : w/2, halfZ = tree ? .55 : d/2;
    const c = Math.cos(angle), s = Math.sin(angle);
    const mask = {x,z,halfX,halfZ,c,s,water: wet ? item.position[1] + item.size[1] : undefined};
    const rx = Math.abs(c)*halfX + Math.abs(s)*halfZ + 2, rz = Math.abs(s)*halfX + Math.abs(c)*halfZ + 2;
    for (let i=cell(x-rx); i<=cell(x+rx); i++) for (let j=cell(z-rz); j<=cell(z+rz); j++) {
      const key=i+","+j, bucket=cells.get(key);
      if (bucket) bucket.push(mask); else cells.set(key,[mask]);
    }
  }
  return (x: number, y: number, z: number, radius: number) =>
    (cells.get(cell(x)+","+cell(z)) ?? []).some(mask => {
      if (mask.water !== undefined && y > mask.water + .28) return false;
      const dx=x-mask.x, dz=z-mask.z;
      return Math.abs(mask.c*dx-mask.s*dz) < mask.halfX + radius + .35 &&
        Math.abs(mask.s*dx+mask.c*dz) < mask.halfZ + radius + .35;
    });
}

/** Sprout groups in the outer verge of the saved road, following its grading and
 * orientation even after an edit. Only dry, open soil can own a root. */
export function coastalPlanting(objects: LayoutObject[]) {
  const plantings: Planting[] = [];
  const roots = new Map<string, {x:number; z:number; radius:number}[]>();
  const sample = landSurvey(objects), blocked = plantingMasks(objects);
  for (const item of objects) {
    if (item.piece !== "excavated-road") continue;
    const road = item.id.split("-road-")[0], habitat = habitats.get(road);
    if (!habitat) continue;
    const run = excavationRun(item);
    if (!run) continue;
    const [ax,,az]=run.a, [bx,,bz]=run.b, length=Math.hypot(bx-ax,bz-az);
    const dx=(bx-ax)/length, dz=(bz-az)/length;
    const palette=palettes[habitat], width=item.size[item.parts[0].rise ? 2 : 0];
    // Spacious gaps between drifts keep bends and views across the water open.
    const pockets = Math.min(3, Math.max(1, Math.round(length / 17)));
    // A second broken row dresses wider sand and sage banks. Downtown frontages
    // keep a single row so their walks and storefronts remain open.
    const rows=habitat==="garden" ? 1 : 2;
    for (let row=0; row<rows; row++) {
      const random=sampler(row ? item.id+"-bank" : item.id);
      for (let i=0; i<pockets; i++) for (const side of [-1,1]) {
        if (row && random()>.49) continue;
        const t=(i+.23+random()*.54)/pockets;
        const offset=width/2 + (habitat === "garden" ? 3.2 : 1.5) + random()*3 + (row ? 4.9+random()*4.2 : 0);
        const cx=ax+dx*length*t+dz*side*offset, cz=az+dz*length*t-dx*side*offset;
        const leading=palette[Math.floor(random()*palette.length)];
        const mixed=palette[Math.floor(random()*palette.length)];
        const count=habitat === "garden" ? 7 : 11;
        for (let n=0; n<count; n++) {
          const along=(random()-.5)*Math.min(11,length*.85), across=(random()-.5)*(habitat === "garden" ? 2.4 : 4.2);
          const x=cx+dx*along+dz*across, z=cz+dz*along-dx*across;
          const species=n%3===1 ? mixed : leading;
          const size=(.76+random()*.70)*stature[species]*(habitat==="garden" ? .78 : 1), yaw=random()*2*Math.PI;
          const r=plantingRadius(species,size), y=sample(x,z);
          if (y===undefined || waterAt(x,z) || blocked(x,y,z,r)) continue;
          // Keep big rosettes out of vertical cuts and away from the lip of a bank.
          const north=sample(x,z+r*.7), south=sample(x,z-r*.7), east=sample(x+r*.7,z), west=sample(x-r*.7,z);
          if ([north,south,east,west].some(h => h === undefined || Math.abs(h-y) > r*.50)) continue;
          // Neighbouring twigs can intermingle, but individual crowns keep a distinct centre.
          const col=Math.floor(x/2), row=Math.floor(z/2);
          let crowded=false;
          for (let ix=col-1; ix<=col+1 && !crowded; ix++) for (let iz=row-1; iz<=row+1; iz++)
            if (roots.get(ix+","+iz)?.some(p=>Math.hypot(x-p.x,z-p.z)<.49*(r+p.radius))) crowded=true;
          if (crowded) continue;
          const key=col+","+row, bucket=roots.get(key) ?? [];
          bucket.push({x,z,radius:r});
          roots.set(key,bucket);
          plantings.push({species,x,y,z,size,yaw,road});
        }
      }
    }
  }
  // Thin all corridors proportionally so a long inland route never consumes the shoreline budget.
  if (plantings.length <= 5200) return plantings;
  return Array.from({length:5200}, (_,i) => plantings[Math.floor(i*plantings.length/5200)]);
}
