// Independent static clearance check on #547's exported synthetic Junction Block.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const target = "757324f71170facc411009dca5c4c5c20ecb01a6";
const digest = "0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9";
assert.ok(process.argv[2], "Supply the #547 target checkout");
const cwd = resolve(process.argv[2]);
assert.equal(execFileSync("git", ["rev-parse", "HEAD"], {cwd, encoding:"utf8"}).trim(), target);
const bytes = execFileSync(process.execPath, ["frontend/tests/fixtures/junctionBlock.mjs"], {cwd});
assert.equal(createHash("sha256").update(bytes).digest("hex"), digest);
await RAPIER.init();
const world = makeWorld(JSON.parse(bytes));
try {
  // Full box 4.2 m along X, 1.8 m across, 1.4 m tall. Its underside
  // sits 0.10 m above the known Y=4 pavement. No suspension is simulated.
  const shape = new RAPIER.Cuboid(2.1, .7, .9);
  const rotation = {x:0, y:0, z:0, w:1};
  function sweep(z, startX, endX) {
    const start = {x:startX, y:4.8, z};
    const travel = {x:endX-startX, y:0, z:0};
    // castShape alone need not report a penetrating initial pose.
    const collider = world.intersectionWithShape(start, rotation, shape)
      ?? world.castShape(start, rotation, travel, shape, 1, true)?.collider;
    return collider?.parent().userData.id ?? null;
  }
  const streetX = 100, aisleX = 116.36;
  const results = [];
  for (const [label,z,expected] of [
    ["lowered entrance",494,null],
    ["raised sidewalk control",504,"scene-street-access-2-1-5"],
  ]) {
    for (const [direction,from,to] of [["outbound",streetX,aisleX],["return",aisleX,streetX]]) {
      const collider = sweep(z,from,to);
      assert.equal(collider, expected, label + " " + direction);
      results.push({label,direction,z,fromX:from,toX:to,collider});
    }
  }
  // A clear overhead sweep can also cross a hole. Check both tire lines
  // independently of the body, including the set of pavement owners.
  const supports = [];
  const intervals = Math.ceil((aisleX - streetX) / .05);
  for (const z of [493.2, 494.8]) {
    const surfaces = new Set();
    let maxHeightErrorM = 0;
    for (let i = 0; i <= intervals; i++) {
      const x = streetX + (aisleX - streetX) * i / intervals;
      const ray = new RAPIER.Ray({x,y:5,z},{x:0,y:-1,z:0});
      const hit = world.castRay(ray, 2, true);
      assert.ok(hit, "missing pavement at " + [x,z]);
      const error = Math.abs(5 - hit.toi - 4);
      assert.ok(error <= .005, "pavement height outside 5 mm at " + [x,z]);
      maxHeightErrorM = Math.max(maxHeightErrorM, error);
      surfaces.add(hit.collider.parent().userData.id);
    }
    assert.deepEqual([...surfaces], [1,5,4,6].map(id => "scene-street-access-2-1-" + id));
    supports.push({z, samples:intervals+1, maxHeightErrorM, surfaces:[...surfaces]});
  }
  console.log(JSON.stringify({target,layoutSha256:digest,results,supports},null,2));
} finally {
  world.free();
}
