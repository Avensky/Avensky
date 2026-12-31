import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BoxGeometry, Group, Mesh, Scene, Vector3 } from "three";
import { canServiceHood } from "../src/game/hub/hoodService.ts";
import { decodeCompactSnapshot } from "../src/net/compactSnapshot.ts";
import { SnapshotDecoder } from "../src/net/snapshotDecoder.ts";
import { createRoadParts } from "../src/vehicles/damage/roadParts.ts";

const loose = 2 << 12, gone = 3 << 12;
const fixture = () => JSON.parse(readFileSync(new URL("./fixtures/compact-snapshot-v3.json", import.meta.url), "utf8"));

test("only matching, unique hood readings reach the named road vehicle", () => {
  const { keyframe } = fixture();
  const timing = keyframe.data[6];
  const decode = (mask, hood) => {
    keyframe.data[6] = { ...timing, road_parts: [[1, mask]], hood };
    return decodeCompactSnapshot(keyframe);
  };
  for (const value of [1, 4, 80, 81, 82]) {
    const mask = (value === 82 ? gone : loose) | 0x320;
    const { entities, server_timing } = decode(mask, [[1, value]]).data;
    assert.equal(entities[0].health.hood, undefined);
    assert.equal(entities[1].health.hood, value);
    assert.equal(entities[1].health.road_parts, mask);
    assert.deepEqual(server_timing, timing);
  }
  for (const hood of [null, {}, [1], [[1]], [[1, 1, 1]], [[-1, 4]], [[1.5, 4]], [[3, 4]], [[0, 4]],
    [[1, 1], [1, 1]], [[1, -1]], [[1, 0]], [[1, 82]], [[1, NaN]], [[1, 3.5]], [[1, "4"]]]) {
    assert.equal(decode(loose, hood), null);
  }
  for (const mask of [1 << 12, gone]) assert.equal(decode(mask, [[1, 81]]), null);
  assert.equal(decode(gone, [[1, 83]]), null);
  assert.equal(decode(loose, undefined).data.entities[1].health.hood, undefined);
});

test("angles and tie-downs change without mask churn and disappear on repair", () => {
  const { keyframe } = fixture(), decoder = new SnapshotDecoder();
  const { version, world_id, base_id } = keyframe;
  const timing = keyframe.data[6];
  const lifted = { ...timing, road_parts: [[1, loose]], hood: [[1, 47]] };
  keyframe.data[6] = lifted;
  const delta = data => ({ type: "snapshot_delta", version, world_id, base_id,
    patch: data ? [1, 1 << 6, 0, [0, data]] : null });
  const reading = packet => decoder.decode(packet).data.entities[1].health.hood;
  assert.equal(reading(keyframe), 47);
  assert.equal(reading(delta({ ...lifted, hood: [[1, 81]] })), 81);
  assert.equal(reading(delta(timing)), undefined);
  assert.equal(reading(delta(null)), 47);
});

function setup() {
  const root = new Group(), scene = new Scene();
  const hood = new Mesh(new BoxGeometry(1.4, .06, 1.2));
  hood.position.set(0, .78, 1.4);
  scene.add(root);
  root.add(hood);
  const rig = createRoadParts(root, { hood: [hood] }, scene);
  const edge = z => hood.localToWorld(new Vector3(0, 0, z));
  const angle = () => {
    const axis = edge(.6).sub(edge(-.6));
    return Math.atan2(axis.y, axis.z) * 180 / Math.PI;
  };
  return { root, scene, hood, rig, edge, angle };
}

test("a late join shows the current hinge angle, then smooths snapshots around the same cowl", () => {
  const { root, hood, rig, edge, angle } = setup();
  const rear = edge(-.6);
  rig.update(loose, 0, 0, 80);
  assert.ok(Math.abs(angle() - 80) < 1e-5);
  rig.update(loose, 1 / 60, 0, 4);
  assert.ok(angle() > 4 && angle() < 80);
  assert.ok(rear.distanceTo(edge(-.6)) < 1e-6);
  for (let i = 0; i < 60; ++i) rig.update(loose, 1 / 60, 0, 4);
  assert.ok(Math.abs(angle() - 4) < 1e-5);
  rig.update(loose, 0, 0, 81, 55);
  const strap = root.getObjectByName("hood-tie-down");
  assert.ok(strap?.isInstancedMesh);
  assert.ok(Math.abs(angle()) < 1e-5);
  let disposed = 0;
  strap.geometry.addEventListener("dispose", () => disposed++);
  rig.update(loose, .3, 0, 81, 55);
  assert.equal(root.getObjectByName("hood-tie-down"), strap);
  rig.update(loose, .1, 0, 12);
  assert.ok(angle() > 0);
  assert.equal(disposed, 1);
  assert.equal(strap.parent, null);
  rig.update(loose, 0, 0, 81);
  rig.update(0, .1);
  assert.equal(root.getObjectByName("hood-tie-down"), undefined);
  rig.dispose();
  assert.ok(hood.visible && hood.matrixAutoUpdate);
});

