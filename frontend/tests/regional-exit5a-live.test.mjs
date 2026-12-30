import assert from 'node:assert/strict';
import test from 'node:test';
import { runStagingLap } from '../src/game/qa/stagingLap.mjs';
import { avenueDrive, northDrive, flyoverDrive } from '../src/game/qa/palmNorthDrive.ts';
import avenue from '../../avenlab-server/src/world/palmWest.json' with { type: 'json' };
import { palmLane } from '../src/world/palmFreeDrive.ts';

// Drive protocol only. The fake server follows the guide exactly; no physics is implied.
test('Palm drives use fixed signed staging grids and recheck the active overlay',async t=>{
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
  let requestedLane, enabled=0, northChecks=0, avenueChecks=0, elevated=false, fresh=true, wrongWay=false;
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
      const angle=Math.atan2(b[0]-a[0],b[2]-a[2])+(wrongWay && this.i>100 ? Math.PI : 0), c=Math.cos(angle), s=Math.sin(angle);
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
        this.path=p.staging_grid.startsWith('palm-avenue-')
          ? avenueDrive(p.staging_grid.slice('palm-avenue-'.length)).rows.map(row=>row[0])
          : p.staging_grid.startsWith('palm-flyover-')
          ? flyoverDrive(requestedLane).rows.map(row=>row[0])
          : p.staging_grid.startsWith('palm-north-')
          ? northDrive(requestedLane).rows.map(row=>row[0])
          : palmLane(p.staging_grid.slice('exit-5a-'.length));
        return this.packet({type:'spawn_ready',newly_spawned:true,vehicle:'brz'});
      }
      if(p.type==='input') return queueMicrotask(()=>this.frame(p.seq));
      if(p.action==='regional_installation_get') {
        receipt.native.exit_5a=++this.checks<=enabled;
        receipt.native.palm_north=this.checks<=northChecks?1:0;
        receipt.native.palm_west=this.checks<=avenueChecks?1:0;
      }
      const data=p.action==='world_join'?{world_id,map,garage_departure:fresh?p.garage_departure:null}:receipt;
      this.packet({type:'social_result',request_id:p.request_id,ok:true,data});
    }
    close(){this.readyState=3;}
  };
  const drive=(exitLane,options={})=>{requestedLane=exitLane;sent.length=0;return runStagingLap({exitLane,...options});};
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

  assert.match((await drive('left',{routeBytes:new Uint8Array(1)})).error,/separately/);
  assert.equal(sent.length,0);
  fresh=false;
  assert.match((await drive('straight')).error,/fresh Garage/);
  assert.ok(!sent.some(p=>p.type==='spawn_request'));
  fresh=true;
  northChecks=3;
  assert.match((await drive('left')).error,/not active/);
  receipt.native.palm_crossing=1;
  receipt.native.palm_avenue=2;
  receipt.native.palm_streets=1;
  for (northChecks=0; northChecks<3; northChecks++) {
    const result=await drive('straight');
    assert.equal(result.status,'incomplete');
    assert.match(result.error,/I-5 North junction is not active/);
    assert.equal(sent.some(p=>p.type==='spawn_request'),northChecks>0);
    if(northChecks<2) assert.equal(sent.at(-1).entered,false);
  }
  elevated=true;
  assert.match((await drive('left')).error,/road level/);
  elevated=false;
  wrongWay=true;
  assert.match((await drive('outsideLeft')).error,/departure direction/);
  wrongWay=false;
  for(const lane of ['left','outsideLeft','straight']) {
    const frames=[];
    const result=await drive(lane,{onFrame:p=>frames.push(p)});
    assert.equal(result.status,'completed',result.error);
    assert.equal(result.routeKind,lane==='outsideLeft'?'palm-north-outside-left':'palm-north-'+lane);
    assert.deepEqual(result.issues,[]);
    assert.equal(result.checkpoints.exit5a,undefined);
    const stats=result.checkpoints.palmNorth;
    assert.equal(stats.lane,lane);
    assert.equal(stats.minGrounded,4);
    assert.ok(stats.signalFrames>20 && stats.outboundFrames>20);
    assert.equal(stats.frames,frames.length);
    if(lane!=='straight') assert.ok(sent.some(p=>p.type==='input' && p.brake>0 && p.steer<-.05));
    assert.equal(frames.at(-1).speed,0);
    assert.deepEqual(sent.find(p=>p.type==='spawn_request'),{
      type:'spawn_request',map,mode:'sandbox',vehicle:'brz',staging_grid:lane==='left'?'palm-north-left':'palm-north-straight',
      garage_departure:sent[0].garage_departure,
    });
    assert.ok(sent.some(p=>p.type==='input' && p.throttle>0));
    assert.equal(sent.at(-2).handbrake,1);
    assert.equal(sent.at(-1).action,'world_leave');
  }

  for (const [lane,grid] of [['flyoverLeft','palm-flyover-left'],['flyoverRight','palm-flyover-right']]) {
    const result=await drive(lane);
    assert.equal(result.status,'completed',result.error);
    assert.equal(result.routeKind,grid);
    assert.deepEqual(result.issues,[]);
    const stats=result.checkpoints.palmFlyover;
    assert.equal(stats.lane,lane);
    assert.ok(stats.returnFrames>20 && stats.mainlineFrames>20 && stats.runoutFrames>20);
    assert.ok(stats.lengthM>880 && stats.travelM>=stats.lengthM-4.5);
    assert.equal(sent.find(p=>p.type==='spawn_request').staging_grid,grid);
    assert.equal(sent.at(-1).action,'world_leave');
  }
  wrongWay=true;
  assert.match((await drive('flyoverLeft')).error,/both northbound merges/);
  wrongWay=false;

  for (avenueChecks=0; avenueChecks<3; avenueChecks++) {
    const result=await drive('west');
    assert.equal(result.status,'incomplete');
    assert.match(result.error,/beach fork is not active/);
    assert.equal(sent.some(p=>p.type==='spawn_request'),avenueChecks>0);
    if(avenueChecks<2) assert.equal(sent.at(-1).entered,false);
  }
  elevated=true;
  assert.match((await drive('east')).error,/road level/);
  elevated=false;
  wrongWay=true;
  assert.match((await drive('west')).error,/Wrong direction/);
  wrongWay=false;
  for(const lane of ['west','east']) {
    const result=await drive(lane);
    assert.equal(result.status,'completed',result.error);
    assert.equal(result.routeKind,'palm-avenue-'+lane);
    assert.deepEqual(result.issues,[]);
    const stats=result.checkpoints.palmAvenue;
    assert.equal(stats.lane,lane);
    assert.equal(stats.minGrounded,4);
    assert.ok(stats.lengthM>2700 && stats.lengthM-stats.travelM<4.5);
    const [start,end]=[avenue.routes[lane][0][0],avenue.routes[lane].at(-1)[0]].sort((a,b)=>a-b);
    const names=avenue.junctions.filter(({x})=>x>=start && x<=end).map(j=>j.name);
    assert.ok(names.length>1);
    assert.deepEqual(stats.junctions,lane==='west'?names.reverse():names);
    assert.deepEqual(sent.find(p=>p.type==='spawn_request'),{
      type:'spawn_request',map,mode:'sandbox',vehicle:'brz',staging_grid:'palm-avenue-'+lane,
      garage_departure:sent[0].garage_departure,
    });
    assert.ok(sent.some(p=>p.type==='input' && p.throttle>0));
    assert.equal(sent.at(-2).handbrake,1);
    assert.equal(sent.at(-1).action,'world_leave');
  }
});

