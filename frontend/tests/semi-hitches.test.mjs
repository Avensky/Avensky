import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Euler, Float32BufferAttribute, Group, Mesh, PropertyBinding, Quaternion, Vector3 } from "three";
import trucks from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import { SnapshotDecoder } from "../src/net/snapshotDecoder.ts";
import { mountSemiTrailer } from "../src/vehicles/tools/semiTrailer.ts";
import { hubSampleIndex, workHubHeight } from "../src/vehicles/tools/workTruckHubs.ts";
import { cargoEquipment } from "../src/vehicles/tools/cargoEquipment.ts";
import { splitRoadWheels } from "../src/vehicles/tools/packedRoadWheels.ts";
import fixture from "./fixtures/compact-snapshot-v3.json" with { type: "json" };

const dry = "stage-heavy-truck-01", white = "stage-semi-truck-white-trailer";
const ids = ["fr","fl","rr","rl","rr2","rl2","rr3","rl3","rr4","rl4"];
const deg = Math.PI / 180;
const near = (v, expected) => assert.ok(v.distanceTo(expected) < 1e-5, v.toArray() + " vs " + expected.toArray());

test("two visible semis and Sierra keep distinct hitches through delta loss and reset", () => {
  const key = structuredClone(fixture.keyframe), decoder = new SnapshotDecoder();
  const timing = key.data[6];
  key.data[3].forEach((row, i) => { row[2] = [dry, "sierra", white][i]; });
  timing.trailers = [[1, [20, 4, 1]]];
  timing.semi_hitches = [[2, [-65, 18, -8]], [0, [0, 0, 0]]];
  const read = message => decoder.decode(message)?.data.entities.map(e => e.trailer);
  const base = [[0, 0, 0], [20, 4, 1], [-65, 18, -8]];
  assert.deepEqual(read(key), base);
  const replace = next => read({ ...fixture.delta, patch: [1, 64, 0, [0, next]] });
  assert.deepEqual(replace({ semi_hitches: [[0, [37, -3, 2]]] }), [[37, -3, 2], undefined, undefined]);
  assert.deepEqual(replace({}), [undefined, undefined, undefined]);
  assert.deepEqual(read({ ...fixture.delta, patch: null }), base);
  for (const entries of [[[1, base[0]]], [[0, base[0]], [0, base[0]]], [[0, [66, 0, 0]]],
    [[0, [NaN, 0, 0]]], [[0, [0, 19, 0]]], [[2, [0, 0, -9]]], [[5, base[2]]], [[2, [0]]]]) {
    assert.equal(read({ ...key, data: [...key.data.slice(0, 6), { semi_hitches: entries }] }), undefined);
  }
  timing.trailer_owners = [[2, "cargo"]];
  assert.equal(read(key), undefined);
});

test("parked poses and load positions survive a delta, rejoin and a return to the keyframe", () => {
  const key = structuredClone(fixture.keyframe), decoder = new SnapshotDecoder();
  key.data[3].forEach((row, i) => { row[2] = [dry, "sierra", white][i]; });
  const parked = [12, 3, -5, 0, 0, 0, 1];
  const base = { semi_hitches: [[2,[10,0,0]]], semi_states: [[0, parked, "rear"], [2, null, "front"]] };
  key.data[6] = base;
  const read = message => decoder.decode(message)?.data.entities.map(e =>
    [e.parked_semi, e.semi_load, e.trailer]);
  const first = read(key);
  const empty = [undefined, undefined, undefined];
  assert.deepEqual(first, [[parked, "rear", undefined], empty, [undefined, "front", [10,0,0]]]);
  const replace = data => read({ ...fixture.delta, patch: [1, 64, 0, [0, data]] });
  assert.deepEqual(replace({ semi_hitches: [[0,[0,0,0]]], semi_states: [[2,parked,null]] }),
    [[undefined,undefined,[0,0,0]], empty, [parked,undefined,undefined]]);
  assert.deepEqual(replace({}), [empty, empty, empty]);
  assert.deepEqual(read({ ...fixture.delta, patch: null }), first);
  for (const rows of [
    [[0, parked, "left"]], [[1, parked, null]], [[2, parked, null]], [[0,null,"rear"]],
    [[0, parked, null],[0, parked, null]], [[0,[0,0,0,0,0,0,0],null]],
    [[0,[NaN,0,0,0,0,0,1],null]], [[0,parked.slice(1),null]], [[3,parked,null]],
  ]) {
    const bad = { ...base, semi_states: rows };
    assert.equal(read({ ...key, data: [...key.data.slice(0,6), bad] }), undefined);
  }
});

