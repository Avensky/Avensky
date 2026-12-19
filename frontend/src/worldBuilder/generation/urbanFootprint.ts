import type { LayoutPart } from "../document/layoutDocument.ts";

// Cross section at a street socket, measured from the edge of the pavement.
export const sidewalk = { width: 2.6, bevel: .1, height: .15 } as const;

export const accessHeadroom = 3;
export const geographicWalkHeight = .12;

// Layout parts use normalized object coordinates. Parts entirely inside
// the nominal rectangle are already covered by a fitted structural lot.
export function projectsPastFootprint(part:LayoutPart) {
  const [x,,z]=part.position,[w,,d]=part.size;
  return Math.abs(x)+w/2>.5 || Math.abs(z)+d/2>.5;
}

export type Site={x:number;z:number;u:number;v:number;w:number;d:number};

// The separating axes of both rectangles matter on diagonal streets.
// An edge with zero depth works as a finite line segment as well.
export function overlaps(a:Site,b:Site) {
  const reach=(s:Site,u:number,v:number)=>Math.abs(s.u*u+s.v*v)*s.w+Math.abs(s.u*v-s.v*u)*s.d;
  const apart=(u:number,v:number)=>2*Math.abs((a.x-b.x)*u+(a.z-b.z)*v)>=reach(a,u,v)+reach(b,u,v)-1e-6;
  return !apart(a.u,a.v) && !apart(-a.v,a.u) && !apart(b.u,b.v) && !apart(-b.v,b.u);
}
