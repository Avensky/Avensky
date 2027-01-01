import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { fitMiataCabin } from "../src/vehicles/tools/miataCabin.ts";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { miataBaseId, miataModifiedId } from "../src/vehicles/miataBase.ts";

function fixture() {
  const root = new Group(), original = new MeshStandardMaterial({color: 0x770071, metalness: .63});
  root.rotation.set(.1, -.87, .24);
  function group(name) {
    const part = new Group();
    part.name = "RLA_miata_" + name;
    root.add(part);
    return part;
  }
  function piece(parent, suffix, count, indices) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(3 * count), 3));
    geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    const mesh = new Mesh(geometry, original);
    mesh.name = parent.name + "_" + suffix + "_0";
    parent.add(mesh);
    return mesh;
  }
  const wheel = group("steeringwheel_a");
  wheel.position.set(.3591, .65745, .08612);
  wheel.quaternion.set(0, .574792, .8183, 0).normalize();
  wheel.scale.setScalar(.99193);
  const rim = piece(wheel, "RLA_miata_alcantara", 3218, 13344);
  piece(wheel, "RLA_miata_stitch", 166, 480);
  piece(wheel, "RLA_Mat_Rubber_v10", 997, 3168);
  piece(wheel, "RRpbrMatteBlack", 986, 2166);
  piece(wheel, "RLA_Mat_Dark_Steel_v10", 2690, 6996);
  piece(wheel, "RLA_miata_mazdaspeed_badge", 216, 216);
  for (const side of ["passenger", "driver"]) {
    const seat = group("seat_" + side + "_a"), left = side === "driver";
    piece(seat, "RRpbrMatteBlack", left ? 4213 : 4190, left ? 13692 : 13689);
    piece(seat, "RLA_miata_interior_leather", left ? 3167 : 2852, 13014);
    piece(seat, "RLA_miata_seats", 696, 3258);
    piece(seat, "RLA_miata_mazdaspeed_badge", 18, 48);
  }
  const knob = group("shift_knob_M"), extra = group("shift_knob_a");
  piece(knob, "RLA_miata_interior_leather", 613, 3240);
  piece(knob, "RLA_miata_symbols_a", 41, 120);
  piece(extra, "RLA_miata_interior_leather", 287, 1440);
  piece(extra, "RLA_miata_mazdaspeed_badge", 41, 120);
  piece(extra, "RRpbrAluminumSemiPolish", 367, 1800);
  const belt = piece(group("headlight_R_popup"), "RLA_miata_seatbelt", 456, 672);
  const dash = group("dash");
  const arrows = ["L", "R"].map(side => piece(dash, "RLA_miata_signal_" + side + "_int", 15, 15));
  return {root, wheel, rim, knob, extra, arrows, belt, original};
}

test("MX-5 cabin fails closed on unrelated cars and incomplete assemblies", () => {
  const {root, rim, original, extra} = fixture();
  assert.equal(fitMiataCabin("ae86", root), undefined);
  rim.removeFromParent();
  assert.equal(fitMiataCabin(miataBaseId, root), undefined);
  assert.equal(rim.material, original);
  assert.ok(extra.visible);
});

test("MX-5 grips turn around the column and the wheel and seats refit in any order", () => {
  const {root, wheel, rim, knob, extra, original} = fixture();
  const order = [...root.children], center = new Vector3(-.000336,0,-.0011);
  const fixed = wheel.localToWorld(center.clone()), top = center.clone().add(new Vector3(0,0,.18));
  const rest = wheel.matrixWorld.clone(), rig = fitMiataCabin(miataModifiedId, root);
  assert.ok(knob.visible && !extra.visible);
  assert.equal(rim.material.metalness, 0);
  assert.equal(rim.material.color.getHex(), original.color.getHex());
  assert.equal(original.metalness, .63);
  for (const angle of [.32, -.32, .56, -.56]) {
    rig.steer(angle);
    assert.ok(wheel.localToWorld(center.clone()).distanceTo(fixed) < 1e-7);
    const point = root.worldToLocal(wheel.localToWorld(top.clone()));
    assert.equal(Math.sign(point.x - .3591), Math.sign(angle));
  }
  rig.steer(NaN);
  for (const slot of ["driver", "wheel", "passenger"]) {
    rig.setInstalled(slot, false);
    assert.equal(rig.mounts[slot].parent, null);
    assert.ok(knob.parent === root);
  }
  for (const slot of ["passenger", "wheel", "driver"]) rig.setInstalled(slot, true);
  root.updateMatrixWorld(true);
  assert.ok(rest.equals(wheel.matrixWorld));
  assert.ok(root.children.every((n, i) => n === order[i]));
  rig.setInstalled("passenger", false);
  rig.steer(.53);
  rig.dispose();
  rig.dispose();
  root.updateMatrixWorld(true);
  assert.equal(rig.mounts.passenger.parent, root);
  assert.ok(rest.equals(wheel.matrixWorld));
  assert.equal(rim.material, original);
  assert.ok(extra.visible);
});

test("MX-5 dashboard arrows share the exterior signal phase and release their materials", () => {
  const {root, arrows, original} = fixture();
  const rig = fitMiataCabin(miataBaseId, root);
  for (const [mask, time, expected] of [[0,0,[false,false]], [VehicleFlags.BLINKER_LEFT,.01,[true,false]],
    [VehicleFlags.BLINKER_RIGHT,1.49,[false,true]], [VehicleFlags.HAZARDS,2,[true,true]],
    [VehicleFlags.HAZARDS,2.5,[false,false]]]) {
    rig.signals(mask,time);
    assert.deepEqual(arrows.map(m => m.material.emissiveIntensity > 0), expected);
  }
  rig.dispose();
  assert.ok(arrows.every(m => m.material === original));
});

test("Base webbing uses neutral trim and Modified retains its own accent", () => {
  const {root, belt, original} = fixture();
  const base = fitMiataCabin(miataBaseId, root);
  assert.equal(belt.material.color.getHex(), 0x353638);
  assert.equal(belt.material.roughness, .86);
  base.dispose();
  assert.equal(belt.material, original);
  const modified = fitMiataCabin(miataModifiedId, root);
  assert.equal(belt.material, original);
  modified.dispose();
});
