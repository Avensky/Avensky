import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readProgress, trialLine, clearStormRoute } from '../src/world/stormTrial.ts';
import { SnapshotDecoder } from '../src/net/snapshotDecoder.ts';
import { tornadoMapFraction, tornadoCountdown, tornadoAt, surfaceWeatherAt } from '../src/world/tornadoTrack.ts';
import { routeConflict, stripTrack, universityPreviewConflict } from '../src/worldBuilder/document/tornadoRoute.ts';
import { activeStorm, activeHurricane, isStormEvent, nearbyHurricane } from '../src/world/stormEvent.ts';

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

const refuge = {
  turn: [249.44323, 4.83529, 245.50030],
  bays: [[227.18012, 4.83574, 252.20350], [247.31498, 4.83574, 268.65304]],
  radius: 4, hold_seconds: 2, secure_by: 663.11,
};
const trial = { ...event, ends_at: 709, refuge };

test('the MTS turn and both off-road bays survive a compact snapshot', () => {
  const decoder = new SnapshotDecoder();
  decoder.decode(key);
  assert.deepEqual(decoder.decode(delta(625, trial)).data.storm_event.refuge, refuge);
  for (const bad of [null, { ...refuge, secure_by: 637 }, { ...refuge, secure_by: 710 }, { ...refuge, radius: 999 },
    { ...refuge, turn: [0, 0] }, { ...refuge, bays: [refuge.bays[0]] }, { ...refuge, hold_seconds: 0 }]) {
    assert.equal(isStormEvent({ ...trial, refuge: bad }, 625), false);
  }
});

test('the HUD waits for a matching server receipt and cannot infer survival from a timer', () => {
  const receipt = { event_id: event.event_id, registered: true, held_ms: 0, result: null, confirming: false };
  const progress = readProgress(event.event_id, receipt);
  assert.match(trialLine(trial, progress, 625), /either ring.*39s/);
  assert.match(trialLine(trial, { ...progress, held_ms: 1200 }, 655), /1.2 \/ 2 s/);
  assert.match(trialLine(trial, { ...progress, held_ms: 2000 }, 680), /Stay until all clear/);
  const clear = { ...trial, phase: 'all_clear', phase_ends_at: 709 };
  assert.match(trialLine(clear, { ...progress, held_ms: 2000 }, 703), /Confirming/);
  assert.match(trialLine(clear, { ...progress, result: 'survived' }, 703), /survived/);
  assert.match(trialLine(clear, { ...progress, result: 'missed' }, 703), /incomplete/);
  assert.equal(trialLine(trial, { ...progress, registered: false }, 625), '');
  assert.equal(trialLine(event, progress, 625), '');
  for (const changed of [{ event_id: 'old' }, { held_ms: -1 }, { result: 'paid' },
    { registered: false, result: 'survived' }, { confirming: 1 }]) {
    assert.throws(() => readProgress(event.event_id, { ...receipt, ...changed }));
  }
});

test('retiring the bulletin preserves any personal or newer route', () => {
  assert.equal(clearStormRoute({ stormEventId: 'a' }, 'a'), true);
  for (const destination of [null, { x: 4, z: 7 }, { stormEventId: 'b' }]) {
    assert.equal(clearStormRoute(destination, 'a'), false);
  }
});

const pieces = JSON.parse(readFileSync(new URL('../../avenlab-server/src/assets/university-tornado-trial.json', import.meta.url)));
const [sand] = pieces;
const { from, to, y } = stripTrack(sand, false);
const path = { from, to, y };
const gates = [[606.163488, 30.787591, -460.415798], [684.143774, 31.257027, -462.169369]];
const escape = { from, to, gates, radius: 10 };
const tornado = { ...event, kind: 'tornado', route_id: sand.id, event_id: 'tornado-university-storm-sand-test-0',
  starts_at: 982, registration_ends_at: 994, phase_ends_at: 994, ends_at: 1050, escape,
  anchor: [sand.position[0], y, sand.position[2]] };

