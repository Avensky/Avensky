import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { guardrailRun } from "../src/worldBuilder/generation/harborPieces.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { syntheticRampMouth } from "../src/worldBuilder/roads/rampMouth.ts";
import { buildDrivingMap, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { screenTracks } from "../scripts/review-905.mjs";
import { rampEndSeam } from "../scripts/ramp-end-seam.mjs";

function trial(movement, taperM, gapM = 0) {
  const mouth = syntheticRampMouth({movement,taperM,permitted:true,
    mainLevel:1,rampLevel:1,designHeightM:0,gradeAlongZ:.04});
  const merge = movement === "merge";
  const arms = mouth.network.links.slice(1).map(link => {
    const [x,y,z] = link.path.at(merge ? 0 : -1);
    const rows = [gapM,24].map(d => [-1,1].map(s => [x+s*link.widthM/2,y+.04*d,z+d]));
    if (merge) rows.reverse().forEach(r => r.reverse());
    const arm = terrainPatch(link.id+"-outer",link.id,rows,"#45494a","terrain-grid","firm");
    arm.terrain.traffic = "one-way";
    return arm;
  });
  return {...mouth,arms};
}

test("synthetic wide-end joins check actual edges even when GPS and sampled tracks pass", async t => {
  await RAPIER.init();
  for (const movement of ["merge","diverge"]) for (const taperM of [36,72]) {
    for (const gapM of [0,.02]) {
      const {navigation,pavement,arms,rails} = trial(movement,taperM,gapM);
      const seam = rampEndSeam(pavement,arms,movement);
      assert.ok(Math.abs(seam.maxPlanM-gapM) < 1e-5);
      assert.ok(Math.abs(seam.maxStepM-.04*gapM) < 1e-5);
      const {lanes} = buildDrivingMap([...navigation,...arms,...rails]);
      const world = makeWorld({objects:[pavement,...arms,...rails]});
      let probes = 0, missing = 0;
      const joined = new Set();
      try {
        for (const lane of lanes) for (const next of lane.next) {
          const target = lanes[next], outer = movement === "merge" ? lane : target;
          const arm = arms.find(a => a.id === outer.road);
          if (!arm) continue;
          assert.equal(arm.id, (movement === "merge" ? target : lane).road+"-outer");
          joined.add(arm.id);
          const result = screenTracks(world,[lane.end,...laneTurn(lane,target)],[arm.id,pavement.id]);
          if (!gapM) assert.equal(result.missing,0);
          probes += result.probes;
          missing += result.missing;
          const ray = new RAPIER.Ray({x:arm.position[0],y:taperM*.04+1,z:taperM+.01},{x:0,y:-1,z:0});
          const hit = world.castRay(ray,2,true);
          assert.equal(hit?.collider.parent().userData.id,gapM ? undefined : arm.id);
        }
        assert.equal(joined.size,2);
        t.diagnostic(JSON.stringify({movement,taperM,gapM,probes,missing,...seam}));
      } finally {
        world.free();
      }
    }
  }
});

test("a rotated apron detects a step or a split at only the inside edge", () => {
  const {pavement,arms} = trial("merge",36);
  for (const item of [pavement,...arms]) {
    const [x,y,z] = item.position;
    item.position = [250+z,10+y,100-x];
    item.yaw = 90;
  }
  arms.reverse();
  arms[0].position[1] += .03;
  const raised = rampEndSeam(pavement,arms,"merge");
  assert.ok(raised.maxPlanM < 1e-5 && Math.abs(raised.maxStepM-.03)<1e-5);
  arms[0].position[1] -= .03;
  arms[0].terrain.points.at(-1)[0] += .01;
  assert.ok(rampEndSeam(pavement,arms,"merge").maxPlanM > .06);
  assert.throws(() => rampEndSeam(pavement,arms,"diverge"), /Reversed/);
  assert.throws(() => rampEndSeam(pavement,[arms[0],arms[0]],"merge"), /distinct/);
});

test("outer panels hand off to independent arm rails at the wide end", async () => {
  await RAPIER.init();
  for (const movement of ["merge","diverge"]) for (const taperM of [36,72]) {
    const {rails,arms} = trial(movement,taperM);
    arms.sort((a,b) => a.position[0]-b.position[0]);
    const extensions = arms.flatMap((arm,i) => {
      const x = arm.position[0] + (i ? 1 : -1)*(arm.size[0]/2-.2);
      return guardrailRun(arm.id+"-rail",x,taperM,x,taperM+24,(taperM+12)*.04,.96);
    });
    const world = makeWorld({objects:[...rails,...extensions]});
    try {
      for (const [i,arm] of arms.entries()) {
        const sign = i ? 1 : -1;
        for (const offset of [-.01,.01]) {
          const z = taperM+offset;
          const ray = new RAPIER.Ray({x:arm.position[0],y:z*.04+.7,z},{x:sign,y:0,z:0});
          const hit = world.castRay(ray,arm.size[0]/2,true);
          const id = hit?.collider.parent().userData.id;
          assert.ok(id && hit.toi > arm.size[0]/2-.4, "rail contact outside the shoulder edge band");
          if (offset > 0) assert.equal(id,arm.id+"-rail-1");
          else assert.ok(rails.some(r => r.id === id));
        }
      }
    } finally {
      world.free();
    }
  }
});
