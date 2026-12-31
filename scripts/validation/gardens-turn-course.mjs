// Independent route fixture. Use a single GPS course in both physics worlds,
// preserving the installed editor document and every unrelated road.
import assert from "node:assert/strict";
import {liveDrivingMap} from "../../frontend/src/navigation/lanes/liveDrivingMap.ts";
import {laneTurn} from "../../frontend/src/navigation/lanes/drivingLanes.ts";
import {pilotCourse} from "../../frontend/src/navigation/lanes/lanePilot.ts";
import {laneDeck} from "../../frontend/src/navigation/lanes/viaductLaneSurface.ts";
import {gardensApproach} from "./gardens-approach.mjs";

const outgoing="inner-viaduct-ring-0", removed="inner-viaduct-ring-1";
const xyz=p=>[p.x,p.y,p.z];

function select(world,entry,closure) {
  const {lanes}=liveDrivingMap(world,closure);
  if (closure) assert.ok(!lanes.some(l=>l.road===closure),"closed road remains in GPS");
  const same=(a,b)=>xyz(a).every((v,i)=>Math.abs(v-xyz(b)[i])<1e-6);
  const source=lanes.filter(l=>l.road===entry.road && same(l.start,entry.start) && same(l.end,entry.end));
  assert.equal(source.length,1,"ambiguous Gardens approach");
  const a=source[0], options=a.next.map(i=>lanes[i]).filter(l=>l.road===outgoing);
  assert.equal(options.length,2,"expected two outbound ring lanes");
  // Use the southern of the two outgoing lane starts. GPS array indices
  // can change after a closure. Compare physical destinations instead.
  options.sort((b,c)=>b.start.z-c.start.z);
  assert.ok(options[1].start.z-options[0].start.z>1,"ambiguous outgoing lane");
  const b=options[0], turn=laneTurn(a,b);
  assert.ok(same(turn.at(-1),b.start),"turn does not reach the selected lane");
  const length=Math.hypot(b.end.x-b.start.x,b.end.z-b.start.z);
  assert.ok(length>=8,"insufficient runout");
  const points=[{x:entry.pose[0],y:entry.pose[1],z:entry.pose[2]},a.end,...turn,
    Object.fromEntries(["x","y","z"].map(key=>[key,b.start[key]+8*(b.end[key]-b.start[key])/length]))];
  assert.ok(points.every(p=>xyz(p).every(Number.isFinite) && Math.abs(p.y-entry.pose[1])<.01),"turn leaves its deck");
  const entryDeck=laneDeck(a),exitDeck=laneDeck(b);
  for(const deck of [entryDeck,exitDeck])
    assert.ok(Array.isArray(deck) && deck.length===4 && deck.every(p=>xyz(p).every(Number.isFinite)),
      "missing four-corner deck binding");
  return {points,entryDeck,exitDeck};
}

export function gardensTurnCourse(world) {
  assert.equal(world.authored_layout.objects.filter(o=>o.id===removed && o.solid).length,1,
    "expected exactly one installed ring-1 collider for the closure");
  const entry=gardensApproach(world);
  const intact=select(world,entry,""), closed=select(world,entry,removed);
  assert.deepEqual(closed,intact,"closure changed the GPS control course");
  const {length}=pilotCourse({points:intact.points});
  assert.ok(Number.isFinite(length) && length>30);
  return {...intact,from:entry.road,to:outgoing,removed,pose:entry.pose,lengthM:length};
}
