import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import definitions from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import { Box3, Group, Matrix4, PropertyBinding, Quaternion, Vector3 } from "three";
import { fitEnforcerSnapshot, fitInterceptorSnapshot, fitMovingHub, fitTimecarSnapshot, seatSupra98Hub, supra98Ground } from "../src/vehicles/tools/factoryWheelFit.ts";
import { fitWheelWells, socketBodyRise } from "../src/vehicles/tools/wheelWell.ts";
import { alignTatra, fitSingleWheel, tireProfile } from "../scripts/garage-wheel-alignment.mjs";
import { roadModels } from "../scripts/garage-parts.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { prepareWorkshopHubs, workshopWheelFit } from "../src/vehicles/tools/workshopHubs.ts";
import { extractWheelAssembly, applyBackendWheelPose } from "../src/vehicles/tools/vehicleVisualRig.ts";
import { applyGarageRims, supportsGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import {canFitWheels, wheelWidthRange, tireWidthLimit, initialWheels, editWheels} from "../src/game/heroes/wheelStudio.ts";
import { RIM_STYLES } from "../src/vehicles/cosmetics/garageStyles.ts";

// Independently measure the center of each side of the actual tire. Sample
// the furthest projected point in evenly spaced directions. The first Fourier
// component gives the center offset, cancelling symmetric tread detail.
// Opposite axial slopes expose camber errors even when the midpoint is exact.
function tireError(hub, spin, axis, wholeWheel = false) {
  const inverse = hub.matrixWorld.clone().invert();
  const points = [];
  spin.traverse(part => {
    if (!part.isMesh) return;
    assert.doesNotMatch(part.material.name, /call?iper|^cal_m$/i);
    if (!wholeWheel && !/tyre|tire|^wheel\.0$|Wheel1A/i.test(part.material.name)) return;
    // The Fortuner has a separate asymmetric raised sidewall decoration.
    if (part.material.name === "fortuner_tire_side") return;
    const transform = new Matrix4().multiplyMatrices(inverse, part.matrixWorld);
    const positions = part.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++)
      points.push(new Vector3().fromBufferAttribute(positions, i).applyMatrix4(transform));
  });
  assert.ok(points.length > 0, "missing tire");
  // Keep both samples on the shoulder when the hub hardware sticks out.
  const limit = wholeWheel ? .5 : 1;
  return Math.max(...[-limit, 0, limit].map(slope => {
    const { y, z } = tireProfile(points, axis, slope);
    return Math.hypot(y, z);
  }));
}

test("single-wheel fit removes mirrored camber, toe and eccentricity without tilting the hub", async () => {
  for (const side of [-1, 1]) {
    const axis = new Vector3(1, 0, 0);
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, .3, 1).normalize(), side * .11);
    const offset = new Vector3(.012, -.006, side * .002);
    const points = [];
    for (let i = 0; i < 192; i++) {
      const a = i * Math.PI / 96;
      for (const x of [-.1, .1])
        points.push(new Vector3(x, .53 * Math.cos(a), .53 * Math.sin(a)).applyQuaternion(tilt).add(offset));
    }
    points.push(new Vector3(side * .19, 0, 0).applyQuaternion(tilt).add(offset));
    const fit = fitSingleWheel(points, .537);
    const rotation = new Quaternion().fromArray(fit.rotation);
    assert.ok(axis.clone().applyQuaternion(tilt).applyQuaternion(rotation).distanceTo(axis) < 1e-6);
    const translation = new Vector3(...fit.translation), scale = new Vector3(...fit.scale);
    for (const p of points.slice(0, -1)) {
      const q = p.clone().applyQuaternion(rotation).multiply(scale).add(translation);
      assert.ok(Math.abs(Math.hypot(q.y, q.z) - .537) < 1e-6);
      assert.ok(Math.abs(Math.abs(q.x) - .1 * .537 / .53) < 1e-6);
    }
  }
  await assert.rejects(alignTatra(Buffer.from("unknown revision")), /original Tatra/);
});

