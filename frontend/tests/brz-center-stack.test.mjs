import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, Matrix4, Vector3 } from "three";
import { createServer } from "vite";
import { bindStackLegends, BRZ_RADIO_KNOBS } from "../src/vehicles/cockpit/brzStackHardware.ts";

async function setup(t) {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error" });
  t.after(() => vite.close());
  const load = path => vite.ssrLoadModule("/src/" + path);
  const stack = await load("vehicles/cockpit/brzCenterStack.ts");
  const { useInputStore: input } = await load("store/input/inputStore.ts");
  const { useVehicleTelemetryStore: hud } = await load("store/telemetry/vehicleTelemetryStore.ts");
  const { VehicleFlags: F } = await load("store/input/protocol/inputMasks.ts");
  const { unpackCabin } = await load("store/input/protocol/cabinMasks.ts");
  const { unpackCockpit } = await load("store/input/protocol/cockpitMasks.ts");
  const post = patch => hud.setState(s => ({ data: { ...s.data, ...patch } }));
  input.getState().setInput({ vehicleMask: 97, cockpit_mask: 192, cabin_mask: undefined });
  post({ signal: "live", vehicleId: "FRS", vehicleMask: 97, engineOn: true, absEnabled: true, tcsEnabled: true,
    config: { ...hud.getState().data.config, cockpitVersion: 7 }, cockpitMask: 192, cabinMask: 4100 });
  return { ...stack, post, F, read: () => input.getState().input, unpackCabin, unpackCockpit };
}

test("physical hazard, assist dials and flip keys reuse the existing packed controls", async t => {
  const { createStackActions, post, F, read, unpackCabin, unpackCockpit } = await setup(t);
  let active = true, presses = 0;
  const actions = createStackActions({active: () => active, confirmed: () => 3, pressHazard: () => ++presses});
  assert.equal(actions.length,9);
  const get = id => actions.find(a => a.id === "brz-" + id);
  const press = id => get(id).activate();
  press("hazards");
  assert.equal(presses,1);
  assert.ok(read().vehicleMask & F.HAZARDS);
  press("hazards");
  assert.equal(read().vehicleMask & F.HAZARDS,0);
  press("abs");
  assert.equal(read().vehicleMask & F.ABS,0);
  assert.ok(get("abs").pressed(),"an unconfirmed change must not illuminate the cap");
  press("trac");
  assert.equal(read().vehicleMask & F.TCS,0);
  assert.equal(unpackCockpit(read().cockpit_mask).assist,2);
  post({ tcsEnabled:false, cockpitMask: 192 | (2 << 4) });
  press("sport");
  assert.equal(unpackCockpit(read().cockpit_mask).assist,1);
  assert.equal(read().vehicleMask & F.TCS,0);
  post({ cockpitMask: 192 | (1 << 15) });
  assert.equal(get("trac").enabled(),false);
  const gearMask = read().cockpit_mask;
  for (const key of ["ac","recirculate","fan","rear-defrost","front-defrost"]) press(key);
  const cabin = () => unpackCabin(read().cabin_mask);
  assert.deepEqual(cabin(), { temperatureC:20, fan:2, ac:true, recirculate:false, airflow:4, frontDefrost:true,
    rearDefrost:true, keyInserted:true, ignition:0 });
  assert.equal(read().cockpit_mask,gearMask);
  press("recirculate");
  assert.equal(cabin().frontDefrost,false);
  assert.equal(cabin().recirculate,true);
  press("fan");
  assert.equal(cabin().fan,0);
  for(const patch of [{ signal:"stale" },{ signal:"live",vehicleId:"ae86" }]){
    post(patch); press("hazards"); assert.equal(presses,2);
  }
  post({ vehicleId:"brz",config:{cockpitVersion:4} });
  assert.equal(get("ac").enabled(),false);
  active = false; press("hazards"); assert.equal(presses,2);
});

