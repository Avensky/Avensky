import assert from "node:assert/strict";
import test from "node:test";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { apronTrial } from "../scripts/905-apron-trial.mjs";
import { localRoutes } from "../scripts/905-directed-trial.mjs";

const ramp="bi-i5-905-ramp-0", west="bi-sr905-west-0", east="bi-sr905-0";
const built=binationalRoads(), map=buildDrivingMap(built.objects);
const {trials}=await apronTrial(built);
const alternatives=trials.filter(t=>t.fraction===.52);

test("synthetic local exclusions separate travel permissions from shared surface support",()=>{
  assert.equal(alternatives.length,2);
  const original=structuredClone(map.lanes.map(l=>l.next));
  for (const trial of alternatives) {
    const routes=localRoutes(map,trial);
    assert.equal(routes.length,12);
    for (const {from,to,baseline,filtered} of routes) {
      const through=from.startsWith("bi-i5-")===to.startsWith("bi-i5-");
      assert.deepEqual(baseline,through ? [from,to] : [from,ramp,to]);
      assert.deepEqual(filtered,!through && [from,to].includes(west) ? null : baseline);
    }
    const available=id=>localRoutes(map,trial,new Set([id])).filter(r=>r.filtered);
    const noRamp=available(ramp);
    assert.equal(noRamp.length,4);
    assert.ok(noRamp.some(r=>r.from===west && r.to===east));
    assert.ok(noRamp.some(r=>r.from===east && r.to===west));
    for (const closed of [west,east]) {
      const remaining=available(closed);
      assert.equal(remaining.length,2);
      assert.ok(remaining.every(r=>r.filtered.every(id=>id.startsWith("bi-i5-") && id!==ramp)));
    }
  }
  assert.deepEqual(map.lanes.map(l=>l.next),original);
});

test("renumbering works while wrong nodes, stale collider bindings and incomplete evidence fail closed",()=>{
  const trial=alternatives[0];
  const lanes=[...map.lanes].reverse().map(l=>({...l,next:l.next.map(i=>map.lanes.length-1-i)}));
  const shifted={...map,lanes};
  assert.deepEqual(localRoutes(shifted,trial),localRoutes(map,trial));
  lanes.find(l=>l.road===ramp).from+=10000;
  assert.throws(()=>localRoutes(shifted,trial),/opposing/);
  const moved=structuredClone(map);
  moved.lanes.find(l=>l.road===ramp).start.y+=5;
  assert.throws(()=>localRoutes(moved,trial),/GPS plan or level/);
  const stale=structuredClone(trial);
  stale.projections.find(p=>p.owners.length===1).owners=[ramp];
  assert.throws(()=>localRoutes(map,stale),/binding/);
  assert.throws(()=>localRoutes(map,trials[0]),/static support/);
});