const tatraFile = process.env.AVENSKY_TATRA_GLB;
if (tatraFile) test("Tatra front wheels roll on the registered centers at rest and through turns", async () => {
  const { scene } = await loadVehicleGeometry(await readFile(tatraFile));
  const truck = definitions.find(row => row.id === "stage-tatra-815");
  const front = truck.wheels.filter(w => w.steers);
  assert.equal(front.length, 2);
  for (const { name, center } of front) {
    const wheel = scene.getObjectByName(name);
    assert.equal(wheel.children.length, 3);
    const hub = new Group(), spin = new Group();
    hub.position.set(...center);
    hub.add(spin);
    spin.attach(wheel);
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12;
      hub.rotation.y = .65 * Math.sin(angle);
      const travel = Math.sin(2 * angle);
      hub.position.y = center[1] + (travel < 0 ? .110 : .095) * travel;
      spin.rotation.x = angle;
      hub.updateMatrixWorld(true);
      const error = tireError(hub, spin, new Vector3(1, 0, 0), true);
      assert.ok(error < .0005, name + " tire offset " + error);
      const bottom = new Box3().setFromObject(spin, true).min.y;
      assert.ok(Math.abs(bottom - (hub.position.y - center[1])) < .002, name + " contact");
    }
  }
});

function checkRim({ hub, spin, axis, side }) {
  const rim = spin.getObjectByName("Garage rim");
  assert.ok(rim, "replacement must be mounted on the spinning part");
  const relative = hub.matrixWorld.clone().invert().multiply(rim.matrixWorld);
  const center = new Vector3().setFromMatrixPosition(relative);
  const normal = new Vector3(0, 0, 1).transformDirection(relative);
  assert.ok(center.cross(axis).length() < 1e-6, "rim orbits its hub");
  assert.ok(side * normal.dot(axis) > .99999999, "rim face tilted or reversed");
  const size = new Vector3().setFromMatrixScale(relative);
  assert.ok(Math.abs(Math.abs(size.x) - Math.abs(size.y)) < 1e-6, "elliptical rim");
  assert.ok(size.x > .1 && size.x < .43, "unexpected rim size");
}

