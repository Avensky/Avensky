import exit from "../../../avenlab-server/src/world/palmExit4.json" with { type: "json" };
import { dividerLead } from "../worldBuilder/roads/dividerLead.ts";

type Point = [number, number, number];
type Brush = { quad(layer: number, a: Point, b: Point, c: Point, d: Point): void };
type Add = (x: number, z: number, draw: (g: Brush) => void) => void;
const concrete = 7;

// Sections are cut east-west, even where I-5 runs diagonally. Project the
// bevel into that plane, keeping the foot and crest at the collider limits.
function section(i: number): Point[] {
  const rows = exit.divider;
  const [z,x,y,half] = rows[i];
  const a = rows[Math.max(0,i-1)], b = rows[Math.min(i+1,rows.length-1)];
  const scale = Math.min(half/.36,Math.hypot(1,(b[1]-a[1])/(b[0]-a[0])));
  const side = (sign: number) => {
    const p = (inset: number,h: number): Point => [x+sign*(half-inset*scale),y+h,z];
    return [p(0,-.18),p(0,.12),p(.16,.42),p(.20,1),p(.22,1.02)];
  };
  return [...side(-1),...side(1).reverse()];
}

function panel(g: Brush, a: Point[], b: Point[]) {
  for (let i=1;i<a.length;i++) g.quad(concrete,a[i-1],b[i-1],b[i],a[i]);
}

function cap(g: Brush, rim: Point[]) {
  // Each bevel is a separate strip. Fanning across the waist would
  // project triangles beyond the face of the concrete.
  for (let i=1;i<rim.length/2;i++) {
    const j=rim.length-i;
    g.quad(concrete,rim[i-1],rim[i],rim[j-1],rim[j]);
  }
}

export function freewayDivider(add: Add) {
  const rows = exit.divider;
  const sections = rows.map((_,i)=>section(i));
  for (let i=1;i<rows.length;i++) {
    const [z,x]=rows[i-1], [v,u]=rows[i];
    // Keep every face in one streaming block, including in the far tier.
    add((x+u)/2,(z+v)/2,g=>{
      const a=sections[i-1], b=sections[i];
      panel(g,a,b);
      if(i===1) cap(g,a);
      if(i===rows.length-1) cap(g,b.slice().reverse());
    });
  }
}

// The original north guard follows just one carriageway. On the paired
// installation, turn off that edge and meet the divider at its first ring.
export function dividerApproach(g: Brush, north: number[][]) {
  const east = north.map(([z,x,y])=>[x-8.95,y,z]);
  const [[,u,h]] = exit.divider;
  const end = section(0);
  const left = (t: number) => [-.35+.17*t,-.36+1.28*t];
  const old = [left(0),left(.375),left(.61),left(.98),left(1),
    [.10,.92],[.103,.897],[.16,.46],[.35,.19],[.35,-.36]];
  let last: Point[]=[];
  for(const {station,center,grade,blend} of dividerLead(east,exit.divider)) {
    const next=old.map(([dx,dy],k):Point=>[
      center+dx+blend*(end[k][0]-u-dx),grade+dy+blend*(end[k][1]-h-dy),station,
    ]);
    if(last.length) panel(g,last,next);
    last=next;
  }
}
