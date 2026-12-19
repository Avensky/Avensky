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
  ["sd-summit", "bluff"], ["sd-torrey", "bluff"], ["sd-torrey-scenic", "bluff"], ["sd-foothills", "bluff"],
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

export const plantingTileSize = 24;
export type Shrub = "chamise" | "laurel-sumac";
export type ShrubPlant = Omit<Planting, "species" | "road"> & { species: Shrub };

type Mask = { item:LayoutObject; x: number; z: number; halfX: number; halfZ: number; c: number; s: number; water?: number };
const cell = (n: number) => Math.floor(n / 20);
export function plantingGround(objects: LayoutObject[], regional = false) {
  const cells = new Map<string, Mask[]>();
  // Width varies at turning bulbs and splitter islands. Use the actual pavement
  // triangles so soil between the mouths and inside a ring can still grow.
  const hardGround = objects.filter(o=>(regional && o.terrain?.surface==="firm") || o.terrain?.trail || o.terrain?.traffic ||
    (o.terrain?.surface==="firm" && (o.name==="Raised splitter island" || o.name==="Roundabout island curb")));
  const paving = landSurvey(hardGround);
  const surface = landSurvey(objects);
  const roadMargins = new Map<string, Mask[]>();
  const islands = objects.filter(o=>o.terrain?.surface==="grass" && o.name==="Roundabout planted island");
  for (const item of objects) {
    const wet = isWaterRegion(item);
    if ((item.terrain && !/-path(?:-|$)/.test(item.id)) || !(item.solid || item.piece==="plant-hedge-row" || wet || item.model || item.vehicle || /pier|pontoon|gangway|harbor-(table|chair|news|lamp)/.test(item.piece))) continue;
    const tree = item.id.startsWith("scene-sd-tree-") || item.piece==="coastal-feather-palm";
    const deck = item.piece === "excavated-road" && item.parts[0] ? partTransform(item, item.parts[0]) : null;
    const [x,,z] = deck?.position ?? item.position, [w,,d] = deck?.size ?? item.size;
    const angle = item.yaw * Math.PI / 180;
    // Keep full solid road panels, including their fitted miters. The trunk
    // occupies soil while the high canopy can shade a shorter planting.
    const halfX = tree ? .55 : w/2, halfZ = tree ? .55 : d/2;
    const c = Math.cos(angle), s = Math.sin(angle);
    const mask = {item,x,z,halfX,halfZ,c,s,water: wet ? item.position[1] + item.size[1] : undefined};
    const add = (index: Map<string, Mask[]>, apron: number) => {
      const rx = Math.abs(c)*halfX + Math.abs(s)*halfZ + apron, rz = Math.abs(s)*halfX + Math.abs(c)*halfZ + apron;
      for (let i=cell(x-rx); i<=cell(x+rx); i++) for (let j=cell(z-rz); j<=cell(z+rz); j++) {
        const key=i+","+j, bucket=index.get(key);
        if (bucket) bucket.push(mask); else index.set(key,[mask]);
      }
    };
    add(cells, 3);
    if (deck && /^sd-(?:valley|torrey|coast-link|inland|foothills|summit|strand|harbor|mission)(?:-.*)?-road-/.test(item.id)) add(roadMargins, 29);
  }
  const blocked = (x: number, y: number, z: number, radius: number, bed?: LayoutObject) =>
    (cells.get(cell(x)+","+cell(z)) ?? []).some(mask => {
      // Raised planters carry their own soil above the arterial deck.
      if (bed && (mask.item===bed || /^sd-valley-parkway-road-/.test(mask.item.id))) return false;
      if (mask.water !== undefined && y > mask.water + .28) return false;
      const dx=x-mask.x, dz=z-mask.z;
      return Math.abs(mask.c*dx-mask.s*dz) < mask.halfX + radius + .35 &&
        Math.abs(mask.s*dx+mask.c*dz) < mask.halfZ + radius + .35;
    }) || (hardGround.length > 0 && paving.footprint(x,z,2*radius,2*radius,0) !== undefined);
  // The uploaded classification marks urban blocks and their planted strips alike as built up.
  // Only dress an urban cell when it adjoins an actual saved arterial, ramp, or coastal road.
  const atRoadMargin = (x: number, z: number) => (roadMargins.get(cell(x)+","+cell(z)) ?? []).some(mask=>{
    const dx=x-mask.x, dz=z-mask.z;
    return Math.hypot(Math.max(0,Math.abs(mask.c*dx-mask.s*dz)-mask.halfX),
      Math.max(0,Math.abs(mask.s*dx+mask.c*dz)-mask.halfZ)) < 27;
  });
  return { surface, blocked, atRoadMargin, islands };
}

/** Sprout groups in the outer verge of the saved road, following its grading and
 * orientation even after an edit. Only dry, open soil can own a root. */
export function coastalPlanting(objects: LayoutObject[], ground = plantingGround(objects)) {
  const plantings: Planting[] = [];
  const roots = new Map<string, {x:number; z:number; radius:number}[]>();
  const {surface:sample, blocked} = ground;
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
        const count=habitat === "garden" ? 9 : 11;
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
  // Circle the landscaped island with low planting inside the inscribed disk.
  // Driver sightlines across the entries stay open. The soil geometry, including
  // its elevation, follows the saved piece when an editor moves or scales it.
  const circle: Planting[]=[];
  for (const island of ground.islands) {
    const [cx,,cz]=island.position;
    const radius=Math.min(island.size[0],island.size[2])*.5;
    const palette:CoastalPlant[]=["sage","buckwheat","poppy","rush"];
    for (let i=0;i<24;i++) {
      const a=i*2.399963, r=.82*radius*Math.sqrt((i+.5)/24);
      const x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r;
      const species=palette[i%palette.length],size=.65+(i%4)*.08, y=sample(x,z);
      if (y!==undefined && !blocked(x,y,z,plantingRadius(species,size)))
        circle.push({x,y,z,species,size,yaw:a,road:island.id.replace(/-island$/, "")});
    }
  }
  for (const bed of objects) {
    if (bed.piece!=="parkway-planting-bed") continue;
    const [cx,base,cz]=bed.position, [width,height,length]=bed.size;
    const angle=bed.yaw*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
    const random=sampler(bed.id), palette: CoastalPlant[]=["agave","sage","buckwheat","poppy","rush"];
    // Low groundcover drifts follow each individual raised median or side bed.
    // Hold back from each nose at a crosswalk, and leave space around palm roots.
    for (let along=-length/2+1.6; along<length/2-1.6; along+=.95+random()*.45) {
      const species=palette[Math.floor(random()*palette.length)];
      const size=.62+random()*.28, radius=plantingRadius(species,size);
      const span=width/2-.23-radius;
      if(span<0)continue;
      const across=(random()*2-1)*span, x=cx+c*across+s*along,z=cz-s*across+c*along;
      const y=base+height+.018;
      if (!blocked(x,y,z,radius,bed))
        circle.push({species,x,y,z,size,yaw:random()*Math.PI*2,road:bed.id});
    }
  }
  // Thin all corridors proportionally so a long inland route never consumes the shoreline budget.
  if (circle.length>=5200) return Array.from({length:5200}, (_,i)=>circle[Math.floor(i*circle.length/5200)]);
  const remaining=5200-circle.length;
  const kept=plantings.length<=remaining ? plantings :
    Array.from({length:remaining}, (_,i)=>plantings[Math.floor(i*plantings.length/remaining)]);
  return kept.concat(circle);
}