for (const [model, url] of roadModels) test(model + " stock and replacement wheel axes", async t => {
  const bytes = await readFile(url);
  if (bytes.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + model);
    return t.skip("Install the original GLB for " + model);
  }
  const { scene } = await loadVehicleGeometry(bytes);
  if (["cx30","sierra","fortuner","landcruiser","enforcer","interceptor","timecar","skyline34"].includes(model)) {
    const body=scene.clone(true);
    const assembly=new Group().add(body);
    const rigs=["fl","fr","rl","rr"].map(corner=>{
      const live=extractWheelAssembly(body,{model,corner,rootNames:["WHEEL_"+corner.toUpperCase()],
        isFixedPart:part=>part.name==="CALIPER_"+corner.toUpperCase()});
      assembly.add(live.carrier);
      return {...live,rest:live.carrier.position.clone()};
    });
    const originals=new Map();
    assembly.traverse(m=>{if(m.isMesh)originals.set(m,m.material);});
    const setup=editWheels(initialWheels(model),"front",{face:"#abcdef",tireWidth:tireWidthLimit(model,"front")});
    const release=applyGarageRims(assembly,model,"factory","factory",body,setup);
    assert.equal(assembly.getObjectsByProperty("name","Garage rim").length,4);
    for (const rig of rigs) {
      const {carrier,spinner,rest,axleAxis}=rig;
      const rim=spinner.getObjectByName("Garage rim");
      assert.equal(rim.material[0].color.getHexString(),rest.z>0?"abcdef":"dce2e6");
      for(let step=0;step<24;step++) {
        const phase=step*Math.PI/12;
        const height=.09*Math.sin(phase);
        const tilt=phase/2;
        applyBackendWheelPose(rig,[rest.x,rest.y+height,rest.z],[0,0,Math.sin(tilt),Math.cos(tilt)],
          rest.z>0?.58*Math.cos(phase):0,phase);
        assembly.updateMatrixWorld(true);
        checkRim({hub:carrier,spin:spinner,axis:axleAxis,side:Math.sign(rest.x)});
      }
    }
    // The spare and all shared body trim must stay on the source materials.
    body.traverse(m=>{if(m.isMesh)assert.equal(m.material,originals.get(m));});
    release();
    for(const [m,material] of originals)assert.equal(m.material,material);
  }
  const { root } = prepareVehicleVisual(scene, model);
  prepareWorkshopHubs(root, model);
  root.updateWorldMatrix(true, true);
  const wheels = ["FL", "FR", "RL", "RR"].map(corner => {
    const hub = root.getObjectByName("WHEEL_" + corner) ?? root.getObjectByName(corner + "_WHEEL")
      ?? root.getObjectByName("Wheel_" + corner);
    const spin = hub.getObjectByName("SPIN_" + corner) ?? hub.getObjectByName(corner + "_WHEEL_SPIN");
    assert.ok(spin, corner + " independent spinner");
    const axis = workshopWheelFit(hub)?.axle ?? new Vector3(1, 0, 0);
    const error = tireError(hub, spin, axis);
    assert.ok(error < .0005, corner + " tire offset " + (1000 * error).toFixed(4) + " mm");
    if (scene.getObjectByName("SPIN_" + corner)) {
      const live = extractWheelAssembly(scene, { model, corner: corner.toLowerCase(),
        rootNames: ["WHEEL_" + corner], isFixedPart: part => part.name === "CALIPER_" + corner });
      assert.ok(live.axleAxis.distanceTo(axis) < 1e-8);
      const fixed = live.carrier.getObjectByName("CALIPER_" + corner);
      applyBackendWheelPose(live, [5, 7, -10], [0, 0, 1, 0], .37, 0);
      live.carrier.updateMatrixWorld(true);
      const before = fixed?.matrixWorld.clone();
      applyBackendWheelPose(live, [5, 7, -10], [0, 0, 1, 0], .37, 2.1);
      live.carrier.updateMatrixWorld(true);
      if (fixed) assert.ok(fixed.matrixWorld.equals(before));
      assert.ok(tireError(live.carrier, live.spinner, live.axleAxis) < .0005, "moving axle " + corner);
    }
    return { hub, spin, axis, side: Math.sign(hub.position.x) };
  });
  if (!supportsGarageRims(model) && !canFitWheels(model)) return;
  root.position.set(43, 12, -107);
  root.rotation.set(.18, 1.25, Math.PI);
  root.scale.setScalar(1.35);
  for (const { hub, spin, axis } of wheels) {
    hub.rotateY(.35);
    spin.quaternion.setFromAxisAngle(axis, .73);
  }
  if (canFitWheels(model)) {
    for (const width of wheelWidthRange(model)) {
      const setup=editWheels(initialWheels(model),"both",{tireWidth:width,rimWidth:width});
      setup.rear.tireWidth=Math.min(width,tireWidthLimit(model,"rear"));
      const release=applyGarageRims(root,model,"factory","factory",root,setup);
      assert.equal(root.getObjectsByProperty("name","Garage rim").length,4,model);
      for (const steer of [-.58,0,.58]) {
        for (const {hub,spin,axis} of wheels) {
          hub.rotateY(steer);
          spin.quaternion.setFromAxisAngle(axis,steer*5);
        }
        root.updateWorldMatrix(true,true);
        for (const wheel of wheels) checkRim(wheel);
        for (const {hub} of wheels) hub.rotateY(-steer);
      }
      release();
      assert.equal(root.getObjectByName("Garage rim"),undefined);
    }
  }
  if (!supportsGarageRims(model)) return;
  for (const { id } of RIM_STYLES) {
    if (id === "factory") continue;
    const release = applyGarageRims(root, model, id);
    for (const angle of [0, Math.PI / 2, Math.PI, -1.2, 2 * Math.PI]) {
      for (const { spin, axis } of wheels) spin.quaternion.setFromAxisAngle(axis, angle);
      root.updateWorldMatrix(true, true);
      for (const wheel of wheels) checkRim(wheel);
    }
    release();
    assert.equal(root.getObjectByName("Garage rim"), undefined);
  }
});

test("1998 Supra showroom and live carriers agree on track and ground with stock tires", async t => {
  const id = "supra-1998";
  const car = definitions.find(item => item.id === "stage-" + id);
  const bytes = await readFile(roadModels.find(([key]) => key === id)[1]);
  if (bytes.toString("ascii",0,4) !== "glTF") return t.skip("Install the 1998 Supra GLB");
  const { scene } = await loadVehicleGeometry(bytes);
  const liner = scene.getObjectByName("body002_4");
  const original = liner.geometry;
  const restore = fitWheelWells(scene, id);
  assert.notEqual(liner.geometry, original);
  prepareWorkshopHubs(scene, id);
  prepareWorkshopHubs(scene, id);
  scene.updateMatrixWorld(true);
  for (const wheel of car.wheels) {
    const corner = (wheel.steers ? "F" : "R") + (wheel.left ? "L" : "R");
    const hub = scene.getObjectByName("WHEEL_" + corner);
    const live = new Vector3().fromArray(wheel.center);
    seatSupra98Hub(live);
    assert.ok(hub.position.distanceTo(live) < .002);
    assert.ok(Math.abs(live.y - supra98Ground - car.wheelRadius / car.modelScale) < .0001);
    const tire = new Box3().setFromObject(hub,true);
    assert.ok(Math.abs(tire.min.y - supra98Ground) < .001);
    assert.ok(Math.abs(tire.max.y - tire.min.y - 2 * car.wheelRadius / car.modelScale) < .001);
  }
  restore();
  assert.equal(liner.geometry, original);
});

