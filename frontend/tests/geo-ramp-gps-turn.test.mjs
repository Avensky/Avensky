import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { screenTracks } from "../scripts/review-905.mjs";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { projectMappedRampTurn, reviewRampPassage } from "../scripts/ramp-gps-turn.mjs";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { reviewRampRun, reviewRampJoin } from "../scripts/ramp-end-seam.mjs";
import { trial } from "./fixtures/stackedRampMouth.mjs";

for (const movement of ["merge","diverge"]) {
  test(movement+" resolves both levels again after GPS closures change lane indices", async t => {
    await RAPIER.init();
    const lower = trial(movement,0,0), upper = trial(movement,1,6);
    const decks = [lower,upper];
    const objects = decks.flatMap(d => [...d.navigation,...d.continuations.map(c=>c.arm)]);
    const original = buildDrivingMap(objects);
    const world = makeWorld({objects:decks.flatMap(d=>[d.pavement,...d.continuations.map(c=>c.arm)])});
    t.after(()=>world.free());
    let probes = 0, maxErrorM = 0;
    const resolve = (c, map, closed) => projectMappedRampTurn(decks,{...c.request,closed},map);
    for (const deck of decks) for (const c of deck.continuations) {
      const {points,colliderIds} = resolve(c,original,new Set());
      assert.ok(colliderIds.includes(c.arm.id) && colliderIds.includes(deck.pavement.id));
      const trace = screenTracks(world,points,colliderIds);
      assert.equal(trace.missing,0,JSON.stringify(trace));
      assert.ok(trace.probes>0 && trace.maxErrorM<.005);
      probes += trace.probes;
      maxErrorM = Math.max(maxErrorM,trace.maxErrorM);
      assert.ok(points.some(p=>Math.abs(p.z-72)<1e-5 && Math.abs(p.y-c.path[0].y-.04)<1e-5));
    }
    t.diagnostic(JSON.stringify({movement,probes,maxErrorM}));
    const [main,branch] = lower.continuations;
    const high = upper.continuations[1];
    for (const id of [branch.link.id,branch.arm.id]) {
      const closed = new Set([id]);
      const rebuilt = buildDrivingMap(objects,closed);
      const index = map => map.lanes.findIndex(l=>l.road===high.request.from);
      assert.ok(index(rebuilt)>=0 && index(rebuilt)<index(original));
      assert.throws(()=>resolve(branch,original,closed),/Closed/);
      assert.throws(()=>resolve(branch,rebuilt,new Set()),/Unavailable/);
      for (const open of [main,...upper.continuations])
        assert.deepEqual(resolve(open,rebuilt,closed),resolve(open,original,new Set()));
    }
    const stale = structuredClone(original);
    const lane = stale.lanes.find(l=>l.road===main.request.from &&
      l.next.some(n=>stale.lanes[n].road===main.request.to));
    lane.next.push(...lane.next);
    assert.throws(()=>resolve(main,stale,new Set()),/Ambiguous/);
    lane.next=[];
    assert.throws(()=>resolve(main,stale,new Set()),/Unavailable/);
  });
}

for (const movement of ["merge","diverge"]) {
  test(movement+" distinguishes a surviving local turn from a closed or disconnected stem", () => {
    const lower = trial(movement,0,0), upper = trial(movement,1,6);
    const decks = [lower,upper];
    const objects = decks.flatMap(d => [...d.navigation,...d.continuations.map(c=>c.arm)]);
    const original = buildDrivingMap(objects);
    const closed = new Set([lower.common.id]);
    const rebuilt = buildDrivingMap(objects,closed);
    for (const deck of decks) for (const {request,link,arm} of deck.continuations) {
      const passage = reviewRampPassage(decks,request,original);
      const expected = [deck.common.id,link.id,arm.id];
      if (movement==="merge") expected.reverse();
      assert.deepEqual(passage.roads,expected);
      assert.equal(passage.lanes,link.path.length+1);
      assert.deepEqual(projectMappedRampTurn(decks,request,rebuilt),passage.turn);
      if (deck===lower) {
        assert.throws(()=>reviewRampPassage(decks,{...request,closed},original),/Unavailable/);
        assert.throws(()=>reviewRampPassage(decks,request,rebuilt),/terminal lane/);
      } else {
        assert.deepEqual(reviewRampPassage(decks,{...request,closed},rebuilt),passage);
      }
    }
    const broken = structuredClone(original);
    const stem = broken.lanes.findIndex(l=>l.road===lower.common.id);
    for (const lane of broken.lanes)
      lane.next = lane.road===lower.common.id ? [] : lane.next.filter(i=>i!==stem);
    for (const {request} of lower.continuations)
      assert.throws(()=>reviewRampPassage(decks,request,broken),/Disconnected/);
    lower.common = upper.common;
    assert.throws(()=>reviewRampPassage(decks,lower.continuations[0].request,original),/Unbound/);
  });
}

