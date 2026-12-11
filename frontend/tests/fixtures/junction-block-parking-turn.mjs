// Offline clearance of the #547 entrance-to-N1 maneuver, including between poses.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const target="a447b04c39ad7057e4bd6ed9a7a4257c0c83a2b7";
assert.ok(process.argv[2],"Supply the #547 checkout");
const cwd=resolve(process.argv[2]);
const git=(...args)=>execFileSync("git",args,{cwd,encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"),target);
git("diff","--quiet","HEAD","--","frontend/src","frontend/tests/fixtures","packages");
const bytes=execFileSync(process.execPath,["frontend/tests/fixtures/junctionBlock.mjs"],{cwd});
const layoutSha256=createHash("sha256").update(bytes).digest("hex");
assert.equal(layoutSha256,"0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9");
const layout=JSON.parse(bytes);
const bay=layout.objects.find(o=>o.id==="scene-street-access-2-1-7");
const poses=JSON.parse(execFileSync(process.execPath,["--input-type=module","-e",`
  import {junctionBlockParkingApproach} from "./frontend/tests/fixtures/junctionBlock.mjs";
  console.log(JSON.stringify(junctionBlockParkingApproach(JSON.parse(process.argv[1]))));
`,JSON.stringify(bay)],{cwd}));
assert.equal(poses.length,63);
assert.deepEqual(poses[0],[103,494,0]);
assert.deepEqual(poses.at(-1),[bay.position[0],bay.position[2],Math.PI/2]);

await RAPIER.init();
const world=makeWorld(layout);
function sweep(path) {
  for (let i=1;i<path.length;i++) {
    const [x,z,a]=path[i-1], [endX,endZ,b]=path[i];
    const angle=(a+b)/2, turn=Math.abs(b-a);
    const chord=Math.hypot(endX-x,endZ-z);
    // Enclose the rotating rectangle at the midpoint heading for the entire
    // interval. Include both corner displacement and circular arc sagitta.
    const pad=2*Math.hypot(2.2,.9)*Math.sin(turn/4)+chord*Math.tan(turn/4)/2;
    const shape=new RAPIER.Cuboid(2.2+pad,.65,.9+pad);
    const rotation={x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)};
    const origin={x,y:4.8,z};
    const hit=world.intersectionWithShape(origin,rotation,shape) ??
      world.castShape(origin,rotation,{x:endX-x,y:0,z:endZ-z},shape,1,true)?.collider;
    if (hit) return hit.handle;
  }
  return null;
}

try {
  const paths=[poses,poses.toReversed()];
  for (const path of paths) assert.equal(sweep(path),null,"obstruction on saved maneuver");
  // Disposable overhead bar at the bay. Its underside moves from 1 cm below
  // the envelope's roof to 1 cm above; pavement is unchanged.
  const bar=world.createCollider(RAPIER.ColliderDesc.cuboid(.5,.1,.1)
    .setTranslation(bay.position[0],5.54,bay.position[2]));
  world.step();
  for (const path of paths) assert.equal(sweep(path),bar.handle,"missed low bar");
  bar.setTranslation({x:bay.position[0],y:5.56,z:bay.position[2]});
  world.step();
  for (const path of paths) assert.equal(sweep(path),null,"raised bar obstructed clearance");
  console.log(JSON.stringify({target,layoutSha256,intervalsEachDirection:poses.length-1,
    entry:"clear",reverse:"clear",barUndersideGameY:[5.44,5.46],barResults:["hit","clear"]}));
} finally {world.free();}
