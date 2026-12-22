// Inactive source-only GE02 visual fixture. No private models, scene registration,
// network admission, local prediction, or production renderer hooks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';

const openAngle = Math.fround(-Math.PI / 2);
const fields = ['room_id', 'map_id', 'map_revision', 'owner_id', 'door_id', 'manifest_sha', 'static_sha', 'installation_generation'];
const stateFields = ['sequence', 'tick', 'angle', 'target_open', 'blocked'];
const count = n => Number.isSafeInteger(n) && n >= 0;
function exactFields(value, names) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(key => Object.hasOwn(value, key));
}
function canonicalScope(scope) {
  if (!exactFields(scope, fields) || !count(scope.room_id) ||
      !count(scope.installation_generation) || scope.installation_generation === 0 ||
      !fields.slice(1, -1).every(key => typeof scope[key] === 'string' && /^[\x20-\x7e]+$/.test(scope[key]))) {
    throw new Error('invalid fixture scope');
  }
  // Same field order as Rust ConfirmedDoorScope serde declaration.
  return JSON.stringify(Object.fromEntries(fields.map(key => [key, scope[key]])));
}
const scopeDigest = scope => createHash('sha256').update(canonicalScope(scope)).digest('hex');
function decodeState(s) {
  if (!exactFields(s, stateFields) || !count(s.sequence) || s.sequence === 0 || !count(s.tick) ||
      typeof s.angle !== 'number' || !Number.isFinite(s.angle) || s.angle > 0 ||
      Math.fround(s.angle) < openAngle || typeof s.target_open !== 'boolean' || typeof s.blocked !== 'boolean') {
    throw new Error('invalid fixture state');
  }
  // Rust Real is f32. serde_json may emit -1.5707964 at the open endpoint.
  return {sequence: s.sequence, tick: s.tick, angle: Math.fround(s.angle),
    target_open: s.target_open, blocked: s.blocked};
}
function visualReplica(expectedScope, mall, hingeSource, leafTemplate) {
  const scope = canonicalScope(expectedScope);
  const digest = scopeDigest(expectedScope);
  if (mall.scale.x !== 1 || mall.scale.y !== 1 || mall.scale.z !== 1 ||
      !hingeSource.every(Number.isFinite)) throw new Error('invalid rigid placement');
  const pivot = new Group();
  pivot.position.fromArray(hingeSource);
  const leaf = leafTemplate.clone(true);
  // Geometry/materials are shared immutable resources; transforms are not.
  pivot.add(leaf);
  pivot.visible = false; // Never expose a guessed pose before a full baseline.
  mall.add(pivot);
  let state = null;
  function apply(next) {
    const decoded = decodeState(next);
    if (state && (decoded.sequence < state.sequence || decoded.tick < state.tick))
      throw new Error('stale fixture snapshot');
    if (state && decoded.sequence === state.sequence) {
      if (stateFields.some(key => decoded[key] !== state[key]))
        throw new Error('conflicting fixture sequence');
      return;
    }
    // No extrapolation from target_open; blocked or in-progress angles remain exact.
    pivot.rotation.y = decoded.angle;
    state = decoded;
    pivot.visible = true;
  }
  return {
    pivot, leaf,
    get state() { return state && {...state}; },
    full(packet) {
      if (!exactFields(packet, ['scope', 'state']) || canonicalScope(packet.scope) !== scope)
        throw new Error('wrong full fixture scope');
      apply(packet.state);
    },
    compact(packet) {
      if (!state || !Array.isArray(packet) || packet.length !== 6 || packet[0] !== digest)
        throw new Error('compact fixture requires full baseline');
      const [, sequence, tick, angle, target_open, blocked] = packet;
      apply({sequence, tick, angle, target_open, blocked});
    },
    detach() { pivot.removeFromParent(); }, // Shared resources are not disposed here.
  };
}
const scope = {room_id: 7, map_id: 'binational_practice', map_revision: 'map-v1',
  owner_id: 'mall-a', door_id: 'GE02', manifest_sha: 'manifest-v1', static_sha: 'static-v1', installation_generation: 1};
const closed = {sequence: 1, tick: 17, angle: 0, target_open: true, blocked: true};
const opened = {sequence: 2, tick: 18, angle: -1.5707964, target_open: true, blocked: false};
const full = (state, binding = scope) => ({scope: binding, state});
const compact = (state, binding = scope) => [scopeDigest(binding), ...stateFields.map(key => state[key])];

