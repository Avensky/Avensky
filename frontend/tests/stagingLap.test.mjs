import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { physicalLeftFront, reviewedRouteDigests, routeDigest, runStagingLap } from '../src/game/qa/stagingLap.mjs';

test('the physical left front is independent of array order and wheel labels', () => {
  const position=[6,2,-3];
  const originWheels=[
    {id:'fl',center:[.9,-.1,1.25]}, {id:'rl',center:[.9,-.1,-1.25]},
    {id:'rr',center:[-.9,-.1,-1.25]}, {id:'fr',center:[-.9,-.1,1.25]},
  ];
  for(const angle of [0,.4,1.9,Math.PI,-1.57]){
    const rotation=[0,Math.sin(angle/2),0,Math.cos(angle/2)];
    const wheels=originWheels.map(({id,center:[x,y,z]})=>({id,
      center:[position[0]+x*Math.cos(angle)+z*Math.sin(angle),position[1]+y,position[2]-x*Math.sin(angle)+z*Math.cos(angle)]}));
    assert.equal(physicalLeftFront(wheels,position,rotation,'center').id,'fr');
  }
  assert.equal(physicalLeftFront(originWheels.slice(1),position,[0,0,0,1],'center'),null);
  assert.equal(physicalLeftFront(originWheels,position,[0,0,0,1],'position'),null);
});

test('unverified guide is rejected before starting a staging game session', async () => {
  const calls=[];
  const result=await runStagingLap({
    routeBytes:new TextEncoder().encode('invalid guide'),
    onJournal:value=>calls.push(value),
  });
  assert.equal(result.status,'incomplete');
  assert.match(result.error,/reviewed/);
  assert.equal(result.samples,0);
  assert.deepEqual(calls,[result]);
  assert.ok(reviewedRouteDigests.includes(routeDigest));
});

test('a second run cannot issue controls while the first is checking a guide',async () => {
  const bytes=new TextEncoder().encode('local test');
  const first=runStagingLap({routeBytes:bytes});
  await assert.rejects(runStagingLap({routeBytes:bytes}),/already running/);
  assert.equal((await first).status,'incomplete');
});

test('Point Loma requires the signed-in main room and exact installed roads before requesting a fixed grid', async t => {
  const originalSocket=globalThis.WebSocket, originalLocation=globalThis.location;
  const map='binational_practice', world_id=4;
  const state={profile:{active_character_id:'driver'},main_world_id:world_id,regional_world_id:world_id,
    worlds:[{id:world_id,listed:true,locked:false,mode:null,map}]};
  const native={source:'regional_mixed',speed_limit_mps:20,halted:false,
    manifest_sha256:'d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f',
    collision_sha256:'3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c'};
  const receipt={world_id,main_world_id:world_id,native,
    map_revision:'60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87'};
  const packets=[];
  let fresh=false;
  class Socket extends EventTarget {
    static OPEN=1; readyState=1;
    constructor(){super();queueMicrotask(()=>this.packet({type:'social_state',data:state}));}
    packet(data){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)}));}
    send(raw){
      const p=JSON.parse(raw);
      packets.push(p);
      if(p.type==='spawn_request') return this.packet({type:'spawn_error'});
      const data=p.action==='world_join'?{world_id,map,garage_departure:fresh?p.garage_departure:null}:receipt;
      this.packet({type:'social_result',request_id:p.request_id,ok:true,data});
    }
    close(){this.readyState=3;}
  }
  globalThis.location={origin:'https://staging.avensky.com'};globalThis.WebSocket=Socket;
  t.after(()=>{
    globalThis.WebSocket=originalSocket;
    if(originalLocation)globalThis.location=originalLocation;else delete globalThis.location;
  });
  // Synthetic rows exercise admission without embedding the private road guide.
  const rows=Array.from({length:14551},(_,i)=>[[0,0,i/2],null,8]);
  const routeBytes=new TextEncoder().encode(JSON.stringify(['point-loma-forward',1,rows]));
  t.mock.method(crypto.subtle,'digest',async()=>Uint8Array.from(Buffer.from(
    'efd19c8fbea0e07f08eab9f2cd61bd751aa341c64367cd67e85be7f7d88e5e4c','hex')).buffer);
  const drive=async pattern=>{
    packets.length=0;
    const result=await runStagingLap({routeBytes});
    assert.equal(result.status,'incomplete');
    assert.match(result.error,pattern);
    assert.ok(!packets.some(p=>p.type==='input'));
  };
  state.worlds[0].locked=true;
  await drive(/active regional/);
  assert.equal(packets.length,0);
  state.worlds[0].locked=false;
  await drive(/fresh Garage/);
  assert.deepEqual(packets.map(p=>p.action),['world_join']);
  fresh=true;
  native.halted=true;
  await drive(/reviewed native/);
  assert.deepEqual(packets.map(p=>p.action),['world_join','regional_installation_get','garage_departure_finish']);
  assert.equal(packets.at(-1).entered,false);
  native.halted=false;
  await drive(/grid did not accept/);
  assert.deepEqual(packets[2],{type:'spawn_request',vehicle:'brz',map,mode:'sandbox',
    staging_grid:'point-loma',garage_departure:packets[0].garage_departure});
  assert.equal(packets[3].entered,false);
  assert.equal(packets[3].garage_departure,packets[0].garage_departure);
});
