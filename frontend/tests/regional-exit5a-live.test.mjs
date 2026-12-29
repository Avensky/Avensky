import assert from 'node:assert/strict';
import test from 'node:test';
import { runStagingLap } from '../src/game/qa/stagingLap.mjs';
import { palmLane } from '../src/world/palmFreeDrive.ts';

// Drive protocol only. The fake server follows the guide exactly; no physics is implied.
test('Exit 5A uses fixed signed staging grids and rechecks the active overlay',async t=>{
  const originalSocket=globalThis.WebSocket, originalLocation=globalThis.location;
  t.after(()=>{
    globalThis.WebSocket=originalSocket;
    if(originalLocation) globalThis.location=originalLocation; else delete globalThis.location;
  });
  globalThis.location={origin:'https://staging.avensky.com'};
  const world_id=4, player_id=1, map='binational_practice';
  const state={profile:{active_character_id:'tester'},regional_world_id:world_id,main_world_id:world_id,
    worlds:[{id:world_id,listed:true,locked:false,mode:null,map}]};
  const receipt={world_id,main_world_id:world_id,
    map_revision:'60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87',
    native:{source:'regional_mixed',halted:false,speed_limit_mps:62,
      manifest_sha256:'d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f',
      collision_sha256:'3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c'}};
  const sent=[];
  let enabled=0, elevated=false, fresh=true;
  globalThis.WebSocket=class extends EventTarget {
    static OPEN=1; readyState=1; checks=0; i=0; tick=0;
    constructor(){
      super();
      queueMicrotask(()=>{
        this.packet({type:'welcome',player_id});
        this.packet({type:'social_state',data:state});
      });
    }
    packet(data){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)}));}
    frame(seq){
      const path=this.path, p=path[this.i], last=path.length-1;
      const a=path[Math.max(0,this.i-1)], b=path[Math.min(last,this.i+1)];
      const angle=Math.atan2(b[0]-a[0],b[2]-a[2]), c=Math.cos(angle), s=Math.sin(angle);
      const wheels=[[-1,1],[1,1],[-1,-1],[1,-1]].map(([x,z],id)=>({
        id,position:[p[0]+x*c+z*s,p[1],p[2]+z*c-x*s],grounded:true,
      }));
      const car={id:player_id,vehicle_id:'brz',wheels,last_input_seq:seq,speed:this.i===last?0:5,
        position:[p[0],p[1]+(elevated?5:0),p[2]],rotation:[0,Math.sin(angle/2),0,Math.cos(angle/2)]};
      const tick=this.tick+=6;
      this.packet({type:'debug',tick,world_id,data:{wheels:wheels.map(w=>({
        player_id,id:w.id,center:w.position,grounded:true,compression:.05,normal_force:3000,
      }))}});
      this.packet({type:'snapshot',world_id,data:{tick,entities:[car]}});
      this.i=Math.min(this.i+1,last);
    }
    send(raw){
      const p=JSON.parse(raw); sent.push(p);
      if(p.type==='spawn_request'){
        this.path=palmLane(p.staging_grid.slice('exit-5a-'.length));
        return this.packet({type:'spawn_ready',newly_spawned:true,vehicle:'brz'});
      }
      if(p.type==='input') return queueMicrotask(()=>this.frame(p.seq));
      if(p.action==='regional_installation_get') receipt.native.exit_5a=++this.checks<=enabled;
      const data=p.action==='world_join'?{world_id,map,garage_departure:fresh?p.garage_departure:null}:receipt;
      this.packet({type:'social_result',request_id:p.request_id,ok:true,data});
    }
    close(){this.readyState=3;}
  };
  const drive=exitLane=>{sent.length=0;return runStagingLap({exitLane});};
  assert.equal((await drive('other')).status,'incomplete');
  assert.equal(sent.length,0);
  fresh=false;
  assert.match((await drive('inside')).error,/fresh Garage/);
  assert.ok(!sent.some(p=>p.action==='world_leave'));
  fresh=true;
  assert.match((await drive('outside')).error,/not active/);
  assert.equal(sent.at(-1).entered,false);
  assert.ok(!sent.some(p=>p.type==='spawn_request'));
  enabled=1;
  assert.match((await drive('inside')).error,/not active/);
  assert.equal(sent.at(-1).entered,false);
  enabled=2;
  assert.match((await drive('inside')).error,/not active/);
  enabled=3; elevated=true;
  assert.match((await drive('outside')).error,/road level/);
  elevated=false;
  for(const lane of ['inside','outside']) {
    const result=await drive(lane);
    assert.equal(result.status,'completed',result.error);
    assert.equal(result.routeKind,'exit-5a-'+lane);
    assert.deepEqual(result.issues,[]);
    assert.equal(result.checkpoints.exit5a.minGrounded,4);
    assert.ok(result.checkpoints.exit5a.bendFrames>20 && result.checkpoints.exit5a.westboundFrames>20);
    assert.deepEqual(sent.find(p=>p.type==='spawn_request'),{
      type:'spawn_request',map,mode:'sandbox',vehicle:'brz',staging_grid:'exit-5a-'+lane,
      garage_departure:sent[0].garage_departure,
    });
    assert.ok(sent.some(p=>p.type==='input' && p.throttle>0));
    assert.ok(sent.some(p=>p.type==='input' && p.brake>0 && Math.abs(p.steer)>.05));
    assert.equal(sent.at(-2).handbrake,1);
    assert.equal(sent.at(-1).action,'world_leave');
  }
});
