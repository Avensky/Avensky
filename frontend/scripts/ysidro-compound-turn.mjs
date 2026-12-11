// A right arc, its common forward tangent, and a left arc in game X/Z.
import assert from "node:assert/strict";

export function portCompoundTurn(a, heading, b, exitHeading, radius) {
  assert.ok(Number.isFinite(radius) && radius > 0, "invalid turn radius");
  const center = (p, h, r) => ({x:p.x-r*Math.sin(h), z:p.z+r*Math.cos(h)});
  const first = center(a, heading, -radius), last = center(b, exitHeading, radius);
  const dx = last.x-first.x, dz = last.z-first.z, separation = Math.hypot(dx,dz);
  if (separation < 2*radius) return null;
  const bearing = Math.atan2(dz,dx)-Math.asin(2*radius/separation);
  const circle = 2*Math.PI;
  const sweep = angle => ((angle % circle)+circle) % circle;
  const right = sweep(heading-bearing), left = sweep(exitHeading-bearing);
  if (right >= Math.PI || left >= Math.PI) return null; // exclude looping approaches
  const straight = Math.sqrt(separation**2 - (2*radius)**2);
  const firstEnd = right*radius, straightEnd = firstEnd+straight, length = straightEnd+left*radius;
  function at(s, offset = 0) {
    assert.ok(s >= 0 && s <= length && Math.abs(offset) < radius);
    if (s < firstEnd) return center(first, heading-s/radius, radius+offset);
    if (s > straightEnd) return center(last, bearing+(s-straightEnd)/radius, offset-radius);
    const start = center(first,bearing,radius+offset);
    return {x:start.x+(s-firstEnd)*Math.cos(bearing), z:start.z+(s-firstEnd)*Math.sin(bearing)};
  }
  return {at,length,firstEnd,straightEnd};
}

export function compoundPortBudget(points, deck, port, departure = 17, arrival = 47) {
  const heading = (a,b) => Math.atan2(b.z-a.z,b.x-a.x);
  const radius = 20;
  const turn = portCompoundTurn(points[departure],heading(points[departure-1],points[departure]),
    points[arrival],heading(points[arrival],points[arrival+1]),radius);
  const fixture = `ysidro-compound-${departure}-${arrival}-r20`;
  if (!turn) return {fixture, reason:"no forward compound tangent"};
  const tracks = [-1.8,0,1.8].map(offset => {
    const count = Math.ceil(turn.length/0.02);
    let previous, distance = 0, lastDeck;
    for (let i=0;i<=count;i++) {
      const p = turn.at(turn.length*(i/count),offset);
      if (previous) distance += Math.hypot(p.x-previous.x,p.z-previous.z);
      const y = deck(p.x,p.z);
      if (!i && !Number.isFinite(y)) return {offset,unsupportedDeparture:p};
      if (Number.isFinite(y)) lastDeck = {distance,y};
      previous = p;
    }
    const toe = port(previous.x,previous.z);
    if (!Number.isFinite(toe)) return {offset,unsupportedToe:previous};
    if (lastDeck.distance === distance) return {offset,reason:"toe overlaps deck"};
    const availableM = distance-lastDeck.distance, requiredM = Math.abs(lastDeck.y-toe)/0.115;
    return {offset,availableM,requiredM,marginM:availableM-requiredM};
  });
  return {fixture,radius,lengthM:turn.length,tracks};
}