for (const movement of ["merge","diverge"]) {
  test(movement+" keeps both narrow-end steering arcs on their own stacked apron", async t => {
    await RAPIER.init();
    const lower=trial(movement,0,0), upper=trial(movement,1,6);
    const decks=[lower,upper];
    const objects=decks.flatMap(d=>[...d.navigation,...d.continuations.map(c=>c.arm)]);
    const map=buildDrivingMap(objects);
    const world=makeWorld({objects:decks.map(d=>d.pavement)});
    t.after(()=>world.free());
    let probes=0, maxErrorM=0;
    for (const deck of decks) for (const {request,link} of deck.continuations) {
      const {fork}=reviewRampPassage(decks,request,map);
      assert.deepEqual(fork.colliderIds,[deck.pavement.id]);
      assert.ok(fork.tracks.intervals>0);
      assert.deepEqual(fork.tracks.gaps,[]);
      const {points}=fork;
      const sign=movement==="merge" ? -1 : 1;
      assert.ok(sign*points[0].z<0 && sign*points.at(-1).z>0);
      assert.ok(points.some(p=>Math.abs(p.z)<1e-5 && Math.abs(p.y-6*request.level)<1e-5));
      const trace=screenTracks(world,points,fork.colliderIds);
      assert.equal(trace.missing,0,JSON.stringify(trace));
      assert.ok(trace.probes>0 && trace.maxErrorM<.005);
      probes+=trace.probes;
      maxErrorM=Math.max(maxErrorM,trace.maxErrorM);
      const sibling=deck.continuations.find(c=>c.link!==link);
      const closed=new Set([sibling.link.id]);
      assert.deepEqual(reviewRampPassage(decks,{...request,closed},buildDrivingMap(objects,closed)).fork,fork);
    }
    t.diagnostic(JSON.stringify({movement,probes,maxErrorM}));
    // The legal graph still points to the lower deck. Move only its
    // stem endpoint in GPS space and reject a projection six metres down.
    const stale=structuredClone(map);
    const stem=stale.lanes.find(l=>l.road===lower.common.id);
    stem[movement==="merge" ? "start" : "end"].y+=6;
    assert.throws(()=>reviewRampPassage(decks,lower.continuations[0].request,stale),/different deck/);
  });
}

test("another collider cannot hide missing tire support beside a valid fork centerline", async t => {
  await RAPIER.init();
  const deck=trial("diverge",0,0);
  const map=buildDrivingMap([...deck.navigation,...deck.continuations.map(c=>c.arm)]);
  const backup=structuredClone(deck.pavement);
  backup.id="unrelated-same-height";
  // Synthetic pinch at the fork leaves 40 cm on one side of the center.
  const apron=deck.pavement;
  apron.terrain.points[3][0]=(.4-apron.position[0])/apron.size[0];
  const world=makeWorld({objects:[backup,apron]});
  t.after(()=>world.free());
  const {request}=deck.continuations[0];
  const {fork}=reviewRampPassage([deck],request,map);
  const trace=screenTracks(world,fork.points,fork.colliderIds);
  assert.ok(trace.missing>0);
  assert.ok(fork.tracks.gaps.length>0);
  assert.equal(trace.otherSupport[backup.id],trace.missing);
  assert.equal(trace.unsupported,0);
  apron.terrain.points[3][0]=(-.4-apron.position[0])/apron.size[0];
  assert.throws(()=>reviewRampPassage([deck],request,map),/Unsupported turn interval/);
});

