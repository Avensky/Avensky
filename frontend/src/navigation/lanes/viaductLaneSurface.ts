import type { DrivingLane, LanePoint } from "./drivingLanes.ts";

// Paired carriageway edges of consecutive mesh rows, ordered right, left.
// The two planar collision triangles share the first left/next right diagonal.
export type DeckPanel = readonly [LanePoint, LanePoint, LanePoint, LanePoint];
const panels = new WeakMap<DrivingLane, DeckPanel>();
export function bindDeckPanel(lane: DrivingLane, panel: DeckPanel) { panels.set(lane,panel); }

function triangleHeight(p: LanePoint, a: LanePoint, b: LanePoint, c: LanePoint) {
  const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
  const dx=p.x-a.x, dz=p.z-a.z, det=bx*cz-bz*cx;
  if (Math.abs(det)<1e-7) return;
  const u=(dx*cz-dz*cx)/det, v=(bx*dz-bz*dx)/det;
  if (u < -.00001 || v < -.00001 || u+v > 1.00001) return;
  return a.y+u*(b.y-a.y)+v*(c.y-a.y);
}

function panelHeight(panel: DeckPanel, p: LanePoint) {
  const [a,b,c,d]=panel;
  return triangleHeight(p,a,c,b) ?? triangleHeight(p,b,c,d);
}

export function onDeck(p: LanePoint, first?: DeckPanel, second?: DeckPanel): LanePoint {
  if (!first && !second) return p;
  const a=first && panelHeight(first,p), b=second && panelHeight(second,p);
  return { ...p, y: a===undefined ? b ?? p.y : b===undefined ? a : Math.max(a,b) };
}

export const laneDeck = (lane: DrivingLane) => panels.get(lane);

// A lane that crosses a twisted panel's triangle diagonal has a real change of
// grade there. Include it in the polyline consumed by the pilot and dashboard.
export function deckBreak(lane: DrivingLane, start: LanePoint, end: LanePoint) {
  const panel=panels.get(lane);
  if (!panel) return;
  const [,b,c]=panel, dx=end.x-start.x, dz=end.z-start.z;
  const ex=c.x-b.x, ez=c.z-b.z, det=dx*ez-dz*ex;
  if (Math.abs(det)<1e-7) return;
  const t=((b.x-start.x)*ez-(b.z-start.z)*ex)/det;
  if (t<=0 || t>=1) return;
  return onDeck({x:start.x+t*dx, y:start.y+t*(end.y-start.y), z:start.z+t*dz},panel);
}
