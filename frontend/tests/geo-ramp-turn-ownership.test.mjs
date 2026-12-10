import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { syntheticRampMouth } from "../src/worldBuilder/roads/rampMouth.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { projectOpenRampTurn } from "../scripts/ramp-end-seam.mjs";

// Synthetic coincident plans. Heights and level labels are independent.
function trial(movement, level, designHeightM) {
  const merge = movement === "merge";
  const {network,pavement} = syntheticRampMouth({movement,mainLevel:level,rampLevel:level,
    gradeAlongZ:.04,designHeightM,taperM:72,permitted:true});
  const continuations = network.links.slice(1).map(link => {
    const [x,y,z] = link.path.at(merge ? 0 : -1);
    const rows = [0,24].map(d => [-1,1].map(s => [x+s*link.widthM/2,y-.04*d,z+d]));
    if (merge) rows.reverse().forEach(row=>row.reverse());
    const arm = terrainPatch("outside-"+link.id,link.id,rows,"#45494a","terrain-grid","firm");
    arm.terrain.traffic = "one-way";
    const [from,to] = merge ? [arm.id,link.id] : [link.id,arm.id];
    const path = [-1,1].map(d=>({x,y:y-.04,z:z+d}));
    if (merge) path.reverse();
    return {link,arm,request:{from,to,level,closed:new Set()},path};
  });
  return {pavement,continuations};
}

for (const movement of ["merge","diverge"]) {
  test(movement+" selects the requested apron and arm even with reversed deck order", () => {
    const decks = [trial(movement,0,0),trial(movement,1,6)];
    for (const deck of decks) for (const {link,arm,request,path} of deck.continuations) {
      const result = projectOpenRampTurn(decks,request,path);
      const owners = [deck.pavement.id,arm.id];
      if (movement==="merge") owners.reverse();
      assert.deepEqual(result.colliderIds,owners);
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