for (const movement of ["merge","diverge"]) {
  test(movement+" checks the entire selected passage without accepting same-road shortcuts", async t => {
    await RAPIER.init();
    const decks=[trial(movement,0,0),trial(movement,1,6)];
    const map=buildDrivingMap(decks.flatMap(d=>[...d.navigation,...d.continuations.map(c=>c.arm)]));
    const world=makeWorld({objects:decks.flatMap(d=>[d.pavement,...d.continuations.map(c=>c.arm)])});
    t.after(()=>world.free());
    let probes=0, maxErrorM=0, intervals=0;
    for (const deck of decks) for (const {request,arm,link} of deck.continuations) {
      const {runs,joins}=reviewRampPassage(decks,request,map);
      const owners=[deck.pavement.id,arm.id];
      if (movement==="merge") owners.reverse();
      assert.deepEqual(runs.map(r=>r.colliderIds),[[owners[0]],owners,[owners[1]]]);
      assert.deepEqual(joins.map(join=>join.colliderId),owners);
      for (const join of joins) {
        assert.equal(join.tracks.intervals,link.taperBeside ? 2 : 0);
        assert.deepEqual(join.tracks.gaps,[]);
      }
      for (const [i,run] of runs.entries()) {
        if (i) {
          const a=runs[i-1].points.at(-1), b=run.points[0];
          assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<1e-5);
        }
        assert.ok(run.tracks.intervals>0);
        assert.deepEqual(run.tracks.gaps,[]);
        intervals+=run.tracks.intervals;
        const trace=screenTracks(world,run.points,run.colliderIds);
        assert.equal(trace.missing,0,JSON.stringify(trace));
        assert.ok(trace.probes>0 && trace.maxErrorM<.005);
        probes+=trace.probes;
        maxErrorM=Math.max(maxErrorM,trace.maxErrorM);
      }
    }
    t.diagnostic(JSON.stringify({movement,probes,maxErrorM,intervals}));
    const {link,request}=decks[0].continuations[1];
    const ids=map.lanes.flatMap((l,i)=>l.road===link.id ? [i] : []);
    const stale=structuredClone(map);
    stale.lanes[ids[5]].start.y+=6;
    assert.throws(()=>reviewRampPassage(decks,request,stale),/outside its apron/);
    const raised=structuredClone(map);
    const terminal=raised.lanes.find(l=>l.road===decks[0].continuations[1].arm.id);
    terminal[movement==="merge" ? "start" : "end"].y+=6;
    assert.throws(()=>reviewRampPassage(decks,request,raised),/different deck/);
    const shortcut=structuredClone(map);
    shortcut.lanes[ids[0]].next.push(ids.at(-1));
    assert.throws(()=>reviewRampPassage(decks,request,shortcut),/Incomplete ramp lane sequence/);
  });
}

test("merge priority follows the current through lane on the same deck after closures", () => {
  const decks=[trial("merge",0,0),trial("merge",1,6)];
  const objects=decks.flatMap(d=>[...d.navigation,...d.continuations.map(c=>c.arm)]);
  const [main,ramp]=decks[0].continuations;
  const [highMain,highRamp]=decks[1].continuations;
  const original=buildDrivingMap(objects);
  const entry=(map,c)=>map.lanes.find(l=>l.road===c.link.id && l.yieldTo);
  const review=(map,c,closed=new Set())=>reviewRampPassage(decks,{...c.request,closed},map);
  const prior=entry(original,highRamp).yieldTo;
  for (const id of [main.link.id,main.arm.id,ramp.link.id]) {
    const closed=new Set([id]), map=buildDrivingMap(objects,closed);
    const expected=id===main.link.id ? [] : [main.link.id];
    if (id!==ramp.link.id) assert.deepEqual(review(map,ramp,closed).yieldTo,expected);
    assert.deepEqual(review(map,highRamp,closed).yieldTo,[highMain.link.id]);
    assert.notDeepEqual(entry(map,highRamp).yieldTo,prior);
    entry(map,highRamp).yieldTo=prior;
    assert.throws(()=>review(map,highRamp,closed),/priority/);
  }
  assert.throws(()=>review(original,ramp,new Set([main.link.id])),/priority/);
  const [lower]=entry(original,ramp).yieldTo;
  for (const wrong of [[],Array(1),[lower,lower],prior,[-1]]) {
    const stale=structuredClone(original);
    entry(stale,ramp).yieldTo=wrong;
    assert.throws(()=>review(stale,ramp),/priority/);
  }
  original.lanes[lower].next=[];
  assert.throws(()=>review(original,ramp),/priority/);
});