function fixture() {
  const template = new Group();
  const mesh = new Mesh(new BoxGeometry(0.04, 2, 1), new MeshBasicMaterial());
  mesh.position.set(0, 1, -0.5);
  template.add(mesh);
  return template;
}
const close = (a, b) => assert.ok(a.distanceTo(b) < 1e-6, a.toArray() + ' != ' + b.toArray());

test('GE02 fixture: cloned leaf transforms follow the native hinge on three placements', () => {
  for (const yaw of [0, 0.71, -1.2]) {
    const template = fixture();
    const mall = new Group();
    mall.position.set(24, 5, -36);
    mall.rotation.y = yaw;
    const replica = visualReplica(scope, mall, [1, 0, 2], template);
    assert.equal(replica.pivot.visible, false);
    replica.full(full(closed));
    const sample = new Vector3(0, 0, -0.5);
    for (const s of [closed, opened, {...closed, sequence: 3, tick: 19, angle: -0.42}]) {
      replica.full(full(s));
      mall.updateMatrixWorld(true);
      const point = replica.leaf.children[0].localToWorld(sample.clone());
      // Independent analytic equivalent to native mall * hinge * Y(angle).
      const a = Math.fround(s.angle);
      const local = new Vector3(1 - Math.sin(a), 1, 2 - Math.cos(a));
      const expected = new Vector3(24 + local.x * Math.cos(yaw) + local.z * Math.sin(yaw),
        5 + local.y, -36 - local.x * Math.sin(yaw) + local.z * Math.cos(yaw));
      close(point, expected);
      assert.equal(replica.pivot.visible, true);
    }
    assert.equal(template.parent, null);
    assert.equal(template.rotation.y, 0);
  }
});

test('GE02 fixture: separate players and late receiver share only immutable resources', () => {
  const template = fixture();
  const a = visualReplica(scope, new Group(), [1, 0, 2], template);
  const b = visualReplica(scope, new Group(), [1, 0, 2], template);
  const late = visualReplica(scope, new Group(), [1, 0, 2], template);
  assert.notEqual(a.leaf, b.leaf);
  assert.notEqual(a.leaf.children[0], b.leaf.children[0]);
  assert.equal(a.leaf.children[0].geometry, b.leaf.children[0].geometry);
  assert.equal(a.leaf.children[0].material, b.leaf.children[0].material);
  assert.throws(() => late.compact(compact(opened)));
  a.full(full(closed)); b.full(full(closed));
  a.compact(compact(opened));
  assert.equal(a.pivot.rotation.y, openAngle);
  assert.equal(b.pivot.rotation.y, 0);
  assert.equal(b.state.blocked, true);
  b.full(full(opened)); late.full(full(opened));
  assert.deepEqual(a.state, late.state);
  a.compact(compact(opened)); // idempotent
  a.detach();
  assert.equal(a.pivot.parent, null);
  assert.notEqual(b.pivot.parent, null);
  assert.equal(template.children[0].geometry, b.leaf.children[0].geometry);
});

test('GE02 fixture: malformed and stale packets do not change the visual', () => {
  const replica = visualReplica(scope, new Group(), [1, 0, 2], fixture());
  replica.full(full(opened));
  for (const key of fields) {
    const wrong = {...scope, [key]: key === 'room_id' ? 8 : key === 'installation_generation' ? 2 : 'wrong'};
    assert.throws(() => replica.full(full(opened, wrong)));
    assert.throws(() => replica.compact(compact(opened, wrong)));
  }
  for (const s of [closed, {...opened, angle: 0}, {...opened, sequence: 3, tick: 16},
    {...opened, sequence: 3, angle: NaN}, {...opened, sequence: 3, angle: 0.1},
    {...opened, sequence: 3, angle: -2}, {...opened, sequence: 3, blocked: 'false'},
    {...opened, sequence: Number.MAX_SAFE_INTEGER + 1}, {...opened, sequence: 3, tick: -1}]) {
    assert.throws(() => replica.full(full(s)));
  }
  assert.deepEqual(replica.state, decodeState(opened));
  assert.equal(replica.pivot.rotation.y, openAngle);
  const scaled = new Group(); scaled.scale.x = 2;
  assert.throws(() => visualReplica(scope, scaled, [1, 0, 2], fixture()));
});

