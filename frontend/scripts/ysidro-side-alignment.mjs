// Source-only plan-view screen. Coordinates and lengths refer to the authored world.
import assert from "node:assert/strict";
import { CubicBezierCurve, Vector2 } from "three";

const planar = p => new Vector2(p.x,p.z);
export function screenSideAlignment(points, deck, port, departureHandleM, arrivalHandleM) {
  const a = planar(points[19]), b = planar(points[47]);
  const forward = a.clone().sub(planar(points[18])).normalize();
  const exit = planar(points[48]).sub(b).normalize();
  const curve = new CubicBezierCurve(a,a.clone().addScaledVector(forward,departureHandleM),
    b.clone().addScaledVector(exit,-arrivalHandleM),b);
  const count = Math.ceil(curve.getLength()/0.1);
  // Radius from the first and second derivatives of the planar cubic.
  const {v0,v1,v2,v3} = curve;
  const first = v1.clone().sub(v0), middle = v2.clone().sub(v1), last = v3.clone().sub(v2);
  let minRadiusM = Infinity;
  for (let i=0;i<=count;i++) {
    const t = curve.getUtoTmapping(i/count), u = 1-t;
    const velocity = first.clone().multiplyScalar(3*u*u).addScaledVector(middle,6*u*t).addScaledVector(last,3*t*t);
    const acceleration = middle.clone().sub(first).multiplyScalar(6*u).addScaledVector(last.clone().sub(middle),6*t);
    const cross = Math.abs(velocity.cross(acceleration));
    if (velocity.lengthSq() < 1e-12) minRadiusM = 0;
    else if (cross > 0) minRadiusM = Math.min(minRadiusM,velocity.length()**3/cross);
  }
  const tracks = [];
  for (const offset of [-1.8,0,1.8]) {
    let distance = 0, lastDeck, previous;
    for (let i=0;i<=count;i++) {
      const t = curve.getUtoTmapping(i/count), p = curve.getPoint(t), d = curve.getTangent(t);
      p.x -= offset*d.y;
      p.y += offset*d.x;
      if (previous) distance += previous.distanceTo(p);
      const y = deck(p.x,p.y);
      if (!i) assert.ok(Number.isFinite(y),"departure outside the deck");
      if (Number.isFinite(y)) lastDeck = {distance,y};
      previous = p;
    }
    const toeY = port(previous.x,previous.y);
    assert.ok(Number.isFinite(toeY),"missing receiving pavement");
    const availableM = distance-lastDeck.distance;
    assert.ok(availableM > 0,"track did not leave the deck");
    const requiredM = Math.abs(lastDeck.y-toeY)/0.115;
    tracks.push({offset,availableM,requiredM,shortfallM:Math.max(0,requiredM-availableM)});
  }
  return {departureHandleM,arrivalHandleM,minRadiusM:Number.isFinite(minRadiusM) ? minRadiusM : null,tracks};
}
