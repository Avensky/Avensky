import assert from 'node:assert/strict';
import test from 'node:test';
import { runStagingLap } from '../src/game/qa/stagingLap.mjs';

// Straight synthetic guide. Only the three in-window frames carry diagnostics.
const rows=Array.from({length:9771},(_,i)=>[[0,0,i/10],null,12]);
const routeBytes=new TextEncoder().encode(JSON.stringify(['garage-connected-clockwise',1,rows]));
const world_id=4, player_id=7, map='binational_practice';

function harness(t) {
  const originalSocket=globalThis.WebSocket, originalLocation=globalThis.location;
  t.after(()=>{
    globalThis.WebSocket=originalSocket;
    if(originalLocation) globalThis.location=originalLocation; else delete globalThis.location;
  });
  globalThis.location={origin:'https://staging.avensky.com'};
  t.mock.method(crypto.subtle,'digest',async()=>Uint8Array.from(Buffer.from(
    'eff9970237c3f3550767260801a0c3f1fe84f6211ddb5e7ca62b3e1e4f5a051e','hex')).buffer);
  return ({limit=62, afterSpawn=limit, mutate=()=>{}, delayed=false}={})=>{
    const receipt={world_id,main_world_id:world_id,
      map_revision:'60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87',
      native:{source:'regional_mixed',speed_limit_mps:limit,halted:false,
        manifest_sha256:'46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf',
        collision_sha256:'3145e473aa2fcf345a56e43b58d827225af20f08755a5c9b47ed370e3157b121'}};
    globalThis.WebSocket=class extends EventTarget {
      static OPEN=1; readyState=1; index=0; tick=0;
      constructor() {
        super();
        queueMicrotask(()=>{
          this.packet({type:'welcome',player_id});
          this.packet({type:'social_state',data:{profile:{active_character_id:'tester'},regional_world_id:world_id}});
        });
      }
      packet(data) { this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)})); }
      frame() {
        const position=rows[this.index][0], tick=this.tick;
        const wheels=[[-1,1],[1,1],[-1,-1],[1,-1]].map(([x,z],id)=>({
          id,position:[x,0,position[2]+z],grounded:true,
        }));
        const car={id:player_id,vehicle_id:'brz',position,rotation:[0,0,0,1],wheels,speed:this.index===9770?0:12};
        if(this.index>=9455 && this.index<=9505) {
          const debug={type:'debug',world_id,tick,data:{wheels:wheels.map(w=>({
            player_id,id:w.id,center:w.position,grounded:true,compression:.05,normal_force:3000+w.id,
          })).reverse()}};
          mutate(this.index,car,debug);
          if(delayed) this.pending=debug; else this.packet(debug);
        }
        this.packet({type:'snapshot',world_id,data:{tick,entities:[car]}});
      }
      send(raw) {
        const command=JSON.parse(raw);
        if(command.type==='spawn_request') {
          receipt.native.speed_limit_mps=afterSpawn;
          this.packet({type:'spawn_ready',vehicle:'brz'});
          return setImmediate(()=>this.frame());
        }
        if(command.type==='input') {
          if(this.pending) { this.packet(this.pending); this.pending=null; }
          this.index=Math.min(9770,this.index+20);
          this.tick+=10;
          return this.frame();
        }
        const data=command.action==='world_join'?{world_id,map,garage_departure:command.garage_departure}:receipt;
        this.packet({type:'social_result',request_id:command.request_id,ok:true,data});
      }
      close() { this.readyState=3; }
    };
    return runStagingLap({routeBytes});
  };
}

test('Palm pairs four physical corners to the closest snapshot in either packet order',async t=>{
  const drive=harness(t);
  for(const limit of [20,62]) {
    const result=await drive({limit,delayed:limit===62});
    assert.equal(result.status,'completed',result.error);
    assert.equal(result.identity.speedLimitMps,limit);
    assert.deepEqual(result.issues,[]);
    const palm=result.checkpoints.palm;
    assert.equal(palm.status,'passed');
    assert.equal(palm.crestSample.apexOffsetM,0);
    assert.equal(palm.crestWheelForces.tick,palm.crestSample.tick);
    assert.deepEqual(palm.crestWheelForces.wheels.FL,{grounded:true,normalForceN:3000,compressionMm:50});
  }
  for(const limit of [3,61]) assert.equal((await drive({limit})).status,'incomplete');
  assert.equal((await drive({limit:20,afterSpawn:62})).status,'incomplete');
});

test('neighboring ticks and incomplete native packets cannot verify the Palm crest',async t=>{
  const drive=harness(t);
  for(const corrupt of [
    p=>p.tick-=10, p=>p.world_id++, p=>delete p.data.wheels,
    p=>p.data.wheels.pop(), p=>p.data.wheels[0].player_id++,
    p=>p.data.wheels[0].compression=null, p=>delete p.data.wheels[0].normal_force,
  ]) {
    const result=await drive({mutate:(i,car,p)=>{if(i===9480) corrupt(p);}});
    assert.equal(result.status,'completed',result.error);
    assert.equal(result.checkpoints.palm.status,'unverified');
    assert.equal(result.checkpoints.palm.crestWheelForces,null);
    assert.match(result.issues.join(' '),/crest tick/);
  }
});

test('finishing the route does not excuse a lost contact or unloaded tire',async t=>{
  const drive=harness(t);
  for(const [mutate,issue] of [
    [(i,car)=>{if(i===9480) for(const wheel of car.wheels) wheel.grounded=false;},/lost contact/],
    [(i,car,p)=>{if(i===9500) p.data.wheels[1].grounded=false;},/lost contact/],
    [(i,car,p)=>{if(i===9480) p.data.wheels[2].normal_force=0;},/load/],
  ]) {
    const result=await drive({mutate});
    assert.equal(result.status,'completed',result.error);
    assert.equal(result.checkpoints.palm.status,'failed');
    assert.match(result.issues.join(' '),issue);
  }
});
