import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { capSteps, north, ridgeSteps, south } from "./alpineAlignment.ts";
import { distance, railEdge } from "./linkCurves.ts";
import { cutRoadTerrain } from "./terrainCuts.ts";

// Sample the actual west bank, including the triangles between unevenly
// spaced stations. Rows run south to north, columns west to east.
function elevation(rows: V3[][], x: number, z: number) {
  if (z<rows[0][0][2] || z>rows.at(-1)![0][2]) return Infinity;
  let lo = 0, k = rows.length-1;
  while (k-lo>1) {
    const mid = (lo+k)>>1;
    if (rows[mid][0][2]<z) lo=mid;
    else k=mid;
  }
  const a = rows[k-1], b = rows[k], t = (z-a[0][2])/(b[0][2]-a[0][2]);
  const j = a.findIndex((p,i)=>p[0]*(1-t)+b[i][0]*t>=x);
  if (j<1) return Infinity;
  const left = a[j-1], right = b[j];
  const diagonal = (1-t)*a[j][0]+t*b[j-1][0];
  const edge = (1-t)*a[j][1]+t*b[j-1][1];
  const slope = x<=diagonal ? (a[j][1]-left[1])/(a[j][0]-left[0])
    : (right[1]-b[j-1][1])/(right[0]-b[j-1][0]);
  return edge+(x-diagonal)*slope;
}

const smooth = (t:number) => t*t*(3-2*t);

// Two level hairpins join three traverses. The approach and departure
// inherit the original ridge sockets and the grade of each adjoining bend.
function candidate(base: V3[], x: number, radius: number, low: number, high: number, rise: number) {
  const first = base[capSteps], last = base[base.length-1-capSteps];
  const grade = (first[1]-base[capSteps-1][1])/distance(first,base[capSteps-1]);
  // Carry some of the existing ridge's lateral movement into each long
  // traverse. Fade to zero position and tangent at the hairpin sockets.
  const drift = (t:number)=> {
    const i = t*ridgeSteps, k = Math.min(ridgeSteps-1,Math.floor(i));
    const a = base[capSteps+k][0], b = base[capSteps+k+1][0];
    // Keep the height mismatch between tilted slabs small at the wheel tracks.
    return .10*(a+(b-a)*(i-k)-first[0])*Math.sin(Math.PI*t)**2;
  };
  const bench = first[1]+rise, crest = bench+.064*(high-low);
  const points: V3[] = [first];
  function traverse(length: number, at: (t:number)=>V3) {
    const steps = Math.ceil(length/11);
    for (let i=1;i<=steps;i++) points.push(at(i/steps));
  }
  function turn(z: number, side: number) {
    const [start,y] = points.at(-1)!;
    for (let i=1;i<=24;i++) {
      const angle = Math.PI*i/24;
      points.push([start+radius*(Math.cos(angle)-1),y,z+side*radius*Math.sin(angle)]);
    }
  }
  traverse(north-low,t=>[first[0]+(x-first[0])*smooth(t)+drift(t),
    first[1]+(bench-first[1])*smooth(t)+grade*(north-low)*t*(1-t)**2,north-t*(north-low)]);
  turn(low,-1);
  traverse(high-low,t=>[x-2*radius,bench+(crest-bench)*smooth(t),low+t*(high-low)]);
  turn(high,1);
  const west = x-4*radius;
  traverse(high-south,t=>{
    const z = high-t*(high-south);
    // Delay the traverse back across the slope until clear of the lower turn.
    const u = Math.max(0,(low+70-z)/(low+70-south));
    return [west+(last[0]-west)*smooth(u)+drift(t),
      last[1]+(crest-last[1])*smooth(1-t)+grade*(high-south)*(1-t)*t*t,z];
  });
  points[points.length-1]=last;
  return points;
}

/** Search the generated relief before excavation. Penalize deep cuts and
 * unsupported fill, integrating per metre so short chords carry less weight. */
export function switchbackAlignment(base: V3[], rows: V3[][]) {
  let best: V3[] | undefined, cost = Infinity;
  for (const x of [-172,-187,-202,-217]) for (const radius of [34,39])
    for (const low of [25,65,105]) for (const rise of [21,23]) {
      const path = candidate(base,x,radius,low,low+200,rise);
      let score = 0;
      for (let i=1;i<path.length;i++) {
        const p = path[i], run = distance(path[i-1],p);
        if (Math.abs(p[1]-path[i-1][1])>.096*run) { score=Infinity; break; }
        const cut = elevation(rows,p[0],p[2])-p[1];
        score += run*(cut*cut*(cut<0 ? 7 : 1)+100);
      }
      if (score<cost) { best=path; cost=score; }
    }
  if (!best) throw Error("No supported switchback alignment on the west bank");
  return [...base.slice(0,capSteps),...best,...base.slice(-capSteps)];
}

// Form the broad cut and fill before planting. Keep the original seams
// at the end bends and the edges shared with the valley and outer ridges.
export function shapeWestBank(rows: V3[][], path: V3[]) {
  const ridge = path.slice(capSteps,-capSteps);
  for (const row of rows.slice(1,-1)) for (const p of row.slice(1,-1)) {
    if (p[0]>-120) continue;
    let best = 60, deck = 0;
    for (let i=1;i<ridge.length;i++) {
      const [x,y,z]=ridge[i-1], b=ridge[i], dx=b[0]-x, dz=b[2]-z;
      if (Math.abs(z-p[2])>best+14 || Math.abs(x-p[0])>best+14) continue;
      const t = Math.max(0,Math.min(1,((p[0]-x)*dx+(p[2]-z)*dz)/(dx*dx+dz*dz)));
      const d = Math.hypot(x+t*dx-p[0],z+t*dz-p[2]);
      if (d<best) { best=d; deck=y+t*(b[1]-y); }
    }
    if (best<60) p[1] += (deck-.36-p[1])*smooth(1-best/60);
  }
}

/** Cut the terrain once across all patch boundaries. A continuous earthen
 * shoulder closes the space below the pavement where the hillside falls away. */
export function gradeSwitchbacks(path: V3[], ground: LayoutObject[], outer: LayoutObject[], scenery: LayoutObject[]) {
  const ridge = path.slice(capSteps,-capSteps);
  const {edits,removed} = cutRoadTerrain([...ground,...outer,...scenery],ridge,7,1,8,false);
  const apply = (items: LayoutObject[])=>items.filter(o=>!removed.has(o)).map(o=>edits.get(o)??o);
  const rows = ridge.map((p,i)=>[-15,-5.8,5.8,15].map(offset=>{
    const q = railEdge(path,i+capSteps,1,2*offset);
    q[1] = Math.abs(offset)>6 ? -1 : p[1]-.32;
    return q;
  }));
  const fill: LayoutObject[] = [];
  for (let i=0;i<rows.length-1;i+=32) {
    fill.push(terrainPatch("switchback-bank-"+i,"Mountain embankment",rows.slice(i,i+33),
      "#797665","terrain-grid","dirt"));
  }
  return {ground:[...apply(ground),...fill],outer:apply(outer),scenery:apply(scenery)};
}
