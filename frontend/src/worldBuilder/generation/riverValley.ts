import { emptyLayout, parseLayout, partTransform, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { validateValley, valleyDefault, type ValleyRecipe, type ValleyPoint } from "../document/valleyProfile.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { colliderBox, validateRoute } from "./excavation.ts";
import { waterSurfaceAt } from "./waterRegions.ts";
import { guardrailRun } from "./harborPieces.ts";
import { lakeMap, lakeWater, landscapeRoad } from "./lakeAster.ts";

const steps = 12, sectorLength = 60;
const smooth = (t:number) => {
  const u = Math.max(0,Math.min(1,t));
  return u*u*(3-2*u);
};
const round = (n:number) => Math.round(n*100000)/100000;
const point = (x:number,y:number,z:number): V3 => [round(x),round(y),round(z)];
const shoreline = (z:number,sign:number) => .42*Math.sin(z*.12+sign*1.7)+.23*Math.sin(z*.047-sign);

/** Monotone Hermite tangents prevent a narrow bank or low saddle from
 * overshooting the two handles. Each span depends on at most four handles. */
function sample(points: ValleyPoint[], i:number, t:number, key:Exclude<keyof ValleyPoint,"pinned">) {
  const at = (j:number) => points[Math.max(0,Math.min(j,points.length-1))][key];
  const tangent = (j:number) => {
    const l = at(j)-at(j-1), r = at(j+1)-at(j);
    return l*r<=0 ? 0 : 2*l*r/(l+r);
  };
  return at(i) + (at(i+1)-at(i))*smooth(t) +
    t*(1-t)*((1-t)*tangent(i)-t*tangent(i+1));
}

export function valleyAlignment(recipe:ValleyRecipe) {
  validateValley(recipe);
  const {points,crossing} = recipe;
  return Array.from({length:8*steps+1},(_,n) => {
    const i = Math.min(7,Math.floor(n/steps)), t = n/steps-i;
    const x = sample(points,i,t,"offset"), z = (n/steps-4)*sectorLength;
    const half = sample(points,i,t,"width")/2, bank = sample(points,i,t,"bank");
    const peak = sample(points,i,t,"peak");
    const distance = crossing ? z-(crossing-4)*sectorLength : -200;
    const side = 2*smooth((distance+85)/170)-1;
    const lift = 5.6*smooth((120-Math.abs(distance))/80);
    const road = point(x+side*(half+bank+15),3.5+lift,z);
    return {x,z,half,bank,peak,road,raised:lift>0, bridge:Math.abs(distance)<=60,
      left:point(x-half-(recipe.scenery ? shoreline(z,-1) : 0),0,z),
      right:point(x+half+(recipe.scenery ? shoreline(z,1) : 0),0,z)};
  });
}
type Row = ReturnType<typeof valleyAlignment>[number];

export function valleyStats(rows: Row[]) {
  let length = 0, grade = 0, crossing = 0;
  for (let i=1;i<rows.length;i++) {
    const a = rows[i-1].road, b = rows[i].road;
    const run = Math.hypot(b[0]-a[0],b[2]-a[2]);
    const span = Math.hypot(run,b[1]-a[1]);
    length += span;
    if (rows[i].bridge && rows[i-1].bridge) crossing += span;
    grade = Math.max(grade,Math.abs(b[1]-a[1])/run);
  }
  return { length:Math.round(length), crossing:Math.round(crossing), grade };
}

function section({x,z,half,bank,peak}:Row, scenery:boolean) {
  const side = (sign:number) => {
    const land = (d:number,y:number) => point(x+sign*(half+d),y,z);
    const crown = peak*(.86+.11*Math.sin(z/16+sign)+.07*Math.cos(z/6+sign*3));
    const shore = shoreline(z,sign);
    const shallows = scenery ? [land(-4+shore,-5),land(-2.1+shore,-1.35),land(shore,0),
      land(bank*.30+shore*.4,.48+.18*Math.sin(z*.081+sign)),
      land(bank*.62,1.48+.28*Math.sin(z*.057-sign)),land(bank,3.22)] :
      [land(-4,-5),land(0,0),land(bank*.38,1.7),land(bank,3.22)];
    return [...shallows,
      land(bank+10,3.22),land(bank+25,3.22),land(bank+33,3.22),
      land(bank+43,5+1.4*Math.sin(z/19+sign)), land(bank+54,crown*.38+5),
      land(bank+68,crown*.76+5),land(bank+82,crown+5),
      land(bank+97,crown*.72+3),land(bank+116,crown*.37),land(bank+142,-4)];
  };
  return [...side(-1).reverse(),point(x,-6,z),...side(1)];
}

function railsAndPiers(rows: Row[]) {
  const rails: LayoutObject[] = [];
  const offset = (i:number,d:number) => {
    const [x,y,z] = rows[i].road;
    const a = rows[Math.max(0,i-1)].road,b = rows[Math.min(i+1,rows.length-1)].road;
    const angle = Math.atan2(b[0]-a[0],b[2]-a[2]);
    return point(x+d*Math.cos(angle),y,z-d*Math.sin(angle));
  };
  for (let i=0;i<rows.length-1;i++) {
    const row = rows[i];
    for (const sign of [-1,1]) {
      const a = offset(i,sign*5.52), b = offset(i+1,sign*5.52);
      rails.push(...guardrailRun("vale-rail-"+i+"-"+sign,a[0],a[2],b[0],b[2],
        (a[1]+b[1])/2,b[1]-a[1]));
    }
    // Short piers under the approaches only. Keep the channel free of columns.
    if (row.raised && !row.bridge && i%4===0) {
      const [x,y,z] = row.road;
      const pier = colliderBox("vale-pier-"+i,"bridge-pier",[x,1,z],[2.8,y-1.4,2.8],"#77786d");
      pier.name = "Bridge pier";
      rails.push(pier);
    }
  }
  return rails;
}

function planting(grid:V3[][]) {
  const result:LayoutObject[] = [];
  for (let i=0;i<grid.length-1;i++) for (const sign of [-1,1]) {
    // Stable, independent samples keep distant trees still as bends change.
    let state = Math.imul(i*2+(sign>0 ? 1:0)+7,0x9e3779b1);
    const random = () => {
      state = (Math.imul(state,1664525)+1013904223) >>> 0;
      return state/4294967296;
    };
    const density = Math.sin(i*.33+sign*2)+Math.sin(i*.16-sign);
    const count = density>.45 ? 3 : density>-.65 ? 2 : 1;
    for (let k=0;k<count;k++) {
      const rock = random()<.24;
      const edge = 3+Math.floor(random()*4);
      const j = sign<0 ? edge : grid[i].length-2-edge;
      const h = rock ? 2+random()*4 : 7+random()*10;
      const w = rock ? h*1.3 : h*.34;
      // Interpolate on the same triangle as the terrain collider.
      const a = grid[i][j], b = grid[i+1][j], c = grid[i][j+1];
      const t = random(), u = random()*(1-t);
      const p = a.map((v,axis) => v+(b[axis]-v)*t+(c[axis]-v)*u) as V3;
      p[1] -= rock ? h*.34 : .38;
      const prop = colliderBox("vale-prop-"+i+"-"+sign+"-"+k, rock ? "scenic-rock" : "scenic-pine",
        p,[w,h,w],rock ? "#777874" : random()<.5 ? "#315d30" : "#416b38",i*137%360,false);
      prop.name = rock ? "River outcrop" : "Valley pine";
      result.push(prop);
    }
  }
  return result;
}

/** Sparse clusters on the actual bank triangles, well inside the road shelf.
 * Independent stations keep unrelated trees and rocks still during an edit. */
function bankPlanting(grid:V3[][], roads:LayoutObject[]) {
  const result:LayoutObject[] = [];
  const decks=roads.map(road=>{
    const part=road.parts[0], transform=partTransform(road,part);
    return {...transform,sin:Math.sin(transform.yaw),cos:Math.cos(transform.yaw),
      grade:(part.rise ?? 0)*road.size[1]/transform.size[0]};
  });
  for (let i=0;i<grid.length-1;i++) for (const sign of [-1,1]) {
    let state = Math.imul(i*2+(sign>0 ? 1:0)+313,0x9e3779b1);
    const random = () => {
      state = (Math.imul(state,1664525)+1013904223) >>> 0;
      return state/4294967296;
    };
    for (const rock of [true,false]) {
      if (i % (rock ? 3:4) || random() < (rock ? .12:.28)) continue;
      const j = rock ? (sign<0 ? 12:19) : (sign<0 ? 11:20);
      const a=grid[i][j], b=grid[i+1][j], c=grid[i][j+1];
      const t=random(), u=random()*(1-t);
      const p=a.map((v,k)=>v+(b[k]-v)*t+(c[k]-v)*u) as V3;
      const h=rock ? .8+random()*1.5 : 5+random()*4;
      const w=rock ? h*(1.2+random()*.5) : h*.58;
      p[1]-=rock ? h*.28:.2;
      // An approach can pass above this bank. Leave room for the full crown
      // and wind motion under its real graded slab, not just the tree trunk.
      if (!rock && decks.some(deck=>{
        const dx=p[0]-deck.position[0],dz=p[2]-deck.position[2],radius=w*.6;
        const x=dx*deck.cos-dz*deck.sin,z=dx*deck.sin+dz*deck.cos;
        if (Math.abs(x)>deck.size[0]/2+radius || Math.abs(z)>deck.size[2]/2+radius) return false;
        const low=deck.position[1]-deck.size[1]/2+deck.grade*x-Math.abs(deck.grade)*radius;
        const high=deck.position[1]+deck.size[1]/2+deck.grade*x+Math.abs(deck.grade)*radius;
        return p[1]+h+.45>=low && p[1]<=high;
      })) continue;
      const prop=colliderBox("vale-bank-"+(rock ? "rock":"tree")+"-"+i+"-"+sign,
        rock ? "scenic-rock":"street-tree",p,[w,h,w],
        rock ? (random()<.5 ? "#7d8078":"#686f68") : (random()<.5 ? "#4c7138":"#577b41"),random()*360,false);
      prop.name=rock ? "Shoreline boulder":"Riverbank tree";
      result.push(prop);
    }
  }
  return result;
}

export function riverValley(recipe: ValleyRecipe = valleyDefault): WorldLayout {
  const rows = valleyAlignment(recipe), grid = rows.map(row=>section(row,recipe.scenery===2));
  if (valleyStats(rows).grade>.12) throw Error("Reduce the slope to 12% or less.");
  const land = Array.from({length:8},(_,i) => terrainPatch("vale-sector-"+i,"River reach "+(i+1),
    grid.slice(i*steps,(i+1)*steps+1),"#638346","terrain-grid","grass"));
  const water = lakeWater([...rows.map(r=>r.left),...rows.map(r=>r.right).reverse()],"vale","River",0,
    recipe.scenery===2 ? "excavated-water":"coastal-water-visual");
  const path = rows.map(r=>r.road);
  // Recheck curvature across batch boundaries and check the two edges and
  // centre of the drivable surface against actual water footprints.
  for (let i=1;i<path.length;i++) {
    const a = path[i-1], b = path[i];
    if (i>1 && (i-1)%24===0)
      validateRoute({points:path.slice(i-2,i+1),kind:"road",width:9,height:6,depth:4,resolution:2,rails:false,waterfall:false});
    const angle = Math.atan2(b[0]-a[0],b[2]-a[2]);
    for (const t of [0,.5,1]) for (const side of [-4.5,0,4.5]) {
      const x = a[0]+t*(b[0]-a[0])+side*Math.cos(angle);
      const z = a[2]+t*(b[2]-a[2])-side*Math.sin(angle);
      const level = waterSurfaceAt(water,x,z);
      if (level!==null && a[1]+t*(b[1]-a[1])-.5-level<6.5)
        throw Error("Water reaches a low approach. Soften the bend or narrow the channel.");
    }
  }
  const roads = landscapeRoad(path,"vale",i=>rows[i].bridge && rows[i+1].bridge ? "River crossing" : "Valley road");
  const groups = [
    ["vale-route","Valley road",roads.concat(railsAndPiers(rows))],
    ["vale-ridges","Banks and ridges",land],
    ["vale-channel","River channel",water],
    ["vale-forest","Pines and outcrops",planting(grid).concat(recipe.scenery===2 ? bankPlanting(grid,roads):[])],
  ] as const;
  const spawns = (["red","blue"] as const).map((team,i) => {
    const n = i ? rows.length-4 : 3, a = rows[n].road, b = rows[n+(i ? -1:1)].road;
    return { id:"spawn-"+team+"-1",team,position:point((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2),
      yaw:Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI };
  });
  return parseLayout({...emptyLayout(COASTAL_MAP_ID), title:"River Valley · "+recipe.seed,
    ground:false,repeat:false,valley:recipe,spawns,objects:groups.flatMap(g=>g[2]),
    groups:groups.map(([id,name,items])=>({id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)}))});
}

export const valleyMap = (doc:WorldLayout) => lakeMap(doc,"River road with editable banks and mountain ridges");
