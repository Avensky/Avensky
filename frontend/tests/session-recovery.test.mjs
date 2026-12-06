import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
test('authenticated reconnect retains deployment without a replacement spawn, rejects stale callbacks and cancels on leave',async t=>{
 const dom=new JSDOM('',{url:'http://localhost/',pretendToBeVisual:true}),old=new Map();let server,transport;
 for(const [k,v]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,CustomEvent:dom.window.CustomEvent,HTMLElement:dom.window.HTMLElement,navigator:dom.window.navigator})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});}
 const originalSocket=globalThis.WebSocket;
 class FakeSocket{static OPEN=1;static CONNECTING=0;readyState=0;bufferedAmount=0;sent=[];send(s){this.sent.push(JSON.parse(s));}close(){this.readyState=3;this.onclose?.();}receive(p){this.onmessage?.({data:JSON.stringify(p)});}open(){this.readyState=1;this.onopen?.();}}
 globalThis.WebSocket=FakeSocket;
 try{
 server=await createServer({optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error'});const load=p=>server.ssrLoadModule('/src/'+p);
 transport=await load('net/rustSocket.ts');const{useUIStore:ui}=await load('store/menus/uiStore.ts'),{useNetworkStore:net}=await load('store/session/networkStore.ts'),{useSocialStore:social}=await load('store/social/socialStore.ts');
 const {useGameStore:game}=await load('store/presentation/gameStore.ts');
 const view={profile:{id:'profile',name:'Driver'},players:[],teammates:[],requests:[],groups:[],worlds:[],world_invites:[],maps:['range'],limits:{max_active_worlds:10},current_world_id:4};
 const map={map_id:'range',chunks:[],visuals:[]};const entity={id:'old',vehicle_id:'tank',position:[0,1,0],rotation:[0,0,0,1]};
 const first=transport.connectRustServer();first.open();ui.setState({screen:'sandbox',isModeLoading:false});game.setState({camera:'BIRDS_EYE'});net.setState({playerId:'old',room_id:4,worldMap:'range'});net.getState().setSnapshot({tick:100,entities:[entity]},performance.now());social.setState({view});
 first.close();const second=transport.connectRustServer();second.open();second.receive({type:'welcome',player_id:'new'});second.receive({type:'world_changed',world:{id:4,map:'range'}});second.receive({type:'map_snapshot',data:map});assert.equal(second.sent.filter(x=>x.type==='spawn_request').length,0,'wait for authentication');
 second.receive({type:'social_state',data:view});second.receive({type:'social_state',data:view});second.receive({type:'map_snapshot',data:map});second.receive({type:'session_restored',preserved:true});assert.equal(second.sent.filter(x=>x.type==='spawn_request').length,0,'server retains the original body');
 first.receive({type:'world_changed',world:{id:99,map:'wrong'}});assert.equal(net.getState().room_id,4);
 second.receive({type:'snapshot',world_id:4,data:{tick:1,entities:[{...entity,id:'new'}]}});assert(net.getState().getMe());assert.equal(ui.getState().screen,'sandbox');const {useChatStore:chat}=await load('store/chat/chatStore.ts');assert.match(chat.getState().notices.at(-1).text,/retained/);
 assert.equal(game.getState().camera,'BIRDS_EYE','same-tab recovery preserves the player\'s deliberate camera choice');
 assert.equal(ui.getState().isModeLoading,false,'an active same-tab reconnect does not reopen the entry cover');
 second.close();ui.getState().setScreen('main');const third=transport.connectRustServer();third.open();third.receive({type:'social_state',data:view});third.receive({type:'map_snapshot',data:map});assert.equal(third.sent.filter(x=>x.type==='spawn_request').length,0,'navigation cancels deployment');
 ui.setState({screen:'sandbox'});net.setState({playerId:'third',room_id:4,worldMap:'range'});net.getState().setSnapshot({tick:2,entities:[{...entity,id:'third'}]},performance.now());social.setState({view});third.close();const fourth=transport.connectRustServer();fourth.open();fourth.receive({type:'session_restored',preserved:false,reason:'EXPIRED'});assert.equal(ui.getState().screen,'mode_select');assert.match(chat.getState().notices.at(-1).text,/expired/);assert.equal(fourth.sent.filter(x=>x.type==='spawn_request').length,0);
 ui.setState({screen:'sandbox',isModeLoading:false});fourth.receive({type:'welcome',player_id:'missing'});fourth.receive({type:'world_changed',world:{id:4,map:'range'}});fourth.receive({type:'snapshot',world_id:4,data:{tick:1,entities:[{...entity,id:'missing'}]}});fourth.receive({type:'snapshot',world_id:4,data:{tick:2,entities:[]}});const clockDescriptor=Object.getOwnPropertyDescriptor(performance,'now'),later=performance.now()+2000;try{Object.defineProperty(performance,'now',{value:()=>later,configurable:true});fourth.receive({type:'snapshot',world_id:4,data:{tick:3,entities:[]}});}finally{if(clockDescriptor)Object.defineProperty(performance,'now',clockDescriptor);else delete performance.now;}assert.equal(ui.getState().screen,'mode_select');assert.match(chat.getState().notices.at(-1).text,/physics body/);
 const active={mode:'quickplay',team_size:3,team:'red',world_id:4,match_id:'round-A',match_phase:'running',hero:'tank'};
 const matchView={...view,alpha:{active,reconnect_grace_seconds:30,roster:[],skins:[],queue:null}};
 ui.setState({screen:'sandbox'});net.setState({playerId:'fourth',room_id:4,worldMap:'range'});
 net.getState().setSnapshot({tick:4,entities:[{...entity,id:'fourth'}]},performance.now());social.setState({view:matchView});fourth.close();
 const fifth=transport.connectRustServer();fifth.open();fifth.receive({type:'welcome',player_id:'fifth'});
 fifth.receive({type:'world_changed',world:{id:4,map:'range'}});fifth.receive({type:'session_restored',preserved:false,reason:'REDEPLOY'});
 fifth.receive({type:'map_snapshot',data:map});assert.equal(fifth.sent.length,0,'wait for the authenticated match view');
 fifth.receive({type:'social_state',data:matchView});fifth.receive({type:'social_state',data:matchView});fifth.receive({type:'session_restored',preserved:false,reason:'REDEPLOY'});
 assert.deepEqual(fifth.sent,[{type:'spawn_request',map:'range',vehicle:'tank'}],'redeploy the confirmed match hero exactly once');
 fifth.receive({type:'snapshot',world_id:4,data:{tick:5,entities:[{...entity,id:'fifth'}]}});
 assert.equal(ui.getState().screen,'sandbox');assert.match(chat.getState().notices.at(-1).text,/same team/);
 const {usePreferencesStore:prefs}=await load('store/preferences/preferencesStore.ts'),{aimCombat,combatIntent,useCombatStore:combat}=await load('combat/combatStore.ts');combat.getState().setEnabled(true);combatIntent.orientationLocked=false;combatIntent.yaw=0;combatIntent.pitch=0;prefs.getState().update({turretYawSensitivity:2,turretPitchSensitivity:0.5});aimCombat(.1,.1);assert(Math.abs(combatIntent.yaw+.2)<1e-6);assert(Math.abs(combatIntent.pitch+.05)<1e-6);prefs.getState().update({turretYawSensitivity:999,turretPitchSensitivity:NaN});assert.equal(prefs.getState().turretYawSensitivity,3);assert(Number.isFinite(prefs.getState().turretPitchSensitivity));
 transport.disconnectRustServer();
 ui.setState({screen:'welcome'});
 game.setState({camera:'GALLERY'});
 const restoredLogin=transport.connectRustServer();restoredLogin.open();
 restoredLogin.receive({type:'welcome',player_id:'returning'});
 restoredLogin.receive({type:'world_changed',world:{id:4,map:'range'}});
 restoredLogin.receive({type:'session_restored',preserved:false,reason:'REDEPLOY'});
 restoredLogin.receive({type:'map_snapshot',data:map});
 assert.equal(ui.getState().screen,'welcome','gameplay waits for the authenticated account view');
 restoredLogin.receive({type:'social_state',data:matchView});
 restoredLogin.receive({type:'social_state',data:matchView});
 assert.equal(ui.getState().screen,'sandbox');
 await t.test('fresh match recovery selects its driving camera',()=>{
  assert.equal(game.getState().camera,'DEFAULT','fresh match recovery starts with its existing driving view, not the garage camera');
  assert.equal(ui.getState().isModeLoading,true,'fresh match recovery stays covered until its body and camera draw');
 });
 assert.deepEqual(restoredLogin.sent,[{type:'spawn_request',map:'range',vehicle:'tank'}]);

 await t.test('a home garage visit retains the Harbor room and handles an expired lease', () => {
  for (const retained of [true, false]) {
   transport.disconnectRustServer();
   const before = transport.connectRustServer();
   before.open();
   ui.setState({ screen: 'taxi_home', isModeLoading: false });
   net.setState({ playerId: 'owner', room_id: 4, worldMap: 'harbor_loop' });
   net.getState().setSnapshot({tick: 12, entities: [{...entity, id: 'owner', vehicle_id: 'brz'}]}, performance.now());
   social.setState({view});
   before.close();
   const after = transport.connectRustServer();
   after.open();
   after.receive({type: 'welcome', player_id: 'returned'});
   after.receive({type: 'world_changed', world: {id: 4, map: 'harbor_loop'}});
   after.receive({type: 'map_snapshot', data: {...map, map_id: 'harbor_loop'}});
   after.receive({type: 'social_state', data: view});
   after.receive({type: 'session_restored', preserved: retained, reason: retained ? undefined : 'EXPIRED'});
   if (retained) after.receive({type: 'snapshot', world_id: 4, data: {tick: 13, entities: [{...entity, id: 'returned', vehicle_id: 'brz'}]}});
   assert.equal(ui.getState().screen, retained ? 'taxi_home' : 'mode_select');
   assert.equal(after.sent.filter(packet => packet.type === 'spawn_request').length, 0);
  }
 });
 for (const order of ['body-last', 'profile-last']) {
  await t.test(`fresh retained recovery attaches the driver camera before revealing the world (${order})`,()=>{
  transport.disconnectRustServer();
  ui.setState({screen:order==='body-last'?'welcome':'main'});
  game.setState({camera:'GALLERY'}); // A fresh JavaScript session has no remembered gameplay camera.
  const retained=transport.connectRustServer();retained.open();
  retained.receive({type:'welcome',player_id:'returning-driver'});
  retained.receive({type:'world_changed',world:{id:4,map:'range'}});
  retained.receive({type:'session_restored',preserved:true});
  retained.receive({type:'map_snapshot',data:map});
  const retainedBody={...entity,id:'returning-driver',vehicle_id:'brz',position:[-720,4,318]};
  const snapshot={type:'snapshot',world_id:4,data:{tick:1,entities:[retainedBody]}};
  const profile={type:'social_state',data:view};
  const revealed=[];
  const unsubscribe=ui.subscribe((state,previous)=>{
   if(state.screen==='sandbox'&&previous.screen!=='sandbox')
    revealed.push({camera:game.getState().camera,position:net.getState().getMe()?.position,covered:state.isModeLoading});
  });
  try {
   retained.receive(order==='body-last'?profile:snapshot);
   assert.notEqual(ui.getState().screen,'sandbox','recovery waits for both the authenticated profile and the actual local body');
   assert.equal(game.getState().camera,'GALLERY');
   retained.receive(order==='body-last'?snapshot:profile);
   assert.equal(ui.getState().screen,'sandbox');
   assert.deepEqual(revealed,[{camera:'FIRST_PERSON',position:retainedBody.position,covered:true}],`${order}: select the driver camera and keep the retained world covered until its presentation is ready`);
   assert.equal(retained.sent.filter(packet=>packet.type==='spawn_request').length,0,'a retained car is not replaced or respawned at another point');
  } finally { unsubscribe(); }
  });
 }
 }finally{transport?.disconnectRustServer();await server?.close();dom.window.close();globalThis.WebSocket=originalSocket;for(const[k,d]of old){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
});
