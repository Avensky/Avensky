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