test("the sloped panel pivots at the high rear edge, and a slide carries the debris sideways", () => {
  const { root, rig, hood, scene, edge } = setup();
  const vertices = hood.geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) vertices.setY(i, vertices.getY(i) - .18 * vertices.getZ(i));
  const cowl = hood.localToWorld(new Vector3(0, .108, -.6));
  rig.update(loose, 0, 0, 67, 20);
  assert.ok(hood.localToWorld(new Vector3(0, .108, -.6)).distanceTo(cowl) < 1e-6);
  assert.ok(edge(.6).y > 1.5);
  root.position.x = -.25;
  rig.update(gone, 0, 0, undefined, 20);
  const panel = scene.getObjectByName("road-debris-hood");
  const start = panel.position.clone();
  rig.update(gone, .1, 0);
  assert.ok(panel.position.x < start.x - 1.5);
  rig.dispose();
});

test("a tossed hood goes to the side, a wind loss keeps momentum and drag slows it behind the car", () => {
  for (const toss of [true, false]) {
    const { rig, hood, scene } = setup();
    const speed = toss ? 0 : 30, reading = toss ? 82 : undefined;
    rig.update(loose, 0, 0, toss ? 4 : 80);
    const start = hood.getWorldPosition(new Vector3());
    rig.update(gone, 0, 0, reading, speed);
    const panel = scene.getObjectByName("road-debris-hood");
    assert.ok(!hood.visible && panel.position.distanceTo(start) < 1e-6);
    const advance = () => { for (let i = 0; i < 15; ++i) rig.update(gone, 1 / 60, 0, reading, speed); };
    advance();
    const first = panel.position.clone().sub(start);
    advance();
    const second = panel.position.clone().sub(start).sub(first);
    assert.ok(first.y > 0 && second.y < first.y);
    if (toss) assert.ok(first.x + second.x > 1.6 && first.z < 1);
    else assert.ok(first.z > second.z && second.z > 0 && first.z + second.z < speed / 2);
    rig.update(undefined, .1);
    assert.ok(hood.visible && !panel.parent);
    rig.update(gone, 0, 0, reading, speed);
    assert.equal(scene.getObjectByName("road-debris-hood"), undefined);
    rig.dispose();
  }
});

test("only the grounded owner beside the front of a stationary, upright car can handle a loose hood", () => {
  const actor = { id: "self", feet: [10, 0, 12.7], grounded: true };
  const car = { id: "self", position: [10, .5, 10], rotation: [0, 0, 0, 1], speed: 0,
    health: { road_parts: loose, hood: 4 } };
  assert.equal(canServiceHood(actor, car), true);
  assert.equal(canServiceHood(undefined, car), false);
  assert.equal(canServiceHood(actor, null), false);
  for (const mod of [{ id: "other" }, { feet: [10, 0, 8] }, { feet: [10, 3, 12] },
    { grounded: false }, { transition: {} }, { taxi: {} }]) {
    assert.equal(canServiceHood({ ...actor, ...mod }, car), false);
  }
  for (const mod of [{ speed: -.26 }, { speed: NaN }, { rotation: [1, 0, 0, 0] }, { health: null },
    { health: { road_parts: loose } }, { health: { road_parts: loose, hood: 81 } },
    { health: { road_parts: gone, hood: 82 } }, { health: { ...car.health, defeated: true } }]) {
    assert.equal(canServiceHood(actor, { ...car, ...mod }), false);
  }
  const turned = { ...car, rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] };
  assert.equal(canServiceHood(actor, turned), false);
  assert.equal(canServiceHood({ ...actor, feet: [12.7, 0, 10] }, turned), true);
});

test("a pileup still shows the departing hood without increasing the shared debris cap", () => {
  const scene = new Scene();
  const part = name => {
    const root = new Group(), panel = new Mesh(new BoxGeometry(1, .1, 1));
    root.add(panel);
    scene.add(root);
    const rig = createRoadParts(root, { [name]: [panel] }, scene);
    rig.update(0, .01);
    return rig;
  };
  const debris = () => scene.children.filter(child => child.name.startsWith("road-debris-"));
  const mirrors = Array.from({ length: 8 }, () => part("left"));
  for (const rig of mirrors) rig.update(3, .01);
  assert.equal(debris().length, 8);
  const hood = part("hood");
  hood.update(loose, .01, 0, 80);
  hood.update(gone, .01, 0);
  assert.ok(scene.getObjectByName("road-debris-hood"));
  assert.equal(debris().length, 8);
  for (const rig of mirrors) {
    rig.update(3, .01);
    rig.dispose();
  }
  assert.equal(debris().length, 1);
  hood.dispose();
  assert.equal(debris().length, 0);
});