test("a diverging stem cannot yield to a branch as if it were a merge", () => {
  const deck=trial("diverge",0,0);
  const map=buildDrivingMap([...deck.navigation,...deck.continuations.map(c=>c.arm)]);
  const stem=map.lanes.find(l=>l.road===deck.common.id);
  stem.yieldTo=[stem.next[0]];
  assert.throws(()=>reviewRampPassage([deck],deck.continuations[1].request,map),/priority/);
});

test("fork review locates an edge notch between successful quarter-metre probes", async t => {
  await RAPIER.init();
  const deck=trial("diverge",0,0), apron=deck.pavement;
  const map=buildDrivingMap([...deck.navigation,...deck.continuations.map(c=>c.arm)]);
  // Move only the right edge vertex. The tilted row meets the centerline
  // before the notch. Keep the vertex on the synthetic four-percent grade.
  apron.terrain.points[3]=[.849,.004,.1].map((v,i)=>(v-apron.position[i])/apron.size[i]);
  const {fork}=reviewRampPassage([deck],deck.continuations[0].request,map);
  const world=makeWorld({objects:[apron]});
  t.after(()=>world.free());
  const trace=screenTracks(world,fork.points,fork.colliderIds);
  assert.equal(trace.missing,0,JSON.stringify(trace));
  const {gaps}=fork.tracks;
  assert.equal(gaps.length,1);
  assert.equal(gaps[0].lateral,-.85);
  assert.ok(Math.abs(gaps[0].lengthM - .001*30/(3.275-.849))<1e-6);
  assert.ok(gaps[0].from.z<.1 && gaps[0].to.z>.1);
  t.diagnostic(JSON.stringify({probes:trace.probes,gaps}));
});

test("a synthetic notch between runs is invisible to both separate track reviews",()=>{
  // The outer offset sweeps from (0,-.85) to (.85,0) at this right angle.
  const xs=[-2,0,.425,.85,2];
  const pavement=terrainPatch("shared","Corner",[
    xs.map(x=>[x,0,x===.425 ? -.2 : -1]), xs.map(x=>[x,0,2])
  ],"#45494a","terrain-grid","firm");
  const point=(x,z)=>({x,y:0,z});
  const incoming=reviewRampRun([pavement],[point(-1,0),point(0,0)]);
  const outgoing=reviewRampRun([pavement],[point(0,0),point(0,1)]);
  assert.deepEqual(incoming.tracks.gaps,[]);
  assert.deepEqual(outgoing.tracks.gaps,[]);
  const join=reviewRampJoin(pavement,incoming,outgoing);
  assert.equal(join.tracks.gaps.length,1);
  const [gap]=join.tracks.gaps;
  assert.equal(gap.lateral,-.85);
  // Intersect z=x-.85 with each sloping side of the notch.
  const left=.15/(.8/.425-1), right=1.45/(1+.8/.425);
  assert.ok(Math.abs(gap.lengthM-Math.SQRT2*(right-left))<1e-6);
  const reverse=run=>({...run,points:run.points.toReversed()});
  const back=reviewRampJoin(pavement,reverse(outgoing),reverse(incoming));
  assert.equal(back.tracks.gaps.length,1);
  assert.equal(back.tracks.gaps[0].lateral,.85);
  assert.ok(Math.abs(back.tracks.gaps[0].lengthM-gap.lengthM)<1e-6);
  assert.throws(()=>reviewRampJoin({...pavement,id:"sibling"},incoming,outgoing),/owner/);
  outgoing.points[0].y=6;
  assert.throws(()=>reviewRampJoin(pavement,incoming,outgoing),/disconnected/i);
});
