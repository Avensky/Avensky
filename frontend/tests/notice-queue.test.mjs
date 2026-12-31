import assert from 'node:assert/strict';
import test from 'node:test';
import {enqueueNotice,pruneNotices,NOTICE_CAPACITY,NOTICE_LIFETIME_MS} from '../src/combat/noticeQueue.ts';
import {vehicleNoticeSignals,vehicleNoticeTransitions} from '../src/combat/vehicleNoticeSignals.ts';
import {VehicleFlags} from '../src/store/input/protocol/inputMasks.ts';
import {ResourceFlags} from '../src/store/telemetry/resourceMasks.ts';

const notice=(id,text=String(id),created=100,session='one')=>({id,text,created,session,tone:'system',channel:'system'});
test('bounded queue deduplicates without store churn, preserving the slots of surviving lines',()=>{
  let lines=[];
  for(let i=0;i<3;i++)lines=enqueueNotice(lines,notice(i),100);
  assert.equal(lines.length,NOTICE_CAPACITY);assert.deepEqual(lines.map(line=>line.slot),[0,1,2]);
  assert.equal(enqueueNotice(lines,notice(4,'2'),150),lines,'duplicates never restart an animation');
  assert.equal(pruneNotices(lines,150,'one'),lines,'idle expiry does not redraw');
  const kept=lines.slice(1);lines=enqueueNotice(lines,notice(4,'new',200),200);
  assert.equal(lines.length,NOTICE_CAPACITY);assert.equal(lines[0],kept[0]);assert.equal(lines[1],kept[1]);
  assert.deepEqual(lines.map(line=>line.slot),[1,2,0]);
  assert.deepEqual(pruneNotices(lines,100+NOTICE_LIFETIME_MS),[lines[2]],'expiry never shifts surviving slots');
  assert.equal(pruneNotices(lines,200+NOTICE_LIFETIME_MS).length,0);
});
test('new worlds discard old notices and stalled or future events cannot enter the queue',()=>{
  const old=enqueueNotice([],notice(1),100);
  const next=enqueueNotice(old,notice(2,'fresh',200,'two'),200);
  assert.deepEqual(next.map(line=>line.session),['two']);
  assert.deepEqual(enqueueNotice([],notice(3,'old',100),1200),[]);
  assert.deepEqual(enqueueNotice([],notice(4,'future',1300),1200),[]);
  assert.deepEqual(enqueueNotice([],notice(4,'   ',1200),1200),[]);
});
const signals=(health={},extra={})=>vehicleNoticeSignals({vehicle_id:'camaro',vehicle_mask:0,health:{defeated:false,spawn_protection_s:0,...health},...extra},false,false);
test('4WD binding warns once in free drive and rearms only after the load clears',()=>{
  assert.equal(ResourceFlags.DRIVELINE_BIND,512);
  const truck=resource_mask=>vehicleNoticeSignals({vehicle_id:'sierra',vehicle_mask:0,resource_mask},false,false,false);
  const normal=truck(0), bind=truck(512), held=truck(512|ResourceFlags.CAN_CHANGE_HERO);
  const warning=[{text:'4WD binding · Stop and select Auto',tone:'warning'}];
  assert.deepEqual(vehicleNoticeTransitions(undefined,bind),[],'rejoining an active bind stays quiet');
  assert.deepEqual(vehicleNoticeTransitions(normal,bind),warning);
  assert.deepEqual(vehicleNoticeTransitions(bind,held),[],'other flag changes do not repeat the warning');
  assert.deepEqual(vehicleNoticeTransitions(held,normal),[]);
  assert.deepEqual(vehicleNoticeTransitions(normal,bind),warning);
});
test('hot brakes alert once per heat cycle and coexist with engine warnings', () => {
  assert.equal(ResourceFlags.BRAKES_HOT, 1024);
  const sample = resource_mask => vehicleNoticeSignals({vehicle_id:'sierra', vehicle_mask:0, resource_mask}, false, false, false);
  const cool = sample(ResourceFlags.HOT);
  const hot = sample(ResourceFlags.HOT | ResourceFlags.BRAKES_HOT);
  const onlyBrakes = sample(ResourceFlags.BRAKES_HOT);
  const warning = [{text:'Brakes hot · Pull over to cool', tone:'warning'}];
  assert.deepEqual(vehicleNoticeTransitions(undefined, hot), [], 'reconnect establishes a baseline');
  assert.deepEqual(vehicleNoticeTransitions(cool, hot), warning);
  assert.deepEqual(vehicleNoticeTransitions(hot, onlyBrakes), []);
  assert.deepEqual(vehicleNoticeTransitions(onlyBrakes, sample(0)), []);
  assert.deepEqual(vehicleNoticeTransitions(sample(0), onlyBrakes), warning);
});
test('spawn, death and nitrous are edges, not countdown messages; resumed baselines never replay',()=>{
  const shield=signals({spawn_protection_s:2}),dead=signals({defeated:true,last_damage_kind:'water'});
  assert.deepEqual(vehicleNoticeTransitions(undefined,shield),[]);
  assert.deepEqual(vehicleNoticeTransitions(undefined,dead),[]);
  assert.equal(vehicleNoticeTransitions(undefined,shield,true)[0].text,'SPAWN PROTECTION ACTIVE');
  assert.deepEqual(vehicleNoticeTransitions(shield,signals({spawn_protection_s:1.8})),[]);
  assert.deepEqual(vehicleNoticeTransitions(signals(),dead),[{text:'VEHICLE LOST IN WATER',tone:'debuff',channel:'system'}]);
  assert.deepEqual(vehicleNoticeTransitions(dead,shield),[{text:'VEHICLE READY · SPAWN PROTECTION ACTIVE',tone:'buff',channel:'system'}]);
  assert.equal(vehicleNoticeTransitions(signals(),signals({}, {vehicle_mask:VehicleFlags.BOOST}))[0].tone,'buff');
});
test('unarmed road arrivals ignore remembered battle protection and damage without hiding vehicle recovery',()=>{
  const car={vehicle_id:'brz',vehicle_mask:0,health:{defeated:false,spawn_protection_s:3,stats:{damage_dealt:55}},
    combat:{stun_remaining:2,ram_blocked:'BLOCKED',ram_remaining:1},guard:{remaining_s:4}};
  const current=vehicleNoticeSignals(car,false,false,false);
  assert.equal(current.protected,false);assert.equal(current.stunned,false);assert.equal(current.blocked,'');assert.equal(current.damage,undefined);
  assert.deepEqual(vehicleNoticeTransitions(undefined,current,true),[]);
  const lost=vehicleNoticeSignals({...car,health:{...car.health,defeated:true,last_damage_kind:'water'}},false,false,false);
  assert.deepEqual(vehicleNoticeTransitions(current,lost),[{text:'VEHICLE LOST IN WATER',tone:'debuff',channel:'system'}]);
  assert.equal(vehicleNoticeSignals({...car,vehicle_mask:VehicleFlags.BOOST},false,false,false).boosting,true,
    'normal nitrous remains a driving resource, not a remembered combat kit');
});

