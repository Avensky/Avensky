import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement as h, Fragment } from 'react';
import { createRoot } from 'react-dom/client';

test('Harbor work uses compact apps and a deliberate Mission Log reader', async t => {
 const dom = new JSDOM('<main id="root"></main>', { url:'http://localhost/', pretendToBeVisual:true }), old = new Map(), sent=[];
 let vite,root,transport;
 class TestSocket { static OPEN=1; static CONNECTING=0; static CLOSED=3; readyState=1; send(value){if(typeof value==='string')sent.push(JSON.parse(value));} close(){this.readyState=3;} }
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,HTMLSelectElement:dom.window.HTMLSelectElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,WebSocket:TestSocket,IS_REACT_ACT_ENVIRONMENT:true})) {
  old.set(key,Object.getOwnPropertyDescriptor(globalThis,key)); Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 document.hasFocus=()=>true; HTMLElement.prototype.scrollIntoView=()=>{};
 try {
  vite=await createServer({mode:'staging',publicDir:new URL('../public',import.meta.url).pathname,define:{'import.meta.env.VITE_RUST_WS_URL':JSON.stringify('ws://localhost:9999')},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});
  const load=path=>vite.ssrLoadModule('/src/'+path);
  const {HubHud}=await load('game/hub/HubHud.tsx'),{HubFeedback}=await load('game/hub/HubFeedback.tsx'),{MissionsMenu}=await load('game/menus/MissionsMenu.tsx'),{Keyboard}=await load('controls/Keyboard.ts');
  const {clearScreenNotices}=await load('components/menus/useScreenNotice.ts');
  const quest=await load('game/hub/hubQuestStore.ts'),uri=await load('game/hub/uriPrologueStore.ts'),client=await load('net/socialClient.ts');
  const {useNetworkStore:net}=await load('store/session/networkStore.ts'),{useHubStore:hub}=await load('game/hub/hubStore.ts'),{useUIStore:ui}=await load('store/menus/uiStore.ts'),{useWorldStore:world}=await load('store/world/worldStore.ts'),{useSocialStore:social}=await load('store/social/socialStore.ts'),{usePreferencesStore:prefs}=await load('store/preferences/preferencesStore.ts'),{useMissionRadioStore:radio}=await load('store/missions/missionRadioStore.ts'),{useNavigationStore:nav}=await load('store/world/navigationStore.ts'),{useHudPanelsStore:panels}=await load('store/hud/hudPanelsStore.ts');
  transport=await load('net/rustSocket.ts');client.setSocialConnection(transport.connectRustServer());
  let seq=1;
  const car={id:'me',kind:'car',vehicle_id:'brz',room_id:4,position:[0,0,0],rotation:[0,0,0,1],speed:0};
  const publish=()=>net.setState({connected:true,playerId:'me',room_id:4,snapshot:{tick:seq,entities:[{...car}],received_at_ms:performance.now()}});
  const npc={id:'inez',position:[3,0,0],yaw:0,busy:false,owned:false,available_at:0},shipment={position:[60,0,40],generation:7,available_at:0,available:true};
  const job=(extra={})=>({id:'borrowed_keys.q04',career_id:'career',stage:'available',cash:0,reward:500,world_id:4,revision:'r1',server_now:100,sequence:seq++,npc:{...npc},shipment:{...shipment},...extra});
  const intro=(extra={})=>({id:'borrowed_keys.uri',career_id:'career',stage:'meet',world_id:4,revision:'r1',server_now:100,sequence:seq++,npc:{id:'uri',position:[0,0,0],yaw:90,busy:false,owned:false,available_at:0},loan:null,handoff:null,...extra});
  const loan={id:'loan1',vehicle_id:'brz',lender:'uri',issued_at:100,active:true,provenance:'shop_demonstrator'};
  publish();social.setState({available:true,view:{profile:{id:'career',name:'Harbor Driver',active_character_id:'career'}}});
  world.setState({map:{map_id:'harbor_gate',map_revision:'r1',cell:[360,360],layout:{kind:'fixed_grid',origin:[0,0]},authored_layout:{objects:[{id:'quest-uri',position:[0,0,0],yaw:90},{id:'quest-inez',position:[3,0,0],yaw:0},{id:'quest-inez-shipment',position:[60,0,40],yaw:0}]}}});
  hub.setState({world:4,actors:{me:{id:'me',feet:[3,0,1],yaw:0,speed:0,grounded:true}},walkingVehicles:['brz'],nearby:{kind:'quest',id:'quest-inez',label:'Inez',reachable:true},selected:null,pending:null});
  ui.setState({screen:'sandbox',overlay:null,isModeLoading:false});
  prefs.getState().update({inputDevice:'keyboard',hudGroups:{...prefs.getState().hudGroups,missions:true,display:false},characterVoices:false});panels.setState({radio:true,displayTab:'missions'});
  quest.receiveHubQuest(job(),4,'career');uri.receiveUri(intro(),4,'career');
  function Fixture(){const overlay=ui(s=>s.overlay);return h(Fragment,null,h(Keyboard),h(HubFeedback),overlay==='missions'?h(MissionsMenu):h(HubHud,{walking:true,drivingVehicle:false}));}
  root=createRoot(document.getElementById('root'));await act(async()=>root.render(h(Fixture)));
  const click=selector=>act(async()=>{publish();const el=document.querySelector(selector);assert(el,selector);el.click();});
  const back=()=>act(async()=>window.dispatchEvent(new window.KeyboardEvent('keydown',{code:'Escape',key:'Escape',bubbles:true,cancelable:true})));
  const receive=value=>act(async()=>{quest.receiveHubQuest(value,4,'career');quest.projectHubQuestMission(value);});
  const requests=()=>sent.filter(row=>row.type==='social_request');
  const pointer=(el,type,extra={})=>el.dispatchEvent(new dom.window.PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:1,button:0,isPrimary:true,clientX:5,clientY:5,...extra}));

  await t.test('the world has a compact entry and no permanent quest card',async()=>{
   assert.equal(document.querySelector('.hub-quest-readout'),null);assert.equal(document.querySelector('[data-mission-reader]'),null);
   assert.match(document.querySelector('.hud-utilities .mission-summary').textContent,/A Place to Start/);
   assert.equal(document.querySelector('[data-actions-launcher]'),null,'compact missions must not restore the removed Actions launcher');
   assert(document.querySelector('.hub-actions .hub-interact-action'));assert.equal(document.querySelectorAll('[data-comms-launcher]').length,1);assert.equal(requests().length,0);
  });
  await t.test('details and Track are deliberate, and cannot accept work remotely',async()=>{
   await click('.mission-open');assert.equal(ui.getState().overlay,'missions');assert(document.querySelector('[data-mission-reader]'));
   assert.match(document.querySelector('.mission-log-content').textContent,/Meet Uri.*500 AVB/s);
   assert.deepEqual([...document.querySelectorAll('[role="tab"]')].map(el=>el.textContent.trim()),['Mission Log','Overview']);
   assert.equal([...document.querySelectorAll('button')].some(el=>/Accept (job|delivery)/.test(el.textContent)),false);
   await click('[data-menu-row="track"]');assert.deepEqual(nav.getState().destination,{x:0,y:0,z:0});assert.equal(requests().length,0);
  });
  await t.test('a real match on the same Harbor map retains the CTF tabs',async()=>{
   const flags=['red','blue'].map(team=>({team,base:[0,0,0],position:[0,0,0],status:'home',carrier:null,return_remaining_s:0}));
   await act(async()=>net.setState({snapshot:{tick:seq++,entities:[{...car,team:'red'}],match_state:{match_id:'harbor-3v3',mode:'quickplay',training:false,phase:'running',elapsed_s:10,remaining_s:890,duration_s:900,captures_to_win:3,scores:{red:0,blue:0},flags,winner:null,events:[]},received_at_ms:performance.now()}}));
   assert.deepEqual([...document.querySelectorAll('[role="tab"]')].map(el=>el.textContent.trim()),['Mission Log','Overview','Objectives','Logistics','Squad roles']);
   await act(async()=>publish());
   assert.deepEqual([...document.querySelectorAll('[role="tab"]')].map(el=>el.textContent.trim()),['Mission Log','Overview']);
  });
  await t.test('loan recovery and shared availability update the same open reader',async()=>{
   await act(async()=>uri.receiveUri(intro({stage:'loaned',loan}),4,'career'));await receive(job({stage:'collect'}));
   assert.match(document.querySelector('.mission-log-content').textContent,/Loan vehicleBRZ.*Collect the parts/s);
   await click('[data-menu-row="track"]');assert.deepEqual(nav.getState().destination,{x:60,y:0,z:40});
   await act(async()=>{car.vehicle_id='supra';publish();});assert.match(document.querySelector('.mission-log-content').textContent,/Return to Uri's BRZ/);
   await act(async()=>{car.vehicle_id='brz';publish();});
   await receive(job({stage:'collect',npc:{...npc,busy:true,available_at:110},shipment:{...shipment,available:false,available_at:100}}));
   assert.match(document.querySelector('.mission-log-content').textContent,/Waiting for a shared shipment.*Waiting for the next shipment to arrive/s);
   assert.match(document.querySelector('.mission-log-content').textContent,/Inez is helping another driver/);assert.equal(quest.useHubQuestStore.getState().view.shipment.available,false);assert.equal(requests().length,0);
  });
  await t.test('reader dismissal requires a press belonging to the visible update',async()=>{
   await act(async()=>radio.getState().publish({id:'reader-a',source:'quest',kind:'update',title:'First notice',message:'Keep this notice in history.'}));
   const first=document.querySelector('[data-menu-row^="dismiss-update:"]');await act(async()=>pointer(first,'pointerdown'));
   await act(async()=>radio.getState().publish({id:'reader-b',source:'quest',kind:'update',title:'Second notice',message:'Arrived while pressing the first.'}));
   const second=document.querySelector('[data-menu-row^="dismiss-update:"]');assert.notEqual(first,second);
   await act(async()=>{pointer(second,'pointerup');pointer(second,'click');});assert.equal(radio.getState().current.id,'reader-b');
   await click('[data-menu-row^="dismiss-update:"]');assert.equal(radio.getState().current,null);
  });
  await t.test('dismissal preserves completion, reward and history without replaying old updates',async()=>{
   await receive(job({stage:'complete',cash:12500}));assert.equal(nav.getState().mission,null);
   assert.match(document.querySelector('[aria-label="First Delivery details"]').textContent,/Completed.*Earned500 AVB.*12,500 AVB/s);
   const before=radio.getState().history.length,notice=radio.getState().current;assert.equal(notice.kind,'complete');
   await click('[data-menu-row^="dismiss-update:"]');assert.equal(radio.getState().current,null);assert.equal(radio.getState().history.length,before);
   await act(async()=>{radio.getState().publish(notice);radio.getState().clearSource('uri');});assert.equal(radio.getState().current,null);
   assert.equal(quest.useHubQuestStore.getState().view.cash,12500);assert.equal(quest.useHubQuestStore.getState().view.stage,'complete');assert.match(document.querySelector('.mission-log-content').textContent,/Inez paid 500 AVB/);
   await back();assert.equal(document.querySelector('.hub-quest-readout'),null);assert.equal(document.activeElement,document.querySelector('.mission-open'));assert.equal(panels.getState().displayTab,'missions');
   await click('.mission-open');assert.match(document.querySelector('[aria-label="First Delivery details"]').textContent,/Earned500 AVB/);await back();
  });
  await t.test('compact Clear and Expand reject drags and canceled gestures',async()=>{
   await act(async()=>radio.getState().publish({id:'fresh',source:'quest',kind:'update',title:'Harbor update',message:'Kept in history.'}));
   const clear=document.querySelector('.mission-dismiss');
   await act(async()=>{pointer(clear,'pointerdown');pointer(clear,'pointermove',{clientY:30});pointer(clear,'pointerup',{clientY:30});pointer(clear,'click');});assert.equal(radio.getState().current.id,'fresh');
   await act(async()=>{pointer(clear,'pointerdown');pointer(clear,'pointercancel');pointer(clear,'pointerup');pointer(clear,'click');});assert.equal(radio.getState().current.id,'fresh');
   await act(async()=>pointer(clear,'pointerdown'));
   await act(async()=>radio.getState().publish({id:'newer',source:'quest',kind:'update',title:'A newer update',message:'Arrived during the press.'}));
   await act(async()=>pointer(clear,'pointerup'));assert.equal(radio.getState().current.id,'newer','releasing an old Clear press cannot dismiss a newer notice');
   await act(async()=>{pointer(clear,'pointerdown');pointer(clear,'pointerup');});assert.equal(radio.getState().current,null);assert(radio.getState().history.some(row=>row.id==='fresh'));
   const opener=document.querySelector('.mission-open');await act(async()=>{pointer(opener,'pointerdown');pointer(opener,'pointermove',{clientY:25});pointer(opener,'pointerup',{clientY:25});pointer(opener,'click');});assert.equal(ui.getState().overlay,null);
  });
  await t.test('one visible NPC dialogue owns speech, and Leave still waits for confirmed release',async()=>{
   await act(async()=>uri.useUriStore.setState({line:{id:'old-keys',lineId:'uri.loan.001',startedAt:performance.now(),expiresAt:performance.now()+10000}}));
   await receive(job({npc:{...npc,busy:true,owned:true,available_at:115}}));
   assert.equal(document.querySelectorAll('.hub-quest-dialogue').length,1);assert.equal(document.querySelector('.hub-uri-dialogue'),null);assert.equal(uri.useUriStore.getState().line,null);assert.equal(uri.useUriStore.getState().view.loan.id,'loan1');
   const leave=[...document.querySelectorAll('.hub-quest-dialogue button')].find(el=>el.textContent.includes('Leave'));await act(async()=>{publish();leave.click();});
   assert.equal(requests().at(-1).action,'quest_cancel');assert.equal(quest.useHubQuestStore.getState().view.npc.owned,true);
   await act(async()=>client.receiveSocialResult({request_id:requests().at(-1).request_id,ok:true,data:{quest:job()}}));assert.equal(document.querySelector('.hub-quest-dialogue'),null);
  });
  await t.test('an earlier Uri response cannot hide a newer Inez error',async()=>{
   await act(async()=>uri.useUriStore.setState({message:'Uri is helping another driver.'}));
   await act(async()=>quest.useHubQuestStore.setState({message:'The quay shipment was already taken.'}));
   assert.match(document.querySelector('.screen-notices').textContent,/Uri is helping another driver/);
   assert.match(document.querySelector('.screen-notices').textContent,/The quay shipment was already taken/);
  });
  await t.test('menu Clear acknowledges feedback across HUD remounts, while later events still show',async()=>{
   await click('.mission-open');assert(document.querySelector('.screen-notices'));
   await act(async()=>clearScreenNotices());assert.equal(document.querySelector('.screen-notices'),null);
   await back();assert.equal(document.querySelector('.screen-notices'),null,'returning to the world must not replay cleared source strings');
   await act(async()=>quest.useHubQuestStore.setState({message:'Walk closer to interact.'}));assert.match(document.querySelector('.screen-notices').textContent,/Walk closer to interact/);
   await act(async()=>clearScreenNotices());await click('.mission-open');await back();assert.equal(document.querySelector('.screen-notices'),null);
   await act(async()=>social.setState({view:{profile:{id:'other-career',name:'Another Driver',active_character_id:'other-career'}}}));
   assert.equal(document.querySelector('.screen-notices'),null,'old-career feedback is retired with its binding');
  });
 }finally{if(root)await act(async()=>root.unmount());transport?.disconnectRustServer();await vite?.close();dom.window.close();for(const [key,value]of old)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
});
