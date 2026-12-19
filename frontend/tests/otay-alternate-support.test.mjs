import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {wheelTracks} from "./fixtures/brz-wheel-tracks.mjs";

await RAPIER.init();

test("a missed pavement ray can still land on an authored box", () => {
  const ribbons = new RAPIER.World({x:0,y:0,z:0});
  const solids = new RAPIER.World({x:0,y:0,z:0});
  try {
    // An independent box under only the left wheel lines, top at GPS height.
    const box = solids.createCollider(RAPIER.ColliderDesc.cuboid(.2,.25,5)
      .setTranslation(-.85,-.25,0));
    solids.step();
    const counts = {};
    const tracks = wheelTracks([{x:0,y:0,z:0},{x:0,y:0,z:1}],ribbons,ribbons,.25,(wheel,ray) => {
      const hit = solids.castRay(ray,60,true);
      if (hit) {
        assert.equal(hit.collider.handle,box.handle);
        assert.ok(Math.abs(hit.toi-3) < .00001);
        counts[wheel] = (counts[wheel] ?? 0)+1;
      }
    });
    assert.deepEqual(counts,{FL:5,RL:5});
    assert.ok(Object.values(tracks).every(track => track.missingPavement === 5));
  } finally {
    solids.free();
    ribbons.free();
  }
});

test("four wheel rays share a pose index but a chord boundary has two poses", () => {
  const empty = new RAPIER.World({x:0,y:0,z:0});
  const poses = new Map();
  try {
    wheelTracks([{x:0,y:0,z:0},{x:0,y:0,z:1},{x:1,y:0,z:1}],empty,empty,.5,
      (wheel,ray,sample,stationM) => {
        const pose = poses.get(sample) ?? {stationM,wheels:{}};
        assert.equal(pose.stationM,stationM);
        pose.wheels[wheel] = ray.origin;
        poses.set(sample,pose);
      });
    assert.deepEqual([...poses.values()].map(p=>p.stationM),[0,.5,1,1,1.5,2]);
    for (const pose of poses.values()) assert.deepEqual(Object.keys(pose.wheels),["FL","FR","RL","RR"]);
    assert.notDeepEqual(poses.get(3).wheels.FL,poses.get(4).wheels.FL);
  } finally { empty.free(); }
});

test("lateral offset moves all four rays to driver right at each incident heading", () => {
  const empty = new RAPIER.World({x:0,y:0,z:0});
  try {
    const sample = offset => {
      const poses = [];
      wheelTracks([{x:0,y:0,z:0},{x:0,y:0,z:1},{x:1,y:0,z:1}],empty,empty,1,
        (wheel,ray,index) => poses.push({wheel,index,...ray.origin}),offset);
      return poses;
    };
    const center = sample(0);
    for (const offset of [-0.25, 0.25]) {
      sample(offset).forEach(({wheel,index,x,y,z}, i) => {
        const before = center[i];
        assert.equal(wheel,before.wheel);
        assert.equal(index,before.index);
        assert.equal(y,before.y);
        assert.ok(Math.abs(x-before.x-(index<=2 ? offset : 0)) < 1e-6);
        assert.ok(Math.abs(z-before.z-(index<=2 ? 0 : -offset)) < 1e-6);
      });
    }
  } finally { empty.free(); }
});