function body(z, indexed) {
  const root = new Group(), frame = new Group();
  // Test nested exporter transforms. The same draw has a cab, lower
  // tractor hardware, box panel, and a disconnected front cap.
  root.position.set(.1, -.4, .8);
  root.scale.set(.5, 2, 1);
  root.add(frame);
  frame.position.set(-.2, .2, -.8);
  frame.scale.set(2, .5, 1);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([
    -1,1,z+2.6, 1,1,z+2.6, 1,3,z+2.3,
    -.6,.8,z-.6, .6,.8,z-.6, .6,.9,z+.6,
    -1,1.2,-6, -1,1.2,z+1.2, -1,3,z+1.2,
    1,1.2,z+1.2, 1,3,z+1.2, .1,3,z+1.2,
  ], 3));
  if (indexed) g.setIndex(Array.from({ length: 12 }, (_, i) => i));
  const mesh = new Mesh(g);
  mesh.name = "combined";
  frame.add(mesh);
  for (const side of [1,-1]) {
    const door = new Group();
    door.name = "BigTruck0102Door" + (side > 0 ? "L" : "R");
    door.position.set(side, 2, -6);
    frame.add(door);
  }
  return root;
}

for (const [id, z, file] of [[dry, 1.7897, process.env.AVENSKY_DRY_VAN_GLB], [white, 2.827, process.env.AVENSKY_SEMI_GLB]]) {
  const vehicle = { ...trucks.find(row => row.id === id), motion: "ground" };
  const hitch = new Vector3(0, 1.2, z);
  const definitions = vehicle.wheels.length
    ? [...vehicle.wheels].sort((a,b) => b.center[2] - a.center[2] || a.center[0] - b.center[0])
    : [6.195, 2.827, -2.833, -4.049, -5.265].flatMap((axle, i) => [-1, 1].map(x =>
      ({ center: [x, .51, axle], left: x < 0, steers: i === 0 })));

  test(id + " keeps the pin fixed, splits packed faces once and follows all six trailer contacts", () => {
    const source = body(z, id === white), root = source.clone(true), steering = new Group();
    const hubs = definitions.map(definition => {
      const pivot = new Group();
      pivot.position.fromArray(definition.center);
      steering.add(pivot);
      return { definition, pivot };
    });
    const rig = mountSemiTrailer(root, id, steering, hubs);
    const pieces = root.getObjectsByProperty("name", "combined");
    assert.equal(pieces.length, 2);
    const original = source.getObjectByName("combined").geometry;
    for (const m of pieces) assert.equal(m.geometry.attributes.position, original.attributes.position);
    assert.deepEqual(pieces.flatMap(m => [...m.geometry.index.array]).sort((a,b) => a-b),
      Array.from({ length: 12 }, (_, i) => i));
    assert.equal(original.index?.count ?? original.attributes.position.count, 12);
    const doors = cargoEquipment(id, root);
    if (id === dry) assert.ok(doors);
    doors?.set(1);
    const { originY, wheelRadius } = vehicle;
    const bodyShift = new Vector3(0, originY, 0);
    for (const angles of [[65, -18, 8], [-65, 18, -8], [0, 0, 0], [32, 3, 0], undefined]) {
      const [yaw, pitch, roll] = angles ?? [0, 0, 0];
      const turn = new Quaternion().setFromEuler(new Euler(pitch*deg, yaw*deg, roll*deg, "YXZ"));
      const bent = point => point.sub(hitch).applyQuaternion(turn).add(hitch);
      rig.update(angles, originY);
      near(hitch.clone().applyMatrix4(rig.matrix), hitch);
      for (const part of pieces) for (const i of part.geometry.index.array) {
        const local = new Vector3().fromBufferAttribute(original.attributes.position, i);
        near(part.localToWorld(local.clone()), i >= 6 ? bent(local) : local);
      }
      if (doors) {
        const door = root.getObjectByName("BigTruck0102DoorL");
        near(door.getWorldPosition(new Vector3()), bent(new Vector3(1, 2, -6)));
        assert.ok(Math.abs(door.rotation.y) > 1);
      }
      for (let lifted = 0; lifted < hubs.length; lifted++) {
        const samples = definitions.map(({ center }, i) => {
          const point = new Vector3(center[0], wheelRadius + (i === lifted ? .05 : 0), center[2]);
          if (i >= 4) bent(point);
          rig.unbend(point.sub(bodyShift), ids[i]);
          return { left: point.x < 0, z: point.z, y: point.y };
        }).reverse();
        hubs.forEach(({ definition, pivot }, i) => {
          const j = hubSampleIndex(samples, definition, vehicle, 1);
          assert.equal(j, 9 - i);
          pivot.position.y = workHubHeight(definition.center[1], samples[j].y, originY, wheelRadius, id);
          const expected = new Vector3().fromArray(definition.center);
          if (i === lifted) expected.y += .05;
          near(pivot.getWorldPosition(new Vector3()), i >= 4 ? bent(expected) : expected);
        });
      }
    }
    doors?.reset();
    assert.equal(root.getObjectByName("BigTruck0102DoorL").rotation.y, 0);
    assert.equal(mountSemiTrailer(source, id, steering, hubs.slice(0,4)), undefined);
  });

  test(id + " keeps a parked trailer fixed across cab motion, then follows a new hitch", () => {
    const cab = new Group(), origin = new Group(), steering = new Group(), root = body(z, id === white);
    const hubs = definitions.map(definition => {
      const pivot = new Group();
      pivot.position.fromArray(definition.center);
      steering.add(pivot);
      return { definition, pivot };
    });
    const rig = mountSemiTrailer(root, id, steering, hubs);
    const pieces = root.getObjectsByProperty("name", "combined");
    const parkedPosition = new Vector3(10384.25, 135.2, -2045.1);
    const parkedRotation = new Quaternion().setFromEuler(new Euler(.045, 1.67, -.02, "YXZ"));
    const parked = [...parkedPosition.toArray(), ...parkedRotation.toArray()];
    const shift = new Vector3(0, vehicle.originY, 0);
    const parkedWorld = v => v.clone().sub(shift).applyQuaternion(parkedRotation).add(parkedPosition);
    origin.position.copy(shift).negate();
    cab.add(origin);
    origin.add(root, steering);
    // Join already parked, then drive forward, turn and reverse. Leave stale
    // articulation data in the first frame to check pose precedence.
    for (const d of [0, 2, 70, 35, 0]) {
      cab.position.copy(parkedPosition).add(new Vector3(d, d*.02, -d*.5));
      cab.quaternion.setFromEuler(new Euler(-.04, 1.67+d*.06, .03, "YXZ"));
      rig.update([24, 0, 0], vehicle.originY, parked, cab);
      assert.equal(rig.parked.value, true);
      for (const part of pieces) for (const i of part.geometry.index.array) {
        const local = new Vector3().fromBufferAttribute(part.geometry.attributes.position, i);
        near(part.localToWorld(local.clone()), i >= 6 ? parkedWorld(local) : origin.localToWorld(local));
      }
      if (id === dry) near(root.getObjectByName("BigTruck0102DoorL").getWorldPosition(new Vector3()),
        parkedWorld(new Vector3(1, 2, -6)));
      hubs.forEach(({ definition, pivot }, i) => {
        const local = new Vector3().fromArray(definition.center);
        // Unequal suspension heights persist on a parked road shoulder.
        if (i >= 4) local.y += (i - 6) * .012;
        const wheel = i >= 4 ? parkedWorld(local) : origin.localToWorld(local.clone());
        const sample = cab.worldToLocal(wheel.clone());
        rig.unbend(sample, ids[i]);
        near(sample, local.clone().sub(shift));
        pivot.position.y = sample.y + vehicle.originY;
        near(pivot.getWorldPosition(new Vector3()), wheel);
      });
    }
    rig.update([28, -4, 3], vehicle.originY, undefined, cab);
    assert.equal(rig.parked.value, false);
    near(hitch.clone().applyMatrix4(rig.matrix), hitch);
    const point = new Vector3().fromArray(definitions[5].center);
    point.y -= .012;
    near(hubs[5].pivot.getWorldPosition(new Vector3()), origin.localToWorld(point.applyMatrix4(rig.matrix)));
    rig.update(undefined, vehicle.originY);
    near(hubs[5].pivot.getWorldPosition(new Vector3()), origin.localToWorld(hubs[5].pivot.position.clone()));
  });

  if (file) test(id + " installed model moves the rear wall and keeps the windshield on the cab", async () => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const root = (await loadVehicleGeometry(await readFile(file))).scene, steering = new Group();
    const hubs = vehicle.wheels.length ? definitions.map(definition => {
      const wheel = root.getObjectByName(PropertyBinding.sanitizeNodeName(definition.name));
      const pivot = new Group();
      steering.add(pivot);
      pivot.add(wheel);
      return { definition, pivot };
    }) : splitRoadWheels(root, id, steering);
    const rig = mountSemiTrailer(root, id, steering, hubs);
    root.updateMatrixWorld(true);
    const points = [];
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      const { index, attributes: { position } } = mesh.geometry;
      const local = new Vector3();
      for (let i = 0; i < (index?.count ?? position.count); i++) {
        local.fromBufferAttribute(position, index?.getX(i) ?? i);
        const point = local.clone().applyMatrix4(mesh.matrixWorld);
        if (point.y > 1.5 && (point.z < -2 || point.z > vehicle.frontAxle))
          points.push({ mesh, point, local: local.clone() });
      }
    });
    assert.ok(points.some(p => p.point.z < 0) && points.some(p => p.point.z > 0));
    rig.update([35, 0, 0], vehicle.originY);
    root.updateMatrixWorld(true);
    for (const { mesh, point, local } of points)
      near(local.applyMatrix4(mesh.matrixWorld), point.z < 0 ? point.applyMatrix4(rig.matrix) : point);
  });
}
