import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { sidewalk } from "./geoRoads.ts";
import { landscapeRoad } from "./lakeAster.ts";
import {contactLift,pavementLift,ridgePavement} from "./westRidgePavement.ts";
import type { landSurvey } from "./landSurvey.ts";

type Survey = ReturnType<typeof landSurvey>;
type Point = [number, number];

// An oriented footprint expanded by the pavement and walking clearance.
// A pre-existing building, tree or custom prop can force a bend in the approach.
export function footprintObstacle(item: Pick<LayoutObject,"position"|"size"|"yaw">) {
  const [x,,z] = item.position, angle = item.yaw * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const halfX = item.size[0]/2, halfZ = item.size[2]/2;
  const extentX = Math.abs(c)*halfX + Math.abs(s)*halfZ;
  const extentZ = Math.abs(s)*halfX + Math.abs(c)*halfZ;
  const local = ([u,v]: Point): Point => [c*(u-x)-s*(v-z), s*(u-x)+c*(v-z)];
  const pointGap = ([u,v]: Point) => Math.hypot(Math.max(0,Math.abs(u)-halfX),Math.max(0,Math.abs(v)-halfZ));
  return (a: Point, b: Point, margin: number) => {
    if (Math.min(a[0],b[0])>x+extentX+margin || Math.max(a[0],b[0])<x-extentX-margin ||
        Math.min(a[1],b[1])>z+extentZ+margin || Math.max(a[1],b[1])<z-extentZ-margin) return false;
    const start = local(a), end = local(b);
    if (pointGap(start)<=margin || pointGap(end)<=margin) return true;
    const dx=end[0]-start[0], dz=end[1]-start[1], len2=dx*dx+dz*dz;
    if (!len2) return false;
    // A separating line through the segment tests the interior and the four
    // rounded corners of the buffered rectangle without inflating diagonal trees.
    for (const u of [-halfX,halfX]) for (const v of [-halfZ,halfZ]) {
      const t=Math.max(0,Math.min(1,((u-start[0])*dx+(v-start[1])*dz)/len2));
      if (Math.hypot(u-start[0]-t*dx,v-start[1]-t*dz)<=margin) return true;
    }
    if (Math.min(start[0],end[0])>halfX || Math.max(start[0],end[0])< -halfX ||
        Math.min(start[1],end[1])>halfZ || Math.max(start[1],end[1])< -halfZ) return false;
    return Math.abs(dx*start[1]-dz*start[0])<=Math.abs(dx)*halfZ+Math.abs(dz)*halfX;
  };
}

export type Obstacle = ReturnType<typeof footprintObstacle>;
const along = [0, 12, 30, 52, 74, 96, 118, 140, 162, 184, 210, 240];
export const approachDepth = along.at(-1)!;

// Dynamic programming across the park chooses the shortest clear path with
// modest lateral changes. Keep the quay-side road on land and the two end
// landings straight. The original park and all its trees stay in the document.
function trace(origin: V3, obstacles: Obstacle[], minX: number, maxX: number): Point[] {
  const [x,,z] = origin;
  let states = [{ x, heading:0, cost: 0, path: [[x,z]] as Point[] }];
  for (let i=1; i<along.length; i++) {
    const next: typeof states = [];
    const landing = i === 1 || i === along.length-1;
    for (let offset = landing ? 0 : -72; offset <= (landing ? 0 : 72); offset+=4) {
      const u = x+offset;
      if (u < minX || u > maxX) continue;
      const point: Point = [u,z-along[i]];
      const arrivals = new Map<number,typeof states[number]>();
      const blocked=new Map<number,boolean>();
      for (const prev of states) {
        const shift = u-prev.x;
        const heading=Math.atan2(shift,along[i]-along[i-1]);
        if (Math.abs(shift)>16 || Math.abs(heading-prev.heading)>Math.PI/6) continue;
        const cost=prev.cost+shift*shift+offset*offset*.015+200*(heading-prev.heading)**2;
        if (cost >= (arrivals.get(shift)?.cost ?? Infinity)) continue;
        if (!blocked.has(prev.x)) blocked.set(prev.x,obstacles.some(hit=>hit(prev.path.at(-1)!,point,8.1)));
        if (blocked.get(prev.x)) continue;
        arrivals.set(shift,{x:u,heading,cost,path:[...prev.path,point]});
      }
      next.push(...arrivals.values());
    }
    states = next;
  }
  if (!states.length) throw Error("The northern approaches need a clear route past the waterfront scenery. Move the obstructing pieces and preview again.");
  return states.reduce((best,s)=>s.cost<best.cost?s:best).path;
}

