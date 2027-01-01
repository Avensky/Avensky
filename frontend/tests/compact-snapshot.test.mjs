import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {decodeCompactSnapshot} from '../src/net/compactSnapshot.ts';
import {SnapshotDecoder} from '../src/net/snapshotDecoder.ts';
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/compact-snapshot.json',import.meta.url),'utf8'));

test('production Rust compact fixture restores every field and exact numeric value',()=>{
 assert.deepEqual(decodeCompactSnapshot(fixture.compact),fixture.legacy);
 assert(JSON.stringify(fixture.compact).length<JSON.stringify(fixture.legacy).length*.65);
 // Each complete packet can decode independently after a lost update.
 assert.deepEqual(decodeCompactSnapshot(structuredClone(fixture.compact)),fixture.legacy);
});

test('masked updates are exact, immutable and recover after skipped updates',()=>{
 const decoder=new SnapshotDecoder(), original=JSON.stringify(fixture.keyframe);
 assert.deepEqual(decoder.decode(fixture.keyframe),fixture.legacy);
 assert.deepEqual(decoder.decode(fixture.delta),fixture.updated);
 assert.deepEqual(decoder.decode(fixture.return_delta),fixture.returned);
 assert.equal(JSON.stringify(fixture.keyframe),original,'decoding must not modify the shared baseline');
 const skipped=new SnapshotDecoder(); skipped.decode(fixture.keyframe);
 assert.deepEqual(skipped.decode(fixture.return_delta),fixture.returned);
 assert.deepEqual(skipped.decode(fixture.delta),fixture.updated,'each delta rebuilds from the baseline, not the last arrival');
});

test('remote BRZ appearance follows Coast changes and resets in compact snapshots', () => {
 const decoder = new SnapshotDecoder();
 const key = structuredClone(fixture.keyframe);
 const peer = packet => decoder.decode(packet, 'alpha').data.entities[1].appearance;
 assert.equal(key.data[3][1][2], 'brz');
 const stock = key.data[3][1][32];
 const fitted = { ...stock, coast_base: 'frs', coast_kit: 'v2' };
 // Entity list (3), remote player (1), appearance (32). Added/removed keys replace the object.
 const delta = appearance => ({ ...fixture.delta, patch: [1, 8, 0, [1, 2, 0, [1, 0, 1, [0, appearance]]]] });
 assert.deepEqual(peer(key), stock);
 assert.deepEqual(peer(delta(fitted)), fitted);
 assert.deepEqual(peer({ ...fixture.delta, patch: null }), stock);
 const equipped = structuredClone(key);
 equipped.data[3][1][32] = fitted;
 assert.deepEqual(peer(equipped), fitted);
 assert.deepEqual(peer(delta(stock)), stock);
 assert.deepEqual(key.data[3][1][32], stock);
});

test('missing baselines and corrupt masks request one resync and recover',()=>{
 const decoder=new SnapshotDecoder();
 assert.equal(decoder.decode(fixture.delta),null); assert(decoder.takeResyncRequest());
 assert.equal(decoder.decode(fixture.delta),null); assert(!decoder.takeResyncRequest());
 assert.deepEqual(decoder.decode(fixture.keyframe),fixture.legacy);
 assert.deepEqual(decoder.decode(fixture.delta),fixture.updated);
 for(const patch of [[1,0x80000000,0,[0,1]],[1,0,0,[0,1]],[1,-1,0],[2,{unknown:[0,1]}],[8]]) {
  decoder.decode(fixture.keyframe);
  assert.equal(decoder.decode({...fixture.delta,patch}),null);assert(decoder.takeResyncRequest());
 }
 decoder.decode(fixture.keyframe);
 assert.equal(decoder.decode({...fixture.delta,world_id:fixture.delta.world_id+1}),null);
 decoder.decode(fixture.keyframe);
 assert.equal(decoder.decode({...fixture.delta,base_id:fixture.delta.base_id+1}),null);
 decoder.reset();assert.equal(decoder.decode(fixture.delta),null);assert(decoder.takeResyncRequest());
});

test('boolean masks cover health, weapon controls and grounded wheels',()=>{
 for(let flags=0;flags<64;flags++) {
  const wire=structuredClone(fixture.compact);wire.data[3][0][33]=flags;wire.data[3][0][34]=5;
  const entity=decodeCompactSnapshot(wire).data.entities[0];
  assert.equal(entity.health.defeated,Boolean(flags&1));
  for(const [i,key] of ['enabled','fire','hull_locked','ram','impact_static'].entries())assert.equal(entity.combat[key],Boolean(flags&(2<<i)));
  assert.deepEqual(entity.wheels.map(w=>w.grounded),[true,false,true,false]);
 }
 for(const invalid of [-1,64,NaN]) {
  const wire=structuredClone(fixture.compact);wire.data[3][0][33]=invalid;assert.equal(decodeCompactSnapshot(wire),null);
 }
});

