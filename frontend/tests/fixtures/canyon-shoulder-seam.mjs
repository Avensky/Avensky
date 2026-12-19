// Cross the shared edge from each Canyon T approach shoulder onto its adjacent lane.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./threeCityCollisionWorld.mjs";

const cwd = process.argv[2];
assert.ok(cwd, "supply the #547 checkout");
const git = (...args) => execFileSync("git", args, {cwd, encoding:"utf8"}).trim();
const target = git("rev-parse","HEAD");
assert.equal(target,"f969b9dd9caec099497811adb15435b356910dcd");
git("diff","--quiet","HEAD","--","frontend/src","packages","frontend/tests/fixtures","avenlab-server/src/assets");
const bytes = execFileSync(process.execPath,["frontend/tests/fixtures/junctionBlock.mjs"],{cwd});
const layoutSha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(layoutSha256,"4b148f9371b1d8062c8401e473ee44dfaa2d96f058005a43e64d22d86304a309");
const {objects} = JSON.parse(bytes);
const shoulders = objects.filter(o => o.name === "Approach shoulder");
const lanes = objects.filter(o => ["Yield entry 1","Exit 1"].includes(o.name));
assert.equal(shoulders.length,6);
assert.equal(lanes.length,6);
await RAPIER.init();

function sweep(lift) {
  const world = makeWorld({objects:[...lanes,...shoulders.map(o => ({
    ...o, position:[o.position[0],o.position[1]+lift,o.position[2]],
  }))]});
  function sample(x,z) {
    const hit = world.castRay(new RAPIER.Ray({x,y:5,z},{x:0,y:-1,z:0}),2,true);
    assert.ok(hit, "missing support at "+JSON.stringify({x,z}));
    return {height:5-hit.toi, object:hit.collider.parent().userData};
  }
  try {
    return shoulders.map(o => {
      assert.equal(o.yaw,0); // World-aligned saved mesh coordinates on this pinned block.
      assert.equal(o.terrain.columns,2);
      const pts=o.terrain.points.map(p=>p.map((v,i)=>o.position[i]+v*o.size[i]));
      let pairs=0, maxStepM=0;
      const adjacent=new Set();
      for(let i=0;i+3<pts.length;i+=2) {
        for(const t of [.25,.5,.75]) {
          // Column 1 meets the lane. Sample towards and away from column 0.
          const along=(col,axis)=>pts[i+col][axis]*(1-t)+pts[i+col+2][axis]*t;
          const x=along(1,0), z=along(1,2);
          const dx=along(0,0)-x, dz=along(0,2)-z;
          const span=Math.hypot(dx,dz);
          assert.ok(span>0);
          const fraction=Math.min(.25,.01/span);
          const shoulder=sample(x+fraction*dx,z+fraction*dz);
          const lane=sample(x-fraction*dx,z-fraction*dz);
          assert.equal(shoulder.object.id,o.id);
          assert.ok(lanes.some(item=>item.id===lane.object.id));
          adjacent.add(lane.object.id);
          maxStepM=Math.max(maxStepM,Math.abs(shoulder.height-lane.height));
          pairs++;
        }
      }
      assert.equal(adjacent.size,1);
      assert.ok(pairs>0);
      return {shoulder:o.id,lane:[...adjacent][0],pairs,maxStepM};
    });
  } finally { world.free(); }
}
const seams=sweep(0);
console.log(JSON.stringify({target,layoutSha256,seams},null,2));
assert.ok(seams.every(s=>s.maxStepM<=.005),"5 mm lateral step exceeded");
assert.equal(new Set(seams.map(s=>s.lane)).size,6);
assert.ok(sweep(.02).every(s=>s.maxStepM>.005),"raised shoulder control escaped detection");
