import assert from "node:assert/strict";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";

const group = name => Object.assign(new Group(), { name });
const part = (name, material) => Object.assign(new Mesh(undefined, new MeshStandardMaterial({ name: material })), { name });
const point = node => node.getWorldPosition(new Vector3());
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-6, `${a.toArray()} vs ${b.toArray()}`);

for (const [id, materials] of [
  ["review-vito-ambulance", ["tire","Plastic","Chrome_Matte"]],
  ["review-shvan-92", ["rim","tire"]],
  ["review-s730-2016", ["rim","tire","black"]],
  ["review-valley-32", ["rim","tire","hub"]],
  ["review-tactical-44", ["alloy","rubber","Hub hardware"]],
]) test(id + " maps its wheel sockets to physical contacts and rejects an incomplete assembly", () => {
  const vehicle = stagingTestVehicle(id);
  const root = new Group(), steering = new Group();
  for (const tag of ["FL","FR","BL","BR"]) {
    const hub = group("Wheel_" + tag);
    const front = tag.startsWith("F");
    hub.position.set((tag.endsWith("L") ? 1 : -1) * (front ? vehicle.frontTrack : vehicle.rearTrack) / 2,
      id === "review-s730-2016" && !front ? .521049 : vehicle.wheelRadius, front ? vehicle.frontAxle : vehicle.rearAxle);
    for (const name of materials) hub.add(part(tag + name, name));
    root.add(hub);
  }
  const broken = root.clone(true);
  broken.getObjectByName("BR" + materials[0]).removeFromParent();
  assert.deepEqual(normalizedWheels(broken,vehicle,steering),[]);
  assert.equal(broken.children.length,4);
  const shifted=root.clone(true);
  shifted.getObjectByName("Wheel_BR").position.z += .01;
  assert.deepEqual(normalizedWheels(shifted,vehicle,steering),[]);
  assert.equal(shifted.children.length,4);
  assert.equal(steering.children.length,0);
  const wheels = normalizedWheels(root,vehicle,steering);
  assert.equal(wheels.length,4);
  assert.equal(root.children.length,0);
  for (const {definition,pivot,spin} of wheels) {
    const {name,left,steers,center} = definition;
    assert.equal(left,name.endsWith("R"));
    assert.equal(steers,name.startsWith("Wheel_F"));
    const wheel = spin.getObjectByName(name);
    for (const angle of [-Math.PI/6,0,Math.PI/6]) {
      pivot.rotation.y = steers ? angle : 0;
      spin.rotation.x += .8;
      near(point(wheel),new Vector3(...center));
    }
  }
});

function fixture() {
  const root = group("Scene");
  root.add(group("Stowed_L_Tire_Rear_Left"), group("Stowed_R_Tire_Rear_Left"));
  for (const axle of ["Front", "Rear"]) for (const side of ["Left", "Right"]) {
    const tag = axle + "_" + side;
    const hub = group("Tire_Empty_" + tag);
    hub.position.set(side === "Right" ? -.784042299 : .784042299, .394013703,
      axle === "Front" ? 1.79235709 : -1.47652316);
    const tire = group("Tire_" + tag);
    tire.rotation.y = Math.PI / 2;
    tire.scale.set(.991835, 1.125828, .991835);
    tire.add(group("Wheel_" + tag), part("tread", "Tire_Truck"));
    const brake = group("Wheel_" + tag + "_Brake");
    brake.rotation.z = Math.PI / 2;
    brake.scale.copy(tire.scale);
    const carrier = group("carrier");
    carrier.position.set(.04, -.06, .1);
    carrier.scale.setScalar(.0003123);
    carrier.add(part("disc", "Metal_Steel_Galv_R0.5.000"), part("caliper", "Coat_Black_R0.1_"));
    hub.add(tire, brake.add(carrier));
    root.add(hub);
  }
  return root;
}

for (const [id, z] of [["review-tacoma-single-cab", .015221], ["review-tacoma-baja-sprint", .081209],
  ["review-strand-rescue-08", .015221]]) {
  test(id + " steers and rolls all four hubs in chassis coordinates", () => {
    const original = fixture(), root = original.clone(true), steering = new Group();
    const vehicle = stagingTestVehicle(id);
    const hubs = normalizedWheels(root, vehicle, steering);
    assert.equal(hubs.length, 4);
    near(root.position, new Vector3(0, .3954 - .394013703, -z));
    for (const { definition, pivot, spin } of hubs) {
      const { steers, left } = definition;
      const tag = (steers ? "Front" : "Rear") + "_" + (left ? "Right" : "Left");
      const expected = new Vector3(left ? -vehicle.frontTrack / 2 : vehicle.frontTrack / 2,
        vehicle.wheelRadius, steers ? vehicle.frontAxle : vehicle.rearAxle);
      near(point(pivot), expected);
      near(new Vector3(...definition.center), expected);
      assert.ok(spin.getObjectByName("Wheel_" + tag));
      assert.ok(spin.getObjectByName("tread"));
      const disc = spin.getObjectByName("disc"), caliper = pivot.getObjectByName("caliper");
      const stock = original.getObjectByName("Tire_Empty_" + tag);
      assert.equal(stock.parent, original);
      near(point(disc), point(stock.getObjectByName("disc")).add(root.position));
      near(point(disc), point(caliper));
      pivot.rotation.y = steers ? .45 : 0;
      const fixed = point(caliper);
      spin.rotation.x = 1.2;
      near(point(caliper), fixed);
      assert.ok(point(disc).distanceTo(fixed) > .05);
    }
    for (const side of ["L", "R"]) {
      assert.equal(root.getObjectByName("Stowed_" + side + "_Tire_Rear_Left").parent, root);
    }
  });
}

test("incomplete or mismatched workshop rigs leave the entire source intact", () => {
  for (const change of [
    root => root.getObjectByName("Wheel_Rear_Left_Brake").removeFromParent(),
    root => root.getObjectByName("Tire_Empty_Rear_Left").position.setY(.6),
    root => root.getObjectByName("disc").removeFromParent(),
    (_, vehicle) => { vehicle.url = "/wrong.glb"; },
    (_, vehicle) => { vehicle.id = "review-w09-wrecker"; },
  ]) {
    const root = fixture(), steering = new Group();
    const vehicle = { ...stagingTestVehicle("review-tacoma-single-cab") };
    change(root, vehicle);
    assert.deepEqual(normalizedWheels(root, vehicle, steering), []);
    assert.equal(steering.children.length, 0);
    near(root.position, new Vector3());
    assert.equal(root.children.length, 6);
    assert.equal(root.getObjectByName("Tire_Front_Right").parent.name, "Tire_Empty_Front_Right");
  }
});
