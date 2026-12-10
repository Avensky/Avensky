import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { screenTracks } from "../scripts/review-905.mjs";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { projectMappedRampTurn, reviewRampPassage } from "../scripts/ramp-gps-turn.mjs";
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
