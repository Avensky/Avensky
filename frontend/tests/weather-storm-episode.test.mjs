import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SnapshotDecoder } from '../src/net/snapshotDecoder.ts';
import { activeHurricane, isStormEvent, nearbyHurricane } from '../src/world/stormEvent.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/compact-snapshot-v3.json', import.meta.url), 'utf8'));
const key = fixture.keyframe;
const { world_id, base_id, version } = key;
const map = { map_id: 'binational_practice', combat_world_id: world_id, map_revision: 'a'.repeat(64), combat_allowed: false };
const event = {
  world_id, map_revision: map.map_revision, event_id: 'hurricane-bin-barrio-approach-0-test-0',
  route_id: 'bin-barrio-approach-0', anchor: [87.8852, 2.9051, 134.74215], kind: 'hurricane',
  starts_at: 618, phase: 'warning', registration_ends_at: 638, phase_ends_at: 638, ends_at: 699,
};
const eye = { ...event, phase: 'eye', phase_ends_at: 663 };
const timing = storm => storm ? { ...key.data[6], storm_event: storm } : key.data[6];
const delta = (s, storm) => ({ type: 'snapshot_delta', world_id, base_id, version,
  patch: [1, 67, 0, [0, s * 60], [0, s], [0, timing(storm)]] });
const motion = snapshot => ({ connected: true, room_id: world_id, snapshot });

test('a late driver, reconnect and a skipped delta agree on the same hurricane', () => {
  const first = new SnapshotDecoder(), late = new SnapshotDecoder();
  const frame = structuredClone(key);
  frame.data[1] = 625;
  frame.data[6] = timing(event);
  const initial = first.decode(frame).data;
  assert.deepEqual(activeHurricane(motion(initial), map), event);
  assert.equal(initial.server_timing.storm_event, undefined);
  const current = first.decode(delta(656, eye)).data;
  assert.deepEqual(activeHurricane(motion(current), map), eye);
  assert.equal(late.decode(delta(656, eye)), null);
  assert.equal(late.takeResyncRequest(), true);
  late.decode(frame);
  assert.deepEqual(late.decode(delta(656, eye)).data.storm_event, current.storm_event);
  first.reset();
  assert.equal(first.decode(delta(656, eye)), null);
  const fresh = structuredClone(frame);
  fresh.data[1] = 656;
  fresh.data[6] = timing(eye);
  fresh.base_id++;
  assert.deepEqual(first.decode(fresh).data.storm_event, eye);
  assert.equal(first.decode(delta(656, eye)), null);
  assert.equal(late.decode(delta(700)).data.storm_event, undefined);
});

test('the bulletin binds to the admitted room, deck, time and revision', () => {
  const state = motion({ simulation_time_s: 625, storm_event: event });
  assert.equal(activeHurricane(state, map), event);
  for (const changed of [{ combat_world_id: 0 }, { combat_allowed: true },
    { map_id: 'harbor_gate' }, { map_revision: 'b'.repeat(64) }]) {
    assert.equal(activeHurricane(state, { ...map, ...changed }), null);
  }
  assert.equal(activeHurricane({ ...state, connected: false }, map), null);
  assert.equal(activeHurricane(motion({ ...state.snapshot, match_state: {} }), map), null);
  assert.equal(activeHurricane(motion({ ...state.snapshot, simulation_time_s: 638 }), map), null);
  assert.match(nearbyHurricane(event, event.anchor, 625), /13s.*Mission Log/);
  assert.match(nearbyHurricane(eye, event.anchor, 656), /Second wall/);
  assert.equal(nearbyHurricane(event, [88, 12, 135], 625), null);
  assert.equal(nearbyHurricane(event, [588, 3, 135], 625), null);
  assert.equal(nearbyHurricane(event, event.anchor, 638), null);
});

test('invalid timing and stale storm metadata cannot enter the compact baseline', () => {
  assert.equal(isStormEvent(event, 625), true);
  for (const changed of [{ phase: 'done' }, { phase: 'eye' }, { map_revision: 'old' },
    { anchor: [0, Infinity, 0] }, { starts_at: 630 }, { phase_ends_at: 620 }, { ends_at: 630 }]) {
    const damaged = { ...event, ...changed };
    assert.equal(isStormEvent(damaged, 625), false);
    const decoder = new SnapshotDecoder();
    decoder.decode(key);
    assert.equal(decoder.decode(delta(625, damaged)), null);
    assert.equal(decoder.takeResyncRequest(), true);
  }
  const decoder = new SnapshotDecoder();
  decoder.decode(key);
  assert.equal(decoder.decode(delta(625, { ...event, world_id: world_id + 1 })), null);
});
