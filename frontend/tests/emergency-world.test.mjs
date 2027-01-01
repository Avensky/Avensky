import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeCompactSnapshot } from '../src/net/compactSnapshot.ts';
import { worldEmergencyFrame,validEmergencyReading } from '../src/vehicles/emergency/emergencySnapshot.ts';
import { AMBULANCE_ID } from '../src/vehicles/emergency/emergencyLenses.ts';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/compact-snapshot.json',import.meta.url)));
const reading={mode:'wail',changed_at_tick:60};

test('compact and legacy emergency rows validate exact vehicle, epoch and visible index',()=>{
 const packet=structuredClone(fixture.compact);
 packet.data[0]=90;packet.data[1]=1.5;
 packet.data[3][1][2]=AMBULANCE_ID;
 packet.data[6].emergency_signals=[[1,reading]];
 const view=decodeCompactSnapshot(packet);
 assert.deepEqual(view.data.entities[1].emergency,reading);
 assert.equal(view.data.entities[0].emergency,undefined);
 assert.equal(view.data.server_timing.emergency_signals,undefined);
 for(const rows of [[[1,reading],[1,reading]],[[0,reading]],[[99,reading]],[[1,{...reading,mode:'hack'}]],[[1,{...reading,changed_at_tick:91}]],[[1,null]]]){
   const invalid=structuredClone(packet);invalid.data[6].emergency_signals=rows;
   assert.equal(decodeCompactSnapshot(invalid),null);
 }
 assert.equal(validEmergencyReading({vehicle_id:AMBULANCE_ID,emergency:reading},90),true);
 assert.equal(validEmergencyReading({vehicle_id:'brz',emergency:reading},90),false);
});
test('two receivers share phase, stale snapshots, defeat, loss and despawn fail dark',()=>{
 const entity={id:'driver',vehicle_id:AMBULANCE_ID,emergency:reading};
 const view={tick:90,tick_dt_s:1/60,received_at_ms:1000,entities:[entity]};
 const late={...view,received_at_ms:6000};
 assert.deepEqual(worldEmergencyFrame(view,'driver',true,1020),worldEmergencyFrame(late,'driver',true,6020));
 const phase=worldEmergencyFrame(view,'driver',true,1020);
 assert.equal(phase.positive,1);assert.equal(phase.siren,'wail');
 const refreshed={...view,tick:96,received_at_ms:1100};
 assert.deepEqual(worldEmergencyFrame(refreshed,'driver',true,1120),worldEmergencyFrame(view,'driver',true,1120));
 assert.equal(worldEmergencyFrame(view,'driver',true,2501).mode,'off');
 assert.equal(worldEmergencyFrame(view,'driver',false,1020).mode,'off');
 assert.equal(worldEmergencyFrame({...view,entities:[]},'driver',true,1020).mode,'off');
 assert.equal(worldEmergencyFrame({...view,entities:[{...entity,health:{defeated:true}}]},'driver',true,1020).mode,'off');
 assert.equal(worldEmergencyFrame({...view,entities:[{...entity,emergency:{...reading,mode:'lights'}}]},'driver',true,1020).siren,null);
});

test('Vito and Shvan emergency readings use the same clock and loss rules as the Silverado',()=>{
  for (const id of ['review-vito-ambulance','review-shvan-92']) {
    const packet=structuredClone(fixture.compact);
    packet.data[0]=90; packet.data[1]=1.5;
    packet.data[3][1][2]=id;
    packet.data[6].emergency_signals=[[1,reading]];
    const snap=decodeCompactSnapshot(packet).data;
    snap.received_at_ms=1500;
    const carrier=snap.entities[1];
    assert.deepEqual(carrier.emergency,reading);
    const frame=worldEmergencyFrame(snap,carrier.id,true,1500);
    assert.equal(frame.siren,'wail');
    assert.equal(frame.positive,1);
    assert.equal(frame.negative,0);
    const steady=worldEmergencyFrame(snap,carrier.id,true,1500,true);
    assert.equal(steady.positive,steady.negative);
    assert.ok(steady.positive>0);
    assert.equal(worldEmergencyFrame(snap,carrier.id,true,3001).mode,'off');
    assert.equal(worldEmergencyFrame(snap,carrier.id,false,1500).mode,'off');
    packet.data[3][1][2]=id+'-other';
    assert.equal(decodeCompactSnapshot(packet),null);
  }
});