test('unknown versions and malformed tuples never reach game stores',()=>{
 for(const value of [null,{}, {...fixture.compact,version:99}, {...fixture.compact,world_id:1.5}, {...fixture.compact,data:[]}, {...fixture.compact,data:[0,0,0,{}]}]) assert.equal(decodeCompactSnapshot(value),null);
 const corrupt=structuredClone(fixture.compact);corrupt.data[3][0].pop();assert.equal(decodeCompactSnapshot(corrupt),null);
 const wheel=structuredClone(fixture.compact);wheel.data[3][0][26][0].pop();assert.equal(decodeCompactSnapshot(wheel),null);
 const decoded=decodeCompactSnapshot(fixture.compact);
 assert(!('assisted_target' in decoded.data.entities[1].combat));
 assert(!('panel' in decoded.data.entities[1].guard));
 assert(!('barrage' in decoded.data.entities[1]));
});

test('tire readings follow the driver without changing wheel tuples or leaking to peers', () => {
 const decoder = new SnapshotDecoder(), key = structuredClone(fixture.keyframe);
 for (const row of key.data[3]) for (const index of [10,11,12,17,18,19,20,24]) row[index] = null;
 const original = JSON.stringify(key);
 const packet = {type:'driver', world_id:key.world_id, data:[17,100,3,.5,null,12.25,85.5,124]};
 const good = [[-30,100],[40,98],[100,14],[155,0]];
 const read = () => decoder.decode(key,'beta').data.entities;
 const send = tire_condition => {
  assert(decoder.receiveDriver({...packet,tire_condition}));
  return read()[1];
 };
 assert.deepEqual(send(good).tire_condition, good);
 assert.equal(read()[0].tire_condition, undefined);
 assert.deepEqual(decoder.decode(fixture.delta,'beta').data.entities[1].tire_condition, good);
 assert.equal(JSON.stringify(key), original);
 for (const invalid of [undefined, null, [], good.slice(1), [...good,...good], [...good,...good,...good],
      ...[[-31,70],[156,70],[20,-1],[20,101],[31.5,75],[25,20.5],['25',99],[20],null]
        .map(pair => [pair,...good.slice(1)])]) {
  assert.deepEqual(send(good).tire_condition, good);
  const car = send(invalid);
  assert.equal(car.tire_condition, undefined);
  assert.equal(car.fuel,12.25);
 }
 decoder.receiveDriver({...packet,world_id:99,tire_condition:good});
 assert.equal(read()[1].tire_condition, undefined);
 send(good);
 decoder.reset();
 assert.equal(read()[1].tire_condition, undefined);
});

test('private readings are world scoped, validated and projected only onto their owner',()=>{
 const decoder=new SnapshotDecoder(),key=structuredClone(fixture.keyframe);
 for(const row of key.data[3])for(const index of [10,11,12,17,18,19,20,24])row[index]=null;
 const packet={type:'driver',world_id:key.world_id,data:[17,100,3,.5,null,12.25,85.5,124]};
 assert(!decoder.receiveDriver({...packet,data:[17]}));
 assert(decoder.receiveDriver(packet));
 const [self,peer]=decoder.decode(key,'alpha').data.entities;
 assert.equal(self.last_input_seq,17);assert.equal(self.fuel,12.25);assert.equal(self.cabin_mask,3);
 assert(!('fuel' in peer));assert(!('last_input_seq' in peer));assert(!('cruise_target_kph' in peer));
 decoder.reset();assert(!('fuel' in decoder.decode(key,'alpha').data.entities[0]));
 decoder.receiveDriver({...packet,world_id:99});assert(!('fuel' in decoder.decode(key,'alpha').data.entities[0]));
});

test('v1 remains decodable and v2 carries authoritative tire contact effects',()=>{
 const old=JSON.parse(fs.readFileSync(new URL('./fixtures/compact-snapshot-v1.json',import.meta.url),'utf8'));
 assert.deepEqual(decodeCompactSnapshot(old.compact),old.legacy);
 const decoder=new SnapshotDecoder();assert.deepEqual(decoder.decode(old.keyframe),old.legacy);assert.deepEqual(decoder.decode(old.delta),old.updated);
 const next=structuredClone(fixture.compact);assert.equal(next.version,2);
 next.data[3][0][26][0][6]=[1,2,3,0,1,0,.8];
 assert.deepEqual(decodeCompactSnapshot(next).data.entities[0].wheels[0].tire_contact,[1,2,3,0,1,0,.8]);
 decoder.decode(fixture.keyframe);assert.equal(decoder.decode({...fixture.delta,version:1}),null);
});

