import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { trial } from "./fixtures/stackedRampMouth.mjs";
import { projectOpenRampTurn } from "../scripts/ramp-end-seam.mjs";

for (const movement of ["merge","diverge"]) {
  test(movement+" selects the requested apron and arm even with reversed deck order", () => {
    const decks = [trial(movement,0,0),trial(movement,1,6)];
    for (const deck of decks) for (const {link,arm,request,path} of deck.continuations) {
      const result = projectOpenRampTurn(decks,request,path);
      const owners = [deck.pavement.id,arm.id];
      if (movement==="merge") owners.reverse();
      assert.deepEqual(result.colliderIds,owners);
      assert.ok(result.tracks.intervals>0);
      assert.deepEqual(result.tracks.gaps,[]);
      assert.ok(result.points.some(p=>Math.abs(p.z-72)<1e-5 && Math.abs(p.y-path[0].y-.04)<1e-5));
      assert.deepEqual(projectOpenRampTurn(decks.toReversed(),request,path),result);
      assert.throws(()=>projectOpenRampTurn(decks,request,path.toReversed()),/Reversed/);
      assert.throws(()=>projectOpenRampTurn(decks,{...request,from:request.to,to:request.from},path),/directed/);
      for (const id of [link.id,arm.id,deck.pavement.id])
        assert.throws(()=>projectOpenRampTurn(decks,{...request,closed:new Set([id])},path),/Closed/);
    }
  });

  test(movement+" closing one branch cannot redirect it onto an open sibling or coincident level", () => {
    const low = trial(movement,0,0), high = trial(movement,1,0);
    const decks = [low,high];
    const [main,branch] = low.continuations;
    const upper = high.continuations[1];
    const closed = new Set([branch.link.id]);
    const run = ({request,path})=>projectOpenRampTurn(decks,{...request,closed},path);
    assert.throws(()=>run(branch),/Closed/);
    assert.ok(run(main).colliderIds.includes(low.pavement.id));
    assert.ok(run(upper).colliderIds.includes(high.pavement.id));
    assert.throws(()=>run({...upper,request:{...upper.request,level:0}}),/level/);
    assert.throws(()=>run({...upper,request:{...upper.request,to:branch.request.to}}),/directed/);
    closed.add(low.pavement.id);
    assert.throws(()=>run(main),/Closed/);
    assert.ok(run(upper).colliderIds.includes(high.pavement.id));
  });
}

test("ambiguous identities, swapped arm bindings and missing routing evidence fail closed", () => {
  const deck = trial("diverge",2,3);
  const [a,b] = deck.continuations;
  const {request,path} = a;
  assert.throws(()=>projectOpenRampTurn([deck,deck],request,path),/duplicate/);
  assert.throws(()=>projectOpenRampTurn([deck],{...request,level:undefined},path),/level/);
  assert.throws(()=>projectOpenRampTurn([deck],{...request,closed:undefined},path),/closure/);
  [a.arm,b.arm] = [b.arm,a.arm];
  assert.throws(()=>projectOpenRampTurn([deck],request,path),/bound link/);
});

test("each open projection hits its named owner on either side of a stacked join", async () => {
  await RAPIER.init();
  for (const movement of ["merge","diverge"]) {
    const decks = [trial(movement,1,0),trial(movement,2,6)];
    const objects = decks.flatMap(d => [d.pavement,...d.continuations.map(c=>c.arm)]);
    const world = makeWorld({objects});
    try {
      for (const deck of decks) for (const {request,path} of deck.continuations) {
        const other = decks.find(d=>d!==deck);
        const turn = projectOpenRampTurn(decks,{...request,closed:new Set([other.pavement.id])},path);
        for (const [i,owner] of turn.colliderIds.entries()) {
          const end = turn.points.at(i ? -1 : 0);
          // Probe on the selected level. A ray from above both decks could
          // never distinguish a valid lower continuation from a missing one.
          for (const distance of [.001,.25,.75]) {
            const point = {x:end.x, y:end.y+.04*(1-distance)+.5, z:72+Math.sign(end.z-72)*distance};
            const hit = world.castRay(new RAPIER.Ray(point,{x:0,y:-1,z:0}),1,true);
            assert.equal(hit?.collider.parent().userData.id,owner);
            assert.ok(Math.abs(hit.toi-.5)<1e-5);
          }
        }
      }
    } finally {
      world.free();
    }
  }
});

for (const movement of ["merge","diverge"]) {
  test(movement+" cannot borrow a sibling arm for the outside track after the apron", () => {
    const deck=trial(movement,1,6);
    const [main,sibling]=deck.continuations;
    // The center stays inside the main arm. One offset crosses onto the
    // flush sibling for precisely the metre beyond the common end row.
    const x=Math.sign(sibling.arm.position[0])*3;
    const shifted=main.path.map(p=>({...p,x}));
    const turn=projectOpenRampTurn([deck],main.request,shifted);
    const {gaps}=turn.tracks;
    assert.ok(gaps.length>0);
    assert.ok(Math.abs(gaps.reduce((sum,g)=>sum+g.lengthM,0)-1)<1e-6);
    for (const {from,to} of gaps) {
      assert.ok(Math.min(from.z,to.z)>=72-1e-6);
      assert.ok(Math.abs(from.x-sibling.arm.position[0])<sibling.arm.size[0]/2);
    }
    const closed=new Set([sibling.arm.id]);
    assert.deepEqual(projectOpenRampTurn([deck],{...main.request,closed},shifted),turn);
  });
}