test("one shared atlas carries the local clock, panel indicators and radio pointers", t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, "document"), labels = [];
  const ctx = { clearRect(){ labels.length = 0; },fillRect(){},beginPath(){},arc(){},fill(){},
    fillText(s){ labels.push(s); } };
  globalThis.document = {createElement: () => ({ getContext: () => ctx })};
  t.after(() => {if (old) Object.defineProperty(globalThis,"document",old); else delete globalThis.document;});
  const root = new Group(), panel = bindStackLegends(root);
  assert.equal(root.children.length,1);
  const map = panel.mesh.material.map;
  panel.update(7,[0,.25],true,1);
  assert.match(labels[0],/^\d\d:\d\d$/);
  for(const name of ["ABS","TRAC","SPORT","FAN","REAR","VOL","SKIP"]) assert.ok(labels.includes(name));
  const before = map.version;
  panel.press(0,.002); panel.update(7,[0,.25],true,.8);
  assert.equal(map.version,before,"brightness and depression do not repaint the canvas");
  panel.update(7,[.1,.25],true,.8);
  assert.equal(map.version,before+1);
  panel.update(7,[.1,.25],false,.8);
  assert.ok(!labels.some(s => s.includes(":")));
  panel.dispose(); assert.equal(root.children.length,0);
});

const file = process.env.AVENSKY_BRZ_GLB;
test("installed BRZ stack moves only the fitted hazard, selected knobs and flip levers, then restores their shared buffers",
  { skip: !file && "Set AVENSKY_BRZ_GLB to exercise the measured switch assemblies." }, async t => {
    const { prepareBrzCenterStack, post } = await setup(t);
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(file)));
    const car = scene.getObjectByName("VEHICLE_ROOT");
    car.updateWorldMatrix(true,true);
    const meshes = ["Mesh116_black1_0","Mesh116__Color_B06_2_0","Mesh116_Color_A06_0"].map(name=>car.getObjectByName(name));
    const [panel,body,icon] = meshes, originals = meshes.map(m=>m.geometry);
    const xyz = (m,i) => new Vector3().fromBufferAttribute(m.geometry.attributes.position,i)
      .applyMatrix4(new Matrix4().copy(car.matrixWorld).invert().multiply(m.matrixWorld));
    const origin = xyz(icon,0), base = xyz(body,0), clock = xyz(panel,334);
    const right = xyz(panel,14), left = xyz(panel,0), ac = xyz(panel,5515);
    assert.ok(right.distanceTo(BRZ_RADIO_KNOBS.right)<.012);
    assert.ok(left.distanceTo(BRZ_RADIO_KNOBS.left)<.012);
    const stack = prepareBrzCenterStack(car);
    assert.ok(stack);
    stack.update(true,0,false);
    const press = id => stack.actions.find(a=>a.id==="brz-"+id).activate();
    press("hazards"); stack.update(true,.01,false);
    const depth = xyz(icon,0).distanceTo(origin);
    assert.ok(depth>.00299 && depth<.00301);
    assert.ok(Math.abs(xyz(body,0).distanceTo(base)-depth)<1e-6);
    stack.update(true,.24,false);
    assert.ok(xyz(icon,0).distanceTo(origin)<1e-6);
    stack.setRadioKnob("left",.25,true); stack.update(true,.25,false);
    assert.ok(xyz(panel,0).distanceTo(left)>.001);
    assert.ok(xyz(panel,14).equals(right));
    stack.update(true,.5,false);
    assert.ok(xyz(panel,0).distanceTo(left)>.001);
    press("ac"); stack.update(true,.56,false);
    assert.ok(xyz(panel,5515).equals(ac),"command is pending until confirmed");
    post({ cabinMask:4100|64 }); stack.update(true,.85,false);
    assert.ok(xyz(panel,5515).distanceTo(ac)>.001);
    assert.ok(xyz(panel,334).equals(clock));
    press("hazards"); stack.update(true,.9,true);
    assert.ok(xyz(icon,0).distanceTo(origin)<1e-6);
    stack.update(false,1,false);
    assert.ok(xyz(panel,0).distanceTo(left)<1e-6);
    stack.dispose();
    meshes.forEach((m,i)=>assert.equal(m.geometry,originals[i]));
    const positions = body.geometry.attributes.position;
    positions.setXYZ(0,5,5,5);
    assert.equal(prepareBrzCenterStack(car),undefined);
    meshes.forEach((m,i)=>assert.equal(m.geometry,originals[i]));
  });
