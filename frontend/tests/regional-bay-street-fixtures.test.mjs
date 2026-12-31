import assert from "node:assert/strict";
import test from "node:test";
import { generateBayRoad } from "../src/worldBuilder/roads/bayRoadPieces.ts";
import { buildBaySector } from "../src/worldBuilder/roads/baySector.ts";
import { bayLaneProfiles } from "../src/worldBuilder/roads/bayLaneProfiles.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";
import { controlledApproach, streetControls } from "../src/worldBuilder/roads/streetControls.ts";
import { fixturePlan } from "../src/worldBuilder/scene/fixtureLighting.ts";
import { emptyLayout, parseLayout, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";

const both = { stop: true, lamp: true };
const guide = [[0,1,0],[0,1.5,12],[4,2,24],[14,2.3,34],[26,2.8,34]];
const street = { id:"local", profile:"localStreet", guide };
const close = (x,y) => assert.ok(Math.abs(x-y)<.00001, x+" vs "+y);

test("the local section retains World Builder dimensions and only explicit approaches receive controls", () => {
  const spec = roadProfile("section-street-2");
  const local = bayLaneProfiles.localStreet;
  for (const key of ["width","laneWidth","shoulder","median"]) close(local[key],spec[key]);
  assert.equal(local.forward+local.backward,spec.lanes);
  const plain = generateBayRoad(street);
  const result = generateBayRoad({...street,controls:{start:both,end:both}});
  assert.deepEqual(plain.lanes,result.lanes);
  assert.deepEqual(plain.objects,result.objects.filter(o=>!o.id.match(/-(start|end)-/)));
  parseLayout({...emptyLayout("binational_practice"),objects:result.objects});
  assert.equal(result.objects.filter(o=>o.piece==="regional-stop").length,2);
  const lamps = fixturePlan(result.objects);
  assert.equal(lamps.length,2);
  assert.ok(lamps.every(l=>l.outdoor && l.maxHp===12));

  for (const [i,end] of ["start","end"].entries()) {
    const item = key => result.objects.find(o=>o.id==="local-"+end+"-"+key);
    const lane = result.lanes[i].points, a = lane.at(-1), b = lane.at(-2);
    const dx = b[0]-a[0], dz = b[2]-a[2], len = Math.hypot(dx,dz);
    const at = back => a.map((v,j) => v+back*(b[j]-v)/len);
    const [control] = streetControls(item("stop"));
    const bar = item("bar");
    assert.equal(bar.solid,false);
    const center = bar.position.map((v,j) =>
      v + bar.size[j]*bar.terrain.points.reduce((s,p)=>s+p[j],0)/bar.terrain.points.length);
    for (const j of [0,1,2]) {
      close(control.stopLine[j],at(1.35)[j]);
      close(center[j],at(1.35)[j]+(j===1 ? .022 : 0));
    }
    const forward = [-dx/len,-dz/len];
    assert.equal(controlledApproach([control],at(7),forward,0).indication,"stop");
    assert.equal(controlledApproach([control],at(7),[-forward[0],-forward[1]],0),undefined);
    const lamp = item("lamp"), pole = partTransform(lamp,lamp.parts[0]).position;
    const side = p => ((p[0]-a[0])*dz-(p[2]-a[2])*dx)/len;
    assert.ok(side(pole) > 2.8 && side(item("stop").position) > 2.8);
    close(lamp.position[1],at(5.35)[1]);
    assert.ok(side(lamps.find(l=>l.id===lamp.id).position)<side(pole)-1.8);
  }
});

test("local stop bars follow a grade station inside the stripe", () => {
  const result = generateBayRoad({...street,guide:[[0,0,0],[0,.1,1.35],[0,.11,12]],controls:{start:{stop:true}}});
  const bar = result.objects.find(o=>o.id==="local-start-bar");
  assert.equal(bar.terrain.points.length,6);
  close(bar.position[1]+bar.size[1]*bar.terrain.points[2][1],.122);
  assert.equal(result.objects.filter(o=>!o.terrain).length,1);
});

test("the sector retains the editable fixtures without writing them into pavement or paint", () => {
  const ground = {positions:[-10,0,0,-10,0,30,10,0,0,10,0,30],indices:[0,1,2,2,1,3]};
  const section = {...street,source:"test",structure:"road",guide:[[0,.06,0],[0,.06,30]]};
  const plain = buildBaySector([section],ground);
  const lit = buildBaySector([{...section,controls:{end:{lamp:true}}}],ground);
  const marked = buildBaySector([{...section,controls:{end:both}}],ground);
  assert.deepEqual(plain.surface,marked.surface);
  assert.deepEqual(plain.paint,lit.paint);
  assert.notDeepEqual(plain.paint,marked.paint);
  assert.deepEqual(marked.inventory[0].fixtures.map(f=>f.piece),["regional-stop","harbor-lamp"]);
  assert.throws(()=>buildBaySector([{...section,structure:"span",controls:{end:both}}],ground),/at-grade/);
});

test("freeways, ramps and bridge profiles reject local street fixtures", () => {
  for (const profile of Object.keys(bayLaneProfiles).filter(k=>k!=="localStreet")) {
    const widths = guide.map(()=>1);
    assert.throws(()=>generateBayRoad({...street,profile,controls:{end:both},
      leftShoulders:widths,rightShoulders:widths}),/local street/);
  }
  for (const controls of [null,{middle:both},{end:{stop:1}},{start:{signal:true}}])
    assert.throws(()=>generateBayRoad({...street,controls}),/street|approach/);
  assert.throws(()=>generateBayRoad({...street,controls:{start:both},guide:[[0,0,0],[0,0,3]]}),/too short/);
});
