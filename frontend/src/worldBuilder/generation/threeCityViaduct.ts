import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { viaductRoadForPiece } from "./threeCityViaductIds.ts";
import { viaductPiers } from "./threeCityViaductPiers.ts";

type Road = { id: string; name: string; width: number; points: V3[] };
export const VIADUCT_WIDTH = 18;
const PREFIX = "inner-viaduct-";
const TAU = 2 * Math.PI;
const RADIUS = 670;
const round = (x: number) => Number(x.toFixed(6));
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.max(0, Math.min(t, 1));
const horizontal = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[2] - q[2]);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function ringHeight(angle: number) {
  return 42-3*Math.cos(angle)+5*Math.sin(2*angle)**2-6*Math.sin(angle)**2;
}
function ringPoint(angle: number): V3 {
  let y=ringHeight(angle);
  for(const crossing of [0, TAU/8, TAU/2]) {
    const distance=RADIUS*Math.abs(Math.atan2(Math.sin(angle-crossing),Math.cos(angle-crossing)));
    if (distance<104) y=lerp(ringHeight(crossing),y,smooth(clamp((distance-54)/50)));
  }
  return [-25+RADIUS*Math.cos(angle),y,RADIUS*Math.sin(angle)].map(round) as V3;
}

const east = ringPoint(0), northeast = ringPoint(TAU/8), west = ringPoint(TAU/2);
const westGate: V3 = [-960, .06, 133], eastGate: V3 = [1180, .06, 139], gardens: V3 = [1, -.05, 490];
const junctions = [east, northeast, west, westGate, eastGate, gardens];

function road(id: string, name: string, steps: number, sample: (t:number)=>V3): Road {
  return { id: PREFIX+id, name, width: VIADUCT_WIDTH, points: Array.from({length:steps+1},
    (_,i) => sample(i/steps).map(round) as V3) };
}

function approach(id: string, name: string, from: V3, to: V3, steps: number, bend = 0) {
  return road(id, name, steps, sample => {
    // The first and last stations are physical, level throats shared with the
    // cross street and the loop. A raised lip here deflects through traffic.
    const step=Math.round(sample*steps), flatStart=15/Math.abs(to[0]-from[0]);
    const flatEnd=40/Math.abs(to[0]-from[0]);
    const t=step===0 ? 0 : step===steps ? 1 : lerp(flatStart,1-flatEnd,(step-1)/(steps-2));
    const run=clamp((t-flatStart)/(1-flatStart-flatEnd));
    const ease=.10, grade=run<ease ? run*run/(2*ease) : run>1-ease
      ? 1-ease-(1-run)**2/(2*ease) : run-ease/2;
    return [lerp(from[0], to[0], t), lerp(from[1],to[1],grade/(1-ease)),
      lerp(from[2],to[2],smooth(t)) + bend * (Math.sin(Math.PI*t)**2 + 4.6*t*(1-t)**4)];
  });
}

/** Continuous ordered centerlines in metres. All three approaches run from street to deck. */
export function threeCityViaductRoads(): Road[] {
  return [
    ...Array.from({length:8}, (_,i) => road("ring-"+i,"Municipal Racing Viaduct",12,
      t => {
        // A level, open shoulder on both sides of each crossing gives the turn
        // a full paved throat. Use the remaining samples on the circular arc.
        const step=t*12, start=[0,1,4].includes(i)? .057 : 1/12;
        const end=[0,1,4].includes((i+1)%8)? .057 : 1/12;
        const u=step===0 ? 0 : step===12 ? 1 : lerp(start,1-end,(step-1)/10);
        return ringPoint((i+u)*TAU/8);
      })),
    road("chord","Downtown Cross-City Express",30,t => [lerp(west[0],east[0],t),
      lerp(west[1],east[1],smooth(t))-12*Math.sin(Math.PI*t)**2, 0]),
    approach("west-approach","West Ridge Viaduct Approach",westGate,west,12),
    approach("east-approach","Eastbank Viaduct Approach",eastGate,east,16),
    approach("gardens-approach","Downtown Gardens Viaduct Approach",gardens,northeast,16,78),
  ];
}