test('University rehearsal checks both directions without replacing the installed district', () => {
  const district = JSON.parse(readFileSync(new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json', import.meta.url)));
  const doc = district.authored_layout;
  assert.ok(!doc.tornadoRoute && !doc.objects.some(o => o.id === sand.id));
  const preview = { ...doc, objects: [...doc.objects, ...pieces] };
  assert.equal(universityPreviewConflict(preview, sand), null);
  const missing = { ...preview, objects: preview.objects.filter(o => o.id !== 'bin-mid-city-5') };
  assert.match(universityPreviewConflict(missing, sand), /changed/);
  const theta = sand.yaw * Math.PI / 180;
  const barrier = { ...sand, id: 'test-curb', name: 'Barrier', size: [6, 1, .16],
    position: [sand.position[0] + 10.75 * Math.sin(theta), y, sand.position[2] + 10.75 * Math.cos(theta)] };
  assert.match(universityPreviewConflict({ ...preview, objects: [...preview.objects, barrier] }, sand), /Barrier/);
  for (const reverse of [true, false]) {
    const route = { objectId: sand.id, reverse };
    assert.equal(routeConflict(preview, district, route), null);
    const blocked = { ...sand, id: 'blocked', name: 'Obstacle' };
    assert.match(routeConflict({ ...preview, objects: [...preview.objects, blocked] }, district, route), /Obstacle/);
    const track = stripTrack(sand, reverse);
    for (const [s, fraction] of [[981.99, null], [982, 0], [994, 0], [1014, .5], [1034, null], [2214, .5]]) {
      assert.equal(tornadoMapFraction(track, s), fraction);
    }
    const middle = tornadoAt(track, 1014);
    assert.ok(Math.hypot(middle.x - tornado.anchor[0], middle.z - tornado.anchor[2]) < .001);
    for (const [x, height, z] of gates) {
      for (let s = 994; s <= 1034; s += .25) {
        assert.deepEqual(surfaceWeatherAt(track, s, x, z, height), surfaceWeatherAt(false, s, x, z, height));
      }
    }
    assert.equal(tornadoCountdown(track, 987, middle.x, y + 6, middle.z), null);
  }
  assert.equal(tornadoMapFraction(false, 1014), null);
});

test('University warning, crossing and retraction follow the admitted strip in compact frames', () => {
  const decoder = new SnapshotDecoder();
  decoder.decode(key);
  for (const [seconds, phase, phase_ends_at] of [[991, 'warning', 994], [1014, 'crossing', 1034],
    [1035, 'lifting', 1042], [1042, 'all_clear', 1050]]) {
    const next = { ...tornado, phase, phase_ends_at };
    const state = motion(decoder.decode(delta(seconds, next)).data);
    assert.deepEqual(activeStorm(state, { ...map, tornado_route: path }), next);
    assert.equal(activeStorm(state, map), null);
    assert.equal(activeStorm(state, { ...map, tornado_route: { from: to, to: from, y } }), null);
    assert.equal(activeHurricane(state, { ...map, tornado_route: path }), null);
  }
  assert.match(nearbyHurricane(tornado, tornado.anchor, 991), /Touchdown in 3s/);
  for (const bad of [{ refuge }, { escape: null }, { escape: { ...escape, gates: [gates[0]] } },
    { escape: { ...escape, radius: 25 } }, { escape: { ...escape, to: [0, NaN] } },
    { phase: 'eye' }, { ends_at: 1080 }, { route_id: event.route_id }]) {
    assert.equal(isStormEvent({ ...tornado, ...bad }, 990), false);
  }
});

test('University exit progress needs a private receipt before the all clear', () => {
  const receipt = { event_id: tornado.event_id, registered: true, held_ms: 0, result: null, confirming: false, escaped: false };
  const progress = readProgress(tornado.event_id, receipt);
  assert.match(trialLine(tornado, progress, 990), /mint gate.*44s/);
  assert.match(trialLine(tornado, { ...progress, escaped: true }, 990), /Stay off/);
  assert.match(trialLine({ ...tornado, phase: 'all_clear' }, progress, 1043), /Confirming/);
  assert.match(trialLine(tornado, { ...progress, result: 'survived' }, 1043), /Tornado survived/);
  assert.throws(() => readProgress(tornado.event_id, { ...receipt, escaped: 1 }));
});

test('Logan debris arrives once per disabled source, rejects stale or impossible transforms and clears on repair',()=>{
  const item = { id:'logan-court-mail-1', center:[67,3.7,155], rotation:[0,0,0,1],
    stage:'airborne', cargo_id:'event/logan-court-mail-1/mail' };
  const view={ world_id, map_revision:map.map_revision, pieces:[item] };
  const frame=(storm_debris,health=0)=>{
    const packet=structuredClone(key);
    packet.data[5]={[item.id]:health};
    packet.data[6]={...key.data[6],storm_debris};
    return packet;
  };
  const decoder=new SnapshotDecoder();
  const a=decoder.decode(frame(view)).data;
  assert.deepEqual(a.storm_debris,view);
  assert.equal(a.server_timing.storm_debris,undefined);
  // This delta changes one center coordinate on the immutable keyframe.
  const next={type:'snapshot_delta',world_id,base_id,version,
    patch:[1,65,0,[0,key.data[0]+2],[2,{storm_debris:[2,{pieces:[1,1,0,[2,{center:[1,2,0,[0,4.9]]}]]}]}]]};
  assert.deepEqual(decoder.decode(next).data.storm_debris.pieces[0],{...item,center:[67,4.9,155]});
  assert.equal(a.storm_debris.pieces[0].center[1],3.7);
  for(const bad of [{pieces:[item,item]},{world_id:world_id+1},{map_revision:'stale'},
    ...[{rotation:[0,0,0,0]},{id:'protected'},{center:[Infinity,0,0]},{stage:'unverified'},
      {cargo_id:'different'}].map(p=>({pieces:[{...item,...p}]}))]) {
    assert.equal(new SnapshotDecoder().decode(frame({...view,...bad})),null);
  }
  assert.equal(new SnapshotDecoder().decode(frame(view,100)),null);
  const repaired=structuredClone(key);
  repaired.base_id++;
  assert.equal(decoder.decode(repaired).data.storm_debris,undefined);
});
