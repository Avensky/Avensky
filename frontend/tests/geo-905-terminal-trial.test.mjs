import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { screenTracks } from "../scripts/review-905.mjs";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { sharedTrial } from "../scripts/905-shared-trial.mjs";
import { clearApproaches, matchTerminal, terminalTrial } from "../scripts/905-terminal-trial.mjs";

const built = binationalRoads();
const roads = built.objects.filter(o=>o.terrain?.traffic && o.id.includes("905"));
const w = roads.find(o=>o.id==="bi-sr905-west-0");
const e = roads.find(o=>o.id==="bi-sr905-0");

test("synthetic common terminal preserves the eight-turn comparison and includes both through directions", async () => {
  const before = structuredClone(roads);
  const prior = sharedTrial(built);
  const {trials,west,east,ramp} = await terminalTrial(built);
  assert.deepEqual(roads,before);
  const [baseline] = trials;
  assert.equal(baseline.name,"shared");
  for (const {ids,from,to,shared} of [...prior.runs,...prior.turns]) {
    const row = baseline.movements.find(m=>m.ids.join()===ids.join() && m.from.x===from.x && m.from.z===from.z);
    assert.deepEqual(row.to,to);
    assert.deepEqual(row.owners,shared.owners);
    assert.deepEqual(row.gaps,shared.gaps);
    assert.deepEqual(row.steps,shared.steps);
  }
  const through = baseline.movements.filter(m=>m.kind==="through");
  assert.deepEqual(through.map(m=>m.ids),[[west,east],[east,west]]);
  for (const side of ["west","east"]) {
    const trial = mode => trials.find(t=>t.name==="keep-"+side+"-"+mode);
    const exact = trial("exact"), packed = trial("packed"), anchored = trial("anchored");
    assert.ok(anchored.seamM<=packed.seamM && anchored.farM<=packed.farM);
    assert.ok(anchored.bytesDelta<=50);
    for (const t of [exact,anchored]) {
      assert.ok(t.seamM<1e-6 && t.farM<1e-6 && t.commonM2<.00001);
      assert.deepEqual(t.movements.map(m=>m.ids),baseline.movements.map(m=>m.ids));
      assert.equal(t.movements.reduce((n,m)=>n+m.rapier.probes,0),1926);
      for (const m of t.movements) {
        assert.ok(!m.owners.includes(ramp));
        assert.deepEqual(m.gaps,[]);
        assert.deepEqual(m.steps,[]);
        assert.equal(m.rapier.missing,0);
        const {center} = m.rapier;
        assert.equal(center.probes*2,m.rapier.probes);
        assert.equal(center.missing,0);
        assert.ok(center.maxErrorM<=(side==="west" ? .245 : .261));
        const sample = center.atWorstTrack;
        assert.ok(m.owners.includes(sample.centerOwner) && m.owners.includes(sample.trackOwner));
        const delta = Math.abs(sample.centerMinusGpsM+sample.trackMinusCenterM);
        assert.ok(Math.abs(delta-m.rapier.maxErrorM)<.0002);
        assert.equal(m.rapier.maxCoverM,0);
        assert.ok(m.rapier.maxErrorM<=(side==="west" ? .264 : .281));
      }
    }
  }
});

test("terminal matching refuses a different level, reversed row, incompatible width or disabled pavement", () => {
  for (const [change,pattern] of [
    [item=>item.position[1]+=4,/stacked/],
    [item=>item.terrain.points.splice(0,2,...item.terrain.points.slice(0,2).reverse()),/orientation/],
    [item=>{item.terrain.points[0][0]-=.001; item.terrain.points[1][0]+=.001;},/width/],
    [item=>item.solid=false,/pavement/],
  ]) {
    const copy = structuredClone(e);
    change(copy);
    assert.throws(()=>matchTerminal(w,copy,true,"anchored"),pattern);
  }
});

test("synthetic signed center and lateral offsets distinguish banking from a missing center", async () => {
  await RAPIER.init();
  const strip = (id,a,b,y) => terrainPatch(id,id,[0,10].map(z=>
    [a,b].map(x=>[x,y+.1*x,z])),"#444444","terrain-grid","firm");
  const points = [{x:0,y:0,z:1},{x:0,y:0,z:9}];
  const world = makeWorld({objects:[strip("bank",-2,2,-.2),strip("left",-2,-.1,.2),
    strip("right",.1,2,.2),strip("foreign",-2,2,.6)]});
  try {
    const bank = screenTracks(world,points,["bank"],{compareCenter:true});
    const {center,...tracks} = bank;
    assert.deepEqual(tracks,screenTracks(world,points,["bank"]));
    assert.equal(center.atWorstTrack.centerOwner,"bank");
    assert.equal(center.atWorstTrack.centerMinusGpsM,-.2);
    assert.equal(center.atWorstTrack.trackMinusCenterM,-.085);
    assert.equal(tracks.maxErrorM,.285);
    const split = screenTracks(world,points,["left","right"],{compareCenter:true});
    assert.equal(split.missing,0);
    assert.equal(split.center.missing,split.center.probes);
    assert.equal(split.center.atWorstTrack.centerOwner,null);
    assert.equal(split.center.atWorstTrack.centerMinusGpsM,null);
    assert.equal(split.center.atWorstTrack.trackMinusCenterM,null);
  } finally {
    world.free();
  }
});

test("both synthetic terminal alternatives expose I-5 steps outside the GPS turn", async ()=>{
  const {trials,ramp}=await terminalTrial(built);
  const anchored=trials.filter(t=>t.name.endsWith("-anchored"));
  assert.equal(anchored.length,2);
  for (const trial of anchored) {
    const turns=trial.movements.filter(m=>m.join);
    assert.equal(turns.length,4);
    assert.equal(new Set(turns.map(m=>m.ids.join())).size,4);
    assert.equal(clearApproaches(trial),false);
    for (const {join,ids,owners,steps} of turns) {
      assert.deepEqual(steps,[]);
      assert.ok(join.lengthM>160);
      assert.equal(join.steps.length,1);
      assert.equal(join.projected.clearance,null);
      assert.ok(join.gps.clearance.every(c=>c.marginM>0));
      const [step]=join.steps;
      assert.deepEqual([step.before.id,step.after.id],owners);
      assert.deepEqual([step.rapier.before.id,step.rapier.after.id],owners);
      assert.ok(Math.abs(step.rapier.deltaM-step.riseM)<.0003);
      const sign=ids[0]===ramp ? -1 : 1;
      assert.ok(sign*step.riseM>.01 && sign*step.riseM<.314);
      assert.ok(sign*join.projected.worstGrade>.024 && sign*join.projected.worstGrade<.025);
      assert.ok(sign*join.gps.worstGrade>0);
    }
  }
  assert.equal(clearApproaches(trials[0]),false);
});