// Round abrupt grade changes over the wheelbase of several cars. Sampling the
// quadratic retains tangent continuity at each end and keeps level intersections.
function easeAlignment(vertices: V3[]): V3[] {
  const smooth = [vertices[0]];
  for (let i=1;i<vertices.length-1;i++) {
    const prev=vertices[i-1], mid=vertices[i], next=vertices[i+1];
    const before=Math.hypot(mid[0]-prev[0],mid[2]-prev[2]), after=Math.hypot(next[0]-mid[0],next[2]-mid[2]);
    const ease=Math.min(14,before*(i===1?.25:.48),after*.48);
    const a=mid.map((n,j)=>n+(prev[j]-n)*ease/before) as V3;
    const b=mid.map((n,j)=>n+(next[j]-n)*ease/after) as V3;
    const bend=Math.hypot(...mid.map((n,j)=>a[j]+b[j]-2*n));
    if (bend<.006) continue;
    const divisions=Math.max(2,Math.ceil(ease/2.5));
    for (let j=0;j<=divisions;j++) {
      const t=j/divisions,u=1-t;
      smooth.push(mid.map((n,k)=>u*u*a[k]+2*u*t*n+t*t*b[k]) as V3);
    }
  }
  smooth.push(vertices.at(-1)!);
  return smooth;
}