export { viaductRoadForPiece };

function deckRows(route: Road) {
  const {points}=route, ring=route.id.includes("-ring-");
  return points.map((p,i): V3[]=>{
    const a=points[Math.max(0,i-1)], b=points[Math.min(points.length-1,i+1)];
    const length=horizontal(a,b);
    // Increasing theta runs clockwise in the XZ plane. The left edge is the
    // outside of the turn. Analytic ring normals match at every sector seam.
    const nx=ring ? (p[0]+25)/RADIUS : (b[2]-a[2])/length;
    const nz=ring ? p[2]/RADIUS : (a[0]-b[0])/length;
    const gap=Math.min(...junctions.map(q=>horizontal(p,q)));
    const rail=.98*smooth(clamp((gap-36)/16));
    const bank=ring ? .072*smooth(clamp((gap-54)/40)) : 0;
    // Sections are right to left. The upward triangle winding is the same as
    // terrainIndices / Rapier; the inclined outer 45 cm is a continuous barrier.
    return [-9,-8.55,8.55,9].map((offset,j)=>
      [p[0]+nx*offset,p[1]+offset*bank+(j===0 || j===3 ? rail : 0),p[2]+nz*offset] as V3);
  });
}

/** Each physical road shares precisely the same last/first cross section at chunk boundaries. */
export function threeCityViaductSections(): LayoutObject[] {
  return threeCityViaductRoads().flatMap(route=>{
    const rows=deckRows(route);
    const count=route.id===PREFIX+"chord" ? 3 : route.id===PREFIX+"east-approach" ? 2 : 1;
    return Array.from({length:count},(_,i)=>{
      const start=Math.round(i*(rows.length-1)/count), end=Math.round((i+1)*(rows.length-1)/count);
      return terrainPatch(route.id+(count===1?"":"-"+i), route.name, rows.slice(start,end+1),
        "#535960","terrain-grid","firm");
    });
  });
}

/** Drop the two outer street curbs at the new driveway openings. Preserve the
 * named walk, its public ownership and its original grade along the block. */
function dropGatewayCurb(o:LayoutObject): LayoutObject {
  const gate=o.id==="sidewalk-curve-58-0" ? westGate : o.id==="sidewalk-curve-92-0" ? eastGate : undefined;
  if (!gate || !o.terrain || o.terrain.columns!==2 || o.yaw!==0) return o;
  const points=o.terrain.points.map(p=>p.map((v,i)=>v*o.size[i]+o.position[i]) as V3);
  const end=points.slice(-2);
  if (end.some(p=>Math.abs(p[2]-gate[2])>.1) || end.every(p=>Math.abs(p[1]-gate[1])<.001)) return o;
  const rows:V3[][]=[];
  for(let i=0;i<points.length-2;i+=2)rows.push(points.slice(i,i+2));
  for(const [distance,y] of [[17,end[0][1]],[13,gate[1]],[0,gate[1]]]) {
    rows.push(end.map(p=>[p[0],y,gate[2]-distance]));
  }
  const patch=terrainPatch(o.id,o.name,rows,o.color,"terrain-grid",o.terrain.surface);
  return {...o,terrain:patch.terrain,size:patch.size,position:patch.position};
}

export function installThreeCityViaduct(layout: WorldLayout): WorldLayout {
  if (layout.map_id !== "american_three_cities") throw Error("Municipal Racing Viaduct requires Three Cities");
  const groupId="municipal-racing-viaduct";
  const base=layout.objects.filter(o=>!viaductRoadForPiece(o.id) && !/^inner-viaduct-piers-\d+$/.test(o.id)).map(dropGatewayCurb);
  const sections=threeCityViaductSections(), piers=viaductPiers(base,threeCityViaductRoads());
  const additions=[...sections,...piers];
  return {...layout, objects:[...base,...additions], groups:[...(layout.groups??[]).filter(g=>g.id!==groupId),
    {id:groupId,kind:"district",name:"Municipal Racing Viaduct",parentId:null,objectIds:additions.map(o=>o.id)}]};
}
