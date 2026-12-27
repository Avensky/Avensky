import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectStagingWorld } from '../src/game/qa/stagingLap.mjs';
const base={
  main_world_id:null,regional_world_id:8,current_world_id:null,garage_world_id:7,
  worlds:[{id:8,name:'San Diego–Baja',owner_id:null,listed:true,locked:false,mode:null,map:'binational_practice'}],
  profile:{id:'test1',active_character_id:'career-1',characters:[{id:'career-1',name:'Driver'}]},
  permissions:{game_master:true},
};
test('only a previously inspected, unassigned regional world can be selected by its same game master', async () => {
  let live=structuredClone(base), actionCount=0, closed=0;
  const oldSocket=globalThis.WebSocket, oldLocation=globalThis.location;
  class Socket extends EventTarget {
    static OPEN=1;static CONNECTING=0;readyState=1;
    constructor(){super();queueMicrotask(()=>this.publish());}
    packet(data){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)}));}
    publish(){this.packet({type:'social_state',data:live});}
    send(raw){
      const p=JSON.parse(raw);
      assert.equal(p.action,'world_set_main');assert.equal(p.world_id,8);assert.equal(p.enabled,true);
      actionCount++;live.main_world_id=8;
      queueMicrotask(()=>{this.publish();this.packet({type:'social_result',ok:true,request_id:p.request_id,data:{world_id:8}});});
    }
    close(){closed++;this.readyState=3;}
  }
  globalThis.location={origin:'https://staging.avensky.com'};globalThis.WebSocket=Socket;
  try {
    await assert.rejects(inspectStagingWorld({expectedWorldId:8}),/Inspect/);
    const initial=await inspectStagingWorld();
    assert.equal(initial.eligible,true);assert.equal(initial.activeCharacterName,'Driver');
    assert.ok(!JSON.stringify(initial).includes('career-1'));assert.ok(!JSON.stringify(initial).includes('test1'));
    assert.equal(actionCount,0);
    for(const mutate of [
      s=>s.permissions.game_master=false,s=>s.main_world_id=9,s=>delete s.main_world_id,
      s=>s.worlds[0].locked=true,s=>s.worlds[0].listed=false,s=>s.worlds[0].mode='race',
      s=>s.worlds[0].map='another',s=>s.worlds[0].owner_id='other',
      s=>s.profile.active_character_id='career-2',s=>s.profile.id='test2',s=>s.regional_world_id=3,
    ]){
      live=structuredClone(base);await inspectStagingWorld();mutate(live);
      await assert.rejects(inspectStagingWorld({expectedWorldId:8}),/Inspect/);
      assert.equal(actionCount,0);
    }
    live=structuredClone(base);await inspectStagingWorld();
    const selected=await inspectStagingWorld({expectedWorldId:8});
    assert.equal(actionCount,1);assert.equal(selected.selected,true);assert.equal(selected.mainWorldId,8);
    assert.ok(closed>=26);
  } finally {
    globalThis.WebSocket=oldSocket;
    if(oldLocation) globalThis.location=oldLocation;else delete globalThis.location;
  }
});