test('GE02 fixture: replaced generation requires a new full baseline', () => {
  const next = {...scope, installation_generation: 2};
  const replica = visualReplica(next, new Group(), [1, 0, 2], fixture());
  assert.throws(() => replica.full(full(opened)));
  assert.throws(() => replica.compact(compact(closed, next)));
  replica.full(full(closed, next));
  assert.throws(() => replica.compact(compact(opened)));
  assert.throws(() => replica.full(full(opened)));
  assert.equal(replica.pivot.rotation.y, 0);
  replica.compact(compact(opened, next));
  assert.equal(replica.pivot.rotation.y, openAngle);
  for (const installation_generation of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => canonicalScope({...scope, installation_generation}));
  }
});

// The server CI job writes this receipt from the same isolated native Rapier
// room test that checks the actual leaf collider before publishing a snapshot.
// The frontend-only placement job still runs the three independent tests above.
const nativeReceiptPath = process.env.GE02_NATIVE_WIRE_RECEIPT;
test('GE02 fixture: actual Rust wire and collider witnesses agree with independent visual replicas', {
  skip: !nativeReceiptPath && 'native receipt is produced by the server CI job',
}, () => {
  const receipt = JSON.parse(readFileSync(nativeReceiptPath, 'utf8'));
  assert.equal(receipt.schema, 'ge02-native-wire-fixture-v1');
  const held = receipt.held_full;
  const moved = receipt.moved_full;
  const wire = receipt.moved_compact;
  const binding = held.scope;
  // These are the trusted test harness identity fields, not client admission.
  assert.equal(binding.room_id, 7);
  assert.equal(binding.installation_generation, 1);
  assert.equal(binding.map_id, 'binational_practice');
  assert.equal(binding.owner_id, 'south-bay-plaza-bonita-mall');
  assert.deepEqual(moved.scope, binding);
  assert.deepEqual(wire, [scopeDigest(binding), ...stateFields.map(k => moved.state[k])]);
  assert.equal(held.state.sequence, 1);
  assert.equal(moved.state.sequence, 3);
  assert.equal(held.state.angle, 0);
  assert.equal(held.state.target_open, true);
  assert.equal(held.state.blocked, true);
  assert.equal(moved.state.target_open, true);
  assert.equal(moved.state.blocked, false);
  assert.ok(moved.state.angle < 0);
  // Same synthetic game tick, distinct confirmed transactions.
  assert.equal(moved.state.tick, held.state.tick);
  const finiteArray = (a, length) => Array.isArray(a) && a.length === length && a.every(Number.isFinite);
  assert.ok(finiteArray(receipt.hinge_position, 3));
  assert.ok(finiteArray(receipt.hinge_quaternion_xyzw, 4));
  assert.ok(Math.abs(Math.hypot(...receipt.hinge_quaternion_xyzw) - 1) < 1e-5);
  const template = fixture();
  function client() {
    const root = new Group();
    root.position.fromArray(receipt.hinge_position);
    root.quaternion.fromArray(receipt.hinge_quaternion_xyzw).normalize();
    return visualReplica(binding, root, [0, 0, 0], template);
  }
  const samples = [[0, 0, 0], [0, 1, -0.5], [0.1, 0, -1]];
  function matchesCollider(replica, witnesses) {
    assert.ok(Array.isArray(witnesses) && witnesses.length === samples.length);
    for (const [i, sample] of samples.entries()) {
      assert.ok(finiteArray(witnesses[i], 3));
      const observed = replica.pivot.localToWorld(new Vector3(...sample));
      const expected = new Vector3(...witnesses[i]);
      // Rust positions are f32 at the installed world anchor; account for
      // rounding at large coordinates, not a loose angular-error tolerance.
      const tolerance = Math.max(0.0001, Math.max(...witnesses[i].map(Math.abs)) * 2 ** -21);
      assert.ok(observed.distanceTo(expected) <= tolerance,
        'native/visual point mismatch: ' + observed.toArray() + ' != ' + witnesses[i]);
    }
  }
  const a = client(), b = client(), reconnect = client();
  assert.throws(() => reconnect.compact(wire));
  a.full(held); b.full(held);
  matchesCollider(a, receipt.held_world_points);
  matchesCollider(b, receipt.held_world_points);
  a.compact(wire);
  matchesCollider(a, receipt.moved_world_points);
  matchesCollider(b, receipt.held_world_points);
  b.full(moved); reconnect.full(moved);
  for (const replica of [a, b, reconnect]) {
    matchesCollider(replica, receipt.moved_world_points);
    assert.deepEqual(replica.state, decodeState(moved.state));
    replica.compact(wire);
    assert.throws(() => replica.full(held));
    const wrong = [...wire]; wrong[0] = '0'.repeat(64);
    assert.throws(() => replica.compact(wrong));
    matchesCollider(replica, receipt.moved_world_points);
  }
});
