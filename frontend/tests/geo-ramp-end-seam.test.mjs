import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { guardrailRun } from "../src/worldBuilder/generation/harborPieces.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { syntheticRampMouth } from "../src/worldBuilder/roads/rampMouth.ts";
import { buildDrivingMap, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { screenTracks } from "../scripts/review-905.mjs";
import { rampEndSeam, rampJoinProfile, projectRampTurn } from "../scripts/ramp-end-seam.mjs";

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

// Synthetic 9% common climb. The branch may descend more steeply than
// the through motorway. Compare an abrupt grade change to a 12 m parabola.
function gradeTrial(movement,eased) {
  const mouth = syntheticRampMouth({movement,taperM:72,permitted:true,
    mainLevel:1,rampLevel:1,designHeightM:0,gradeAlongZ:.09});
  const links = mouth.network.links.slice(1);
  const arms = links.map(link => {
    const [x,y,z] = link.path.at(movement==="merge" ? 0 : -1);
    const fall = link.kind==="motorway" ? .09 : .12;
    const rows = Array.from({length:25},(_,d) => {
      const t = Math.min(12,d);
      const rise = eased ? .09*t-(.09+fall)*t*t/24-fall*(d-t) : -fall*d;
      return [-1,1].map(s=>[x+s*link.widthM/2,y+rise,z+d]);
    });
    if (movement==="merge") rows.reverse().forEach(row=>row.reverse());
    const arm = terrainPatch(link.id+"-outer",link.id,rows,"#45494a","terrain-grid","firm");
    arm.terrain.traffic = "one-way";
    return arm;
  });
  return {links,arms,pavement:mouth.pavement,navigation:mouth.navigation};
}

const car = {wheelbaseM:2.6,groundClearanceM:.10};
const truck = {wheelbaseM:6,groundClearanceM:.30};

test("a flush ramp join can fail breakover within the grade limits in both directions", t => {
  for (const movement of ["merge","diverge"]) for (const eased of [false,true]) {
    const {links,arms,pavement} = gradeTrial(movement,eased);
    const seam = rampEndSeam(pavement,arms,movement);
    assert.ok(seam.maxStepM<1e-5 && seam.maxPlanM<1e-5);
    for (const [i,link] of links.entries()) {
      const [low,high] = [car,truck].map(probe=>rampJoinProfile(link,arms[i],movement,probe));
      assert.ok(!low.steep && !high.steep);
      assert.equal(low.marginM>0,eased);
      assert.equal(high.marginM>0,eased || i===0);
      if (!eased) {
        assert.ok(Math.abs(low.crest.intrusionM-(i ? .1365 : .117))<.0001);
        assert.ok(Math.abs(high.crest.intrusionM-(i ? .315 : .270))<.0001);
      }
      t.diagnostic(JSON.stringify({movement,eased,kind:link.kind,
        carM:low.crest.intrusionM,truckM:high.crest.intrusionM}));
    }
  }
});

test("a missing or mismatched extension cannot certify axle clearance", () => {
  const {links,arms} = gradeTrial("diverge",true);
  const check = probe => rampJoinProfile(links[1],arms[1],"diverge",probe);
  assert.throws(()=>check({...car,wheelbaseM:25}),/Insufficient/);
  assert.throws(()=>check({...truck,groundClearanceM:NaN}),/probe/);
  assert.throws(()=>rampJoinProfile(links[0],arms[1],"diverge",car),/Detached/);
  const backwards = structuredClone(arms[1]);
  backwards.yaw = 180;
  backwards.position[2] -= 24;
  assert.throws(()=>rampJoinProfile(links[1],backwards,"diverge",car),/Reversed/);
  arms[1].position[1]+=.02;
  assert.throws(()=>check(car),/Detached/);
});

test("GPS height and collider identity across synthetic ramp grade breaks", async t => {
  await RAPIER.init();
  for (const movement of ["merge","diverge"]) for (const eased of [false,true]) {
    const {navigation,pavement,arms} = gradeTrial(movement,eased);
    const {lanes} = buildDrivingMap([...navigation,...arms]);
    const world = makeWorld({objects:[pavement,...arms]});
    const crossings = [];
    try {
      for (const lane of lanes) for (const n of lane.next) {
        const target = lanes[n];
        if (lane.road===target.road) continue;
        const outer = movement==="merge" ? lane : target;
        const arm = arms.find(item => item.id===outer.road);
        if (!arm) continue;
        const path = [lane.end,...laneTurn(lane,target)];
        const tracks = screenTracks(world,path,[pavement.id,arm.id]);
        assert.equal(tracks.missing,0);
        const fitted = projectRampTurn(pavement,arms,movement,arm.id,path);
        const adjusted = screenTracks(world,fitted,[pavement.id,arm.id]);
        assert.equal(adjusted.missing,0);
        assert.ok(adjusted.maxErrorM<.005,JSON.stringify(adjusted));
        assert.ok(fitted.some(p=>Math.abs(p.z-72)<1e-5 && Math.abs(p.y-6.48)<1e-5));
        assert.ok(tracks.maxErrorM <= (eased ? .010 : .223));
        assert.throws(()=>projectRampTurn(pavement,arms,movement,arm.id,
          path.map(p=>({...p,y:p.y+6}))),/different deck/);
        // Locate the GPS polyline at the exact terminal plane. The physical
        // seam is shared. Cast inside each adjoining piece to check ownership.
        const seamZ = 72;
        const index = path.findIndex((p,i) => i && (p.z-seamZ)*(path[i-1].z-seamZ)<=0);
        assert.ok(index>0);
        const a=path[index-1], b=path[index], f=(seamZ-a.z)/(b.z-a.z);
        const x=a.x+f*(b.x-a.x), y=a.y+f*(b.y-a.y);
        const seamY = .09*seamZ;
        for (const side of [-1,1]) {
          const ray = new RAPIER.Ray({x,y:seamY+1,z:seamZ+side*.001},{x:0,y:-1,z:0});
          const hit = world.castRay(ray,2,true);
          assert.equal(hit?.collider.parent().userData.id,side<0 ? pavement.id : arm.id);
          assert.ok(Math.abs(hit.toi-1)<.0002);
        }
        crossings.push({arm:arm.id,seamErrorM:y-seamY,maxTrackErrorM:tracks.maxErrorM,fittedM:adjusted.maxErrorM});
      }
      assert.equal(new Set(crossings.map(c=>c.arm)).size,2);
      t.diagnostic(JSON.stringify({movement,eased,crossings}));
    } finally {
      world.free();
    }
  }
});