test('construction cargo and equipment ride in optional snapshot metadata', () => {
 const wire=structuredClone(fixture.compact);
 const timing=wire.data[6];
 const construction={
  cargo:[{id:0,position:[-411,1.1,-294],rotation:[0,0,0,1]}],
  equipment:{vehicle:"stage-forklift",lift:.5,boom:0,stick:0,bucket:0,loaded:true,status:""},
 };
 wire.data[6]={...timing,construction};
 const result=decodeCompactSnapshot(wire);
 assert.deepEqual(result.data.construction,construction);
 assert.deepEqual(result.data.server_timing,timing);
 const decoder=new SnapshotDecoder(), key=structuredClone(fixture.keyframe);
 key.data[6]={...key.data[6],construction};
 assert.deepEqual(decoder.decode(key).data.construction,construction);
 const invalid=structuredClone(wire);
 invalid.data[6].construction.cargo[0].position[0]=Infinity;
 assert.equal(decodeCompactSnapshot(invalid), null);
});

test('the compact snapshot carries the excavator load and deformed stockpile', () => {
 const wire = structuredClone(fixture.compact);
 const construction = {
  cargo: [],
  equipment: {
   vehicle: "stage-zbl-excavator", lift: 0, boom: .5, stick: 0, bucket: .3,
   swing: -1, bucketSoil: .38, dumpAligned: true, loaded: false, status: "",
  },
  earthworks: {
   heights: Array.from({ length: 81 }, (_, i) => i === 40 ? 924 : 0),
   revision: 7, truckLoad: .44, truckCapacity: 3.1, spills: [],
   falling: { origin: [-366, 4, -290], height: 2.3, volume: .42 },
  },
 };
 wire.data[6].construction = construction;
 assert.deepEqual(decodeCompactSnapshot(wire).data.construction, construction);
 construction.earthworks.heights.pop();
 assert.equal(decodeCompactSnapshot(wire), null);
});

test('the compact snapshot carries the truck bed, dirt in transit, and the completed haul', () => {
 const wire = structuredClone(fixture.compact);
 const construction = {
  cargo: [],
  equipment: { vehicle: "stage-tatra-815", lift: 0, boom: 0, stick: 0, bucket: 0, loaded: false, status: "" },
  earthworks: {
   heights: Array(81).fill(0), revision: 40, truckLoad: 0, truckCapacity: 9.38,
   spills: [], falling: { origin: [-290, 1.5, -245], height: 1.1, volume: 1.55 },
   haul: { driving: true, bedAngle: .6, inBay: true, delivered: 2.83 },
  },
 };
 wire.data[6].construction = construction;
 assert.deepEqual(decodeCompactSnapshot(wire).data.construction, construction);
 construction.earthworks.haul.bedAngle = Infinity;
 assert.equal(decodeCompactSnapshot(wire), null);
});

test('drafting telemetry follows its visible car and clears across immutable keyframe deltas', () => {
 const { keyframe } = JSON.parse(fs.readFileSync(new URL('./fixtures/compact-snapshot-v3.json', import.meta.url), 'utf8'));
 const decoder = new SnapshotDecoder();
 const { version, world_id, base_id } = keyframe;
 const delta = (timing) => ({
  type: 'snapshot_delta', version, world_id, base_id, patch: [1, 1 << 6, 0, [0, timing]],
 });
 const timing = keyframe.data[6];
 const charging = { strength: .75, progress: .5, ready: false, points: 0 };
 assert.equal(decoder.decode(keyframe).data.entities[1].drafting, undefined);
 const active = decoder.decode(delta({ ...timing, drafting: [[1, charging]] }));
 assert.deepEqual(active.data.server_timing, timing);
 assert.equal(active.data.entities[0].drafting, undefined);
 assert.equal(active.data.entities[1].vehicle_id, 'brz');
 assert.deepEqual(active.data.entities[1].drafting, charging);
 const awarded = { strength: 0, progress: 0, ready: false, points: 100,
  skills: { slipstream: 25, drift: 150, tenths: 12, pending: 50 } };
 assert.deepEqual(decoder.decode(delta({ ...timing, drafting: [[1, awarded]] })).data.entities[1].drafting, awarded);
 assert.equal(decoder.decode({ ...delta(timing), patch: null }).data.entities[1].drafting, undefined);
 keyframe.data[6] = { ...timing, drafting: [[1, charging]] };
 assert.deepEqual(decoder.decode(keyframe).data.entities[1].drafting, charging);
 assert.equal(decoder.decode(delta(timing)).data.entities[1].drafting, undefined);
 assert.deepEqual(decoder.decode({ ...delta(timing), patch: null }).data.entities[1].drafting, charging);
});