const parkedCenters = { interceptor: -.2656, skyline34: -.3381, mini: -.4614, charger70: -.3646, sierra: -.6628, enforcer: -.2781 };
for (const [model, nominal] of Object.entries(parkedCenters)) test(model + " preserves the chassis anchor and restores the parked assemblies", async t => {
  const bytes = await readFile(roadModels.find(([id]) => id === model)[1]);
  if (bytes.toString("ascii",0,4) !== "glTF") return t.skip("Install the road model");
  const {scene} = await loadVehicleGeometry(bytes);
  const anchor = scene.getObjectByName("CHASSIS_ANCHOR");
  const point = node => node.getWorldPosition(new Vector3());
  const original = point(anchor);
  prepareWorkshopHubs(scene,model);
  const hubs = ["FL","FR","RL","RR"].map(c => scene.getObjectByName("WHEEL_" + c));
  const sources = hubs.map(point);
  const meshes = scene.getObjectsByProperty("isMesh",true);
  const saved = meshes.map(m => m.geometry);
  const rise = socketBodyRise(model);
  assert.equal(rise, model === "charger70" ? .035 : model === "enforcer" ? .020 : .030);
  const body = new Group();
  body.rotation.set(.28,.46,-.31);
  const restore = fitWheelWells(scene,model);
  assert(point(anchor).equals(original));
  for (const [i,hub] of hubs.entries()) {
    const parked = point(hub);
    assert(parked.distanceTo(sources[i].clone().setY(sources[i].y - rise)) < 1e-6);
    const live = new Group();
    live.position.copy(sources[i]).setY(nominal);
    if (model === "charger70" && i < 2) live.position.x = Math.sign(live.position.x) * .77045;
    live.position.applyQuaternion(body.quaternion);
    if (model === "charger70" && i < 2) fitMovingHub(model, "fl", body, live.position);
    if (model === "enforcer") fitEnforcerSnapshot(i < 2 ? "fl" : "rl", body, live);
    if (model === "interceptor") fitInterceptorSnapshot(i < 2 ? "fl" : "rl", body, live);
    live.position.applyQuaternion(body.quaternion.clone().invert());
    live.position.y -= rise;
    assert(live.position.distanceTo(parked) < (model === "interceptor" ? .0001 : .0015));
  }
  restore();
  hubs.forEach((hub,i) => assert(point(hub).equals(sources[i])));
  meshes.forEach((mesh,i) => assert.equal(mesh.geometry,saved[i]));
});