export function ridgeApproach(key: string, name: string, origin: V3, top: number, floor: Survey,
    obstacles: Obstacle[], minX: number, maxX: number) {
  const path = trace(origin,obstacles,minX,maxX);
  const profile = path.map(() => origin[1]);
  profile[profile.length-1] = profile[profile.length-2] = top;
  const lengths = path.slice(1).map(([x,z],i) => Math.hypot(x-path[i][0],z-path[i][1]));
  // Cover the original triangles at both shoulders as well as under both
  // lanes. Ease the fill uphill and downhill before the level ends.
  const fixed = (i:number) => i<2 || i>=path.length-2;
  for (let i=0; i<lengths.length; i++) {
    const [ax,az]=path[i], [bx,bz]=path[i+1], len=lengths[i];
    // Project the cross-section demand to the two adjacent stations. Taking
    // the maximum of the entire span at both ends creates artificial crests.
    for (const j of [0,12,6,3,9,1,2,4,5,7,8,10,11]) {
      const t=j/12;
      const y=(1-t)*profile[i]+t*profile[i+1];
      let excess=0;
      for (const side of [-8,0,8]) {
        const x=ax+(bx-ax)*t+side*(bz-az)/len, z=az+(bz-az)*t-side*(bx-ax)/len;
        excess=Math.max(excess,(floor(x,z) ?? -Infinity)+.25-y);
      }
      if (excess<=0) continue;
      const wa=fixed(i)?0:1-t, wb=fixed(i+1)?0:t, norm=wa*wa+wb*wb;
      if (norm>.0001) {
        profile[i]+=wa*excess/norm;
        profile[i+1]+=wb*excess/norm;
      }
    }
  }
  const distance=[0];
  for (const len of lengths) distance.push(distance.at(-1)!+len);
  const landing=distance.at(-2)!;
  let grade=.18;
  for (let i=2;i<profile.length-1;i++) {
    grade=Math.max(grade,(profile[i]-origin[1])/(distance[i]-distance[1]));
    if (distance[i]<landing) grade=Math.max(grade,(profile[i]-top)/(landing-distance[i]));
  }
  if (grade>.205) throw Error("The edited terrain is too steep for the Library Square approaches.");
  for (let i=profile.length-2; i>=1; i--) profile[i] = Math.max(profile[i],profile[i+1]-lengths[i]*grade);
  for (let i=1; i<profile.length; i++) profile[i] = Math.max(profile[i],profile[i-1]-lengths[i-1]*grade);
  if (Math.abs(profile[1]-origin[1])>.02 || Math.abs(profile.at(-1)!-top)>.02)
    throw Error("The edited terrain is too steep to join Library Square at both level landings.");
  const points = easeAlignment(path.map(([x,z],i)=>[x,profile[i],z] as V3));
  // Rounding a crest can cut into a narrow ridge between original control
  // sections. Check the eased center and both shoulders against the triangles;
  // distribute any required lift smoothly between the two fixed junctions.
  const influence=points.map(p=>{
    const d=origin[2]-p[2],t=Math.max(0,Math.min(1,(d-12)/36,(210-d)/36));
    return t*t*(3-2*t);
  });
  let lift=0;
  for (let i=0;i<points.length-1;i++) {
    const a=points[i],b=points[i+1],dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    const samples=Math.ceil(len);
    for (let j=0;j<=samples;j++) for (const side of [-6,-4.5,-3,0,3,4.5,6]) {
      const t=j/samples,x=a[0]+t*dx+side*dz/len,z=a[2]+t*dz-side*dx/len;
      const clearance=a[1]+(b[1]-a[1])*t-(floor(x,z) ?? -Infinity);
      if (clearance>=.06) continue;
      const weight=influence[i]*(1-t)+influence[i+1]*t;
      if (weight<.05) throw Error("Existing terrain obstructs a level waterfront landing.");
      lift=Math.max(lift,(.16-clearance)/weight);
    }
  }
  if (lift>1.5) throw Error("The surveyed waterfront terrain needs a larger cut before the streets can connect.");
  if (lift) points.forEach((p,i)=>{p[1]+=lift*influence[i];});
  const objects: LayoutObject[] = [];
  for (let i=0; i<points.length-1; i++) {
    const [a,b]=points.slice(i,i+2), len=Math.hypot(a[0]-b[0],a[2]-b[2]);
    const [road] = landscapeRoad([a,b],key,()=>name);
    road.id = key+"-road-"+i;
    road.name = name;
    if (i===0 || i===points.length-2) road.parts.length=1;
    else for (const stripe of road.parts.slice(1)) stripe.position[1]+=pavementLift/road.size[1];
    objects.push(road);
    const curbA: V3=[a[0],a[1]+contactLift(i,points.length-1),a[2]];
    const curbB: V3=[b[0],b[1]+contactLift(i+1,points.length-1),b[2]];
    for (const side of [-1,1]) objects.push(sidewalk(key+"-walk-"+i+"-"+side,curbA,curbB,side,
      i===0?8:0, i===points.length-2?len-8:len));
  }
  const rows = points.map(([x,y,z],i) => {
    const prev=points[Math.max(0,i-1)], next=points[Math.min(points.length-1,i+1)];
    const dx=next[0]-prev[0], dz=next[2]-prev[2], len=Math.hypot(dx,dz);
    return [-12,-8.25,8.25,12].map((side): V3 => {
      const u=x+side*dz/len, v=z-side*dx/len;
      return [u,Math.abs(side)>9?(floor(u,v) ?? y-2)-.05:y-.42,v];
    });
  });
  objects.push(ridgePavement(key,name,points));
  objects.push(terrainPatch(key+"-ground",name+" embankment",rows,"#87916a","terrain-grid","grass"));
  return objects;
}