test('invalid or duplicate drafting rows never reach the HUD', () => {
 const packet = structuredClone(fixture.compact);
 const draft = { strength: 0, progress: 1, ready: true, points: 0 };
 const valid = { slipstream: 25, drift: 100, tenths: 12, pending: 50 };
 for (const skills of [null, [], {}, { ...valid, drift: -1 }, { ...valid, slipstream: 2 ** 32 },
    { ...valid, tenths: 21 }, { ...valid, tenths: 4.5 }, { ...valid, pending: 100 }, { ...valid, pending: 999 }]) {
  packet.data[6].drafting = [[1, { ...draft, skills }]];
  assert.equal(decodeCompactSnapshot(packet), null);
 }
 for (const value of [null, {}, [[-1, draft]], [[3, draft]], [[1, draft], [1, draft]],
     [[1, { ...draft, strength: NaN }]], [[1, { ...draft, progress: 1.1 }]],
     [[1, { ...draft, points: -100 }]], [[1, { ...draft, ready: 1 }]]]) {
  packet.data[6].drafting = value;
  assert.equal(decodeCompactSnapshot(packet), null);
 }
});

test('breakaway state round-trips all seven two-bit fields without changing the v3 health tuple', () => {
 const { keyframe } = JSON.parse(fs.readFileSync(new URL('./fixtures/compact-snapshot-v3.json', import.meta.url), 'utf8'));
 const timing = keyframe.data[6];
 const tuples = structuredClone(keyframe.data[3]);
 const baseline = decodeCompactSnapshot(keyframe).data.entities;
 assert.equal(baseline[1].vehicle_id, 'brz');
 const masks = Array.from({ length: 7 }, (_, i) => [1, 2, 3].map(n => n << (i * 2))).flat();
 for (const bits of [...masks, 0x3fff, 0b11_01_10_11_10_01_00]) {
  keyframe.data[6] = { ...timing, road_parts: [[1, bits]] };
  const { entities, server_timing } = decodeCompactSnapshot(keyframe).data;
  assert.deepEqual(server_timing, timing);
  assert.equal(entities[0].health.road_parts, undefined);
  assert.deepEqual(entities[1].health, { ...baseline[1].health, road_parts: bits });
  assert.equal(entities[2].health.road_parts, undefined);
 }
 assert.deepEqual(keyframe.data[3], tuples);
});

test('breakaway deltas clear on return to base, reconnect and full repair', () => {
 const { keyframe } = JSON.parse(fs.readFileSync(new URL('./fixtures/compact-snapshot-v3.json', import.meta.url), 'utf8'));
 const { version, world_id, base_id } = keyframe;
 const timing = keyframe.data[6];
 const damaged = { ...timing, road_parts: [[1, 0x3fff]] };
 const delta = patch => ({ type: 'snapshot_delta', version, world_id, base_id, patch });
 const decoder = new SnapshotDecoder();
 const bits = packet => decoder.decode(packet).data.entities[1].health.road_parts;
 assert.equal(bits(keyframe), undefined);
 assert.equal(bits(delta([1, 1 << 6, 0, [0, damaged]])), 0x3fff);
 assert.equal(bits(delta(null)), undefined);
 decoder.reset();
 keyframe.data[6] = damaged;
 assert.equal(bits(keyframe), 0x3fff);
 assert.equal(bits(delta([1, 1 << 6, 0, [0, timing]])), undefined);
 assert.equal(bits(delta(null)), 0x3fff, 'decoding a repair keeps the keyframe immutable');
});

test('malformed or duplicate breakaway rows never enter vehicle snapshots', () => {
 const { compact } = JSON.parse(fs.readFileSync(new URL('./fixtures/compact-snapshot-v3.json', import.meta.url), 'utf8'));
 for (const rows of [null, {}, [1], [[1]], [[1, 3, 0]], [[-1, 3]], [[3, 3]], [[1.5, 3]],
   [[1, 3], [1, 2]], [[1, -1]], [[1, 0]], [[1, 0x4000]], [[1, NaN]], [[1, 2.5]], [[1, '3']]]) {
  compact.data[6].road_parts = rows;
  assert.equal(decodeCompactSnapshot(compact), null);
 }
});
