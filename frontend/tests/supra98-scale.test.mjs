import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import definitions from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import { stagingModelScale, sourceHubHeight } from "../src/vehicles/stagingModelScale.ts";
import { seatSupra98Hub, supra98Ground } from "../src/vehicles/tools/factoryWheelFit.ts";
import { profile, shift, zero } from "../src/vehicles/tuning/geometry.ts";
import { suspensionRig } from "../src/game/preview/suspensionRig.ts";

const id = "stage-supra-1998", car = definitions.find(row => row.id === id);
const near = (a,b,epsilon=1e-6) => assert.ok(Math.abs(a-b)<epsilon, `${a} != ${b}`);

test("A80 physical registration is isolated, preserves authored wheel centers, and matches the measured family scale", () => {
  const scale = stagingModelScale(id);
  assert.equal(scale, 1.25);
  for (const row of definitions) if (row.id !== id) assert.equal(stagingModelScale(row.id), 1);
  assert.equal(stagingModelScale("supra"),1);
  assert.equal(stagingModelScale("review-supra-jza80-varis"),1);
  assert.equal(car.mass,1510);
  assert.equal(car.maxSpeed,46);
  assert.deepEqual(car.dimensions,[1.9725125,1.2676,4.52685]);
  near(car.frontAxle-car.rearAxle,2.56192625);
  near(car.wheelRadius,.25153*scale);
  near(car.clearance,.12*scale);
  for (const w of car.wheels) {
    const center = new Vector3().fromArray(w.center);
    near(center.z*scale,w.steers?car.frontAxle:car.rearAxle);
    near(center.y,.231226);
  }
});

test("world suspension samples remain physical while source pivots, shell and lamps share one transform", () => {
  const scale = stagingModelScale(id);
  const bodyOrigin=car.originY+supra98Ground*scale;
  const registration=new Group();registration.scale.setScalar(scale);
  registration.position.y=-bodyOrigin;
  const shell = new Group(), steering = new Group(), lamps = new Group();
  registration.add(shell,steering,lamps);
  const radius=car.wheelRadius/scale;
  const material=new MeshBasicMaterial();
  for (const w of car.wheels) {
    const hub=new Group(), c=new Vector3().fromArray(w.center);
    seatSupra98Hub(c);hub.position.copy(c);
    const tire=new Mesh(new BoxGeometry(.19956,2*radius,2*radius),material);
    hub.add(tire);steering.add(hub);
    for (const travel of [-.08,0,.06]) {
      const sampleY=car.wheelRadius-car.originY+travel;
      hub.position.y=sourceHubHeight(sampleY,bodyOrigin,scale);
      registration.updateMatrixWorld(true);
      near(hub.getWorldPosition(new Vector3()).y,sampleY);
      near(new Box3().setFromObject(tire,true).min.y,-car.originY+travel,1e-6);
      near(hub.getWorldPosition(new Vector3()).z,w.center[2]*scale);
    }
  }
  const marker=new Group();marker.position.set(.421,.477,1.705);lamps.add(marker);
  registration.updateMatrixWorld(true);
  const world=marker.getWorldPosition(new Vector3());
  near(world.x,.421*scale); near(world.z,1.705*scale);near(world.y,.477*scale-bodyOrigin);
});

test("physical tuner offsets and showroom travel convert back to source-local coordinates", () => {
  const scale=stagingModelScale(id),p=profile(id);
  near(p.width,profile("supra-1998").width*scale);
  near(p.front.width,198*scale);
  const tune={...zero,front:{...zero.front,travel:40,offset:25,width:20}};
  const d=shift(id,tune,"front",1);
  near(d.z*scale,.04);near(d.x*scale,.025);near(d.width,1+20/(198*scale));
  const model=new Group();
  for (const w of car.wheels) {
    const corner=(w.steers?"F":"R")+(w.left?"L":"R");
    const hub=new Group();hub.name="WHEEL_"+corner;hub.position.fromArray(w.center);
    hub.add(new Mesh(new BoxGeometry(.2,.5,.5),new MeshBasicMaterial()));
    model.add(hub);
  }
  const rig=suspensionRig(model,undefined,scale);
  assert.ok(rig);rig.set({front:40,rear:40,lean:0});rig.step(0,true);
  near(model.matrix.elements[13]*scale,.04);
  rig.reset();near(model.matrix.elements[13],0);
});

// The private source is never committed. Run this exact check against the
// independently verified local asset when present; hosted fixtures above
// remain active even without access to licensed vehicle model bytes.
test("exact A80 donor bounds and all four authored wheel assemblies register in world metres", {skip: !process.env.SUPRA_PRIVATE_GLB}, async () => {
  const {readFile}=await import("node:fs/promises");
  const {createHash}=await import("node:crypto");
  const {Matrix4,PropertyBinding}=await import("three");
  const {loadVehicleGeometry}=await import("../scripts/load-vehicle-geometry.mjs");
  const bytes=await readFile(process.env.SUPRA_PRIVATE_GLB);
  assert.equal(bytes.length,1373856);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),"a59e0eb30c9025ad59bb9f4ae6cbe0208212437e724420daf63951e63407dff6");
  const {scene}=await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  const sourceSize=new Box3().setFromObject(scene,true).getSize(new Vector3());
  const scale=stagingModelScale(id);
  for (const [i,axis] of ["x","y","z"].entries()) near(sourceSize[axis]*scale,car.dimensions[i],.001);
  const registration=new Group(),steering=new Group();
  registration.scale.setScalar(scale);
  const origin=car.originY+supra98Ground*scale;
  registration.position.y=-origin;
  // Mount using the same source-space carrier geometry as the driving rig,
  // not a replacement tire or a new model file.
  for(const w of car.wheels) {
    const mesh=scene.getObjectByName(w.name)??scene.getObjectByName(PropertyBinding.sanitizeNodeName(w.name));
    assert.ok(mesh,w.name);
    const c=new Vector3().fromArray(w.center);
    const matrix=new Matrix4().makeTranslation(-c.x,-c.y,-c.z).multiply(mesh.matrixWorld);
    const pivot=new Group(),spin=new Group();
    pivot.position.copy(c);seatSupra98Hub(pivot.position);
    steering.add(pivot);pivot.add(spin);spin.add(mesh);
    mesh.matrixAutoUpdate=false;mesh.matrix.copy(matrix);
    pivot.position.y=sourceHubHeight(car.wheelRadius-car.originY,origin,scale);
  }
  registration.add(scene,steering);registration.updateMatrixWorld(true);
  for(const hub of steering.children) {
    const bounds=new Box3().setFromObject(hub,true);
    near(bounds.min.y,-car.originY,.002);
    near(bounds.max.y-bounds.min.y,2*car.wheelRadius,.002);
  }
});