test('Enforcer cap logos spin and release while caliper labels stay on their brakes', async t => {
  const model = 'enforcer';
  const bytes = await readFile(roadModels.find(([id]) => id === model)[1]);
  if (bytes.toString('ascii', 0, 4) !== 'glTF') return t.skip('Install the road model');
  const { scene } = await loadVehicleGeometry(bytes);
  const corners = ['FL', 'FR', 'RL', 'RR'];
  for (const live of [false, true]) {
    const root = scene.clone(true), assembly = new Group().add(root);
    const badges = root.getObjectByName('Mesh020_3'), source = badges.geometry;
    if (!live) prepareWorkshopHubs(root, model);
    const hubs = corners.map(id => live ? extractWheelAssembly(root, {
      model, corner: id.toLowerCase(), rootNames: ['WHEEL_' + id],
      isFixedPart: m => m.name === 'CALIPER_' + id,
    }).carrier : root.getObjectByName('WHEEL_' + id));
    if (live) assembly.add(...hubs);
    const undo = fitWheelWells(root, model, live ? hubs : undefined);
    assert.equal(badges.geometry.index.count, source.index.count - 48);
    const caps = [], labels = [];
    for (const [i, hub] of hubs.entries()) {
      const cap = hub.getObjectByName('SPIN_' + corners[i] + '_badge');
      const label = hub.getObjectByName('CALIPER_' + corners[i] + '_badge');
      caps.push(cap);
      labels.push(label);
      assert.equal(cap.geometry.attributes.uv.count, 6);
      assert.equal(label.geometry.attributes.uv.count, 6);
      assembly.updateMatrixWorld(true);
      const fixed = label.matrixWorld.clone(), spinning = cap.matrixWorld.clone();
      const pivot = hub.getObjectByName(live ? corners[i] + '_SPINNER' : 'SPIN_' + corners[i]);
      pivot.rotation.x = .53;
      assembly.updateMatrixWorld(true);
      assert(label.matrixWorld.equals(fixed));
      assert(!cap.matrixWorld.equals(spinning));
    }
    const setup = editWheels(initialWheels(model), 'both', { rim: 'mesh' });
    const restore = applyGarageRims(assembly, model, 'factory', 'factory', root, setup);
    assert(caps.every(m => !m.material.visible));
    assert([badges, ...labels].every(m => m.material.visible));
    restore();
    assert(caps.every(m => m.material.visible));
    undo();
    assert.equal(badges.geometry, source);
    assert([...caps, ...labels].every(m => !m.parent));
  }
});

test("Timecar fits its staggered wheel assemblies without changing ground contact or exterior paint", async t => {
  const url = roadModels.find(([id])=>id==="timecar")[1];
  const bytes = await readFile(url);
  if(bytes.toString("ascii",0,4)!=="glTF") return t.skip("Install the Timecar GLB");
  const {scene}=await loadVehicleGeometry(bytes);
  const corners=["FL","FR","RL","RR"];
  const wheels=corners.map(c=>scene.getObjectByName("WHEEL_"+c));
  const box=w=>new Box3().setFromObject(w,true);
  const original=wheels.map(box);
  const liner=scene.getObjectByName("Mesh046_2"), originalLiner=liner.geometry;
  const paint=scene.getObjectByName("Mesh046_18").geometry;
  const restore=fitWheelWells(scene,"timecar");
  assert.notEqual(liner.geometry,originalLiner);
  assert.equal(scene.getObjectByName("Mesh046_18").geometry,paint);
  prepareWorkshopHubs(scene,"timecar");scene.updateMatrixWorld(true,true);
  wheels.forEach((w,i)=>{
    const b=box(w), size=b.getSize(new Vector3());
    assert.ok(Math.abs(b.min.y-original[i].min.y)<.002, "Factory contact plane");
    assert.ok(Math.abs(size.y-(i<2?.5274:.5874))<.003, "Staggered diameter");
    assert.ok(Math.abs(b.getCenter(new Vector3()).x-original[i].getCenter(new Vector3()).x)<.002);
    const pose=new Group();pose.position.set(w.position.x,-.3274,w.position.z);
    const body=new Group();body.quaternion.setFromAxisAngle(new Vector3(0,0,1),.3);
    const y=pose.position.clone();
    fitTimecarSnapshot(corners[i],body,pose);
    const expected=new Vector3(0,(i<2?.293*.90:.330*.89)-.3136,0).applyQuaternion(body.quaternion);
    assert.ok(pose.position.clone().sub(y).distanceTo(expected)<1e-7);
  });
  restore();assert.equal(liner.geometry,originalLiner);
});

const trialDir = process.env.AVENSKY_TRIAL_VEHICLES;
if (trialDir) for (const row of definitions) {
  const prefix = "/models/staging-evaluation/vehicles/";
  if (!row.wheels.length || !row.url.startsWith(prefix)) continue;
  test(row.id + " installed wheel centers", async () => {
    const file = join(trialDir, row.url.slice(prefix.length));
    const { scene } = await loadVehicleGeometry(await readFile(file));
    scene.updateMatrixWorld(true);
    for (const { name, left, center } of row.wheels) {
      const mesh = scene.getObjectByName(name) ?? scene.getObjectByName(PropertyBinding.sanitizeNodeName(name));
      assert.ok(mesh, name);
      assert.equal(left, center[0] < 0);
      const hub = { matrixWorld: new Matrix4().makeTranslation(...center) };
      assert.ok(tireError(hub, mesh, new Vector3(1, 0, 0), true) < .0005, name);
    }
  });
}