test('roadside prompts follow confirmed repair state, including a canceled hold and a temporary fix', () => {
  const { ROADSIDE_AVAILABLE: ready, ROADSIDE_REPAIRING: fixing,
    ROADSIDE_LIMP: limp, ROADSIDE_FAILED: failed } = ResourceFlags;
  assert.deepEqual([ready, fixing, limp, failed], [4096, 8192, 16384, 32768]);
  const driver = resource_mask => vehicleNoticeSignals({ vehicle_id:'brz', vehicle_mask:0, resource_mask }, false, false, false);
  const change = (from, to) => vehicleNoticeTransitions(driver(from), driver(to));
  const prompt = [{ text:'Stop, hold handbrake 4s, no gas', tone:'warning' }];
  assert.deepEqual(vehicleNoticeTransitions(undefined, driver(ready)), []);
  assert.deepEqual(change(0, ready), prompt);
  assert.deepEqual(change(ready, ready | fixing), [{ text:'Repairing · Hold handbrake', tone:'warning' }]);
  assert.deepEqual(change(ready | fixing, fixing), []);
  assert.deepEqual(change(fixing, fixing | ResourceFlags.CAN_CHANGE_HERO), []);
  assert.deepEqual(change(ready | fixing, ready), prompt);
  assert.deepEqual(change(fixing, limp), [{ text:'Temp fix, ~18 mph to repair shop', tone:'warning' }]);
  assert.deepEqual(change(limp, limp), []);
  assert.deepEqual(change(limp, 0), []);
  assert.deepEqual(change(fixing, failed), [{ text:'Fix failed · Use recovery', tone:'warning' }]);
  assert.deepEqual(change(0, ready | ResourceFlags.STARVED), [{ text:'Fuel empty', tone:'warning' }]);
  assert.deepEqual(change(0, ready | ResourceFlags.BRAKES_HOT),
    [{ text:'Brakes hot · Pull over to cool', tone:'warning' }, ...prompt]);
  assert.deepEqual(vehicleNoticeTransitions(signals(), signals({defeated:true}, {resource_mask:ready})),
    [{ text:'VEHICLE DISABLED', tone:'debuff', channel:'system' }]);
});