test('Northbound Palm guides start in their fixed lanes and clear the signal before stopping',()=>{
  assert.throws(()=>northDrive('inside'),/I-5 North movement/);
  for(const lane of ['left','outsideLeft','straight']) {
    const {rows,signal:[start,end]}=northDrive(lane);
    const first=rows[0][0], last=rows.at(-1)[0];
    assert.equal(first[0],lane==='left'?7158.175:7161.825);
    assert.equal(first[2],14720);
    assert.ok(rows[1][0][2]<first[2]);
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1][0], b=rows[i][0], d=Math.hypot(b[0]-a[0],b[2]-a[2]);
      assert.ok(d>0 && d<=.50001);
      assert.ok(rows[i][2]>=2 && rows[i][2]<=9);
    }
    assert.ok(rows[start-1][0][2]>14671.5 && rows[start][0][2]<=14671.5);
    assert.equal(rows[start][2],lane==='straight'?7:4.5);
    assert.equal(rows[end][2],rows[start][2]);
    assert.equal(rows.at(-1)[2],2);
    if(lane==='straight') {
      assert.ok(rows[end][0][2]<=14647.5 && last[2]<14200);
    } else {
      assert.ok(rows[end][0][0]<=7143 && last[0]<=7070);
      assert.ok(Math.abs(last[2]-(lane==='left'?14655.525:14651.875))<.01);
    }
  }
});
