import {admitArmedRoom} from './fixtures/combatRoom.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';import {createServer} from 'vite';import {createElement as h,act} from 'react';import {createRoot} from 'react-dom/client';
test('combat HP is confirmed, protected and defeated independently of condition; old hits never replay',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true}),original=new Map();let root,server;
 for(const[k,v]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Node:dom.window.Node,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true})){original.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
 Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});
 try{
  server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error',cacheDir:'node_modules/.vite-vehicle-health-hud-test',optimizeDeps:{noDiscovery:true,include:[]}});const load=p=>server.ssrLoadModule('/src/'+p);
  await admitArmedRoom(server,2);
  const {useNetworkStore:network}=await load('store/session/networkStore.ts'),{useUIStore:ui}=await load('store/menus/uiStore.ts'),{useVehicleTelemetryStore:telemetry,updateVehicleTelemetry:sampleTelemetry,HUD_STALE_MS}=await load('store/telemetry/vehicleTelemetryStore.ts'),{VehicleHealthHUD}=await load('combat/VehicleHealthHUD.tsx');
  const {CombatHUD}=await load('combat/CombatHUD.tsx'),{combatIntent:intent,useCombatStore:combat}=await load('combat/combatStore.ts'),{canDrive}=await load('controls/inputRouting.ts'),{canAimTurret}=await load('combat/turretControls.ts');
  ui.setState({screen:'sandbox',overlay:null,isModeLoading:false});const entity={id:'me',kind:'vehicle',vehicle_id:'tank',room_id:2,position:[0,1,0],rotation:[0,0,0,1],condition:.1,vehicle_mask:1,player_mask:0};let tick=0;
  const send=()=>{network.getState().setSnapshot({tick:++tick,entities:[{...entity,health:entity.health?{...entity.health}:undefined}]},performance.now());sampleTelemetry();};
  // Drive freshness through the actual packet receipt. Writing the derived
  // signal directly races the live 20Hz sampler, which correctly replaces it.
  const delaySnapshot=()=>{const snapshot=network.getState().snapshot;assert(snapshot);network.setState({snapshot:{...snapshot,received_at_ms:performance.now()-HUD_STALE_MS-1000}});sampleTelemetry();};
  network.setState({playerId:'me',connected:true});send();
  root=createRoot(document.getElementById('root'));await act(async()=>root.render(h('div',{className:'driving-hud'},h(VehicleHealthHUD),h(CombatHUD))));assert.equal(document.querySelector('.vehicle-health-hud'),null,'condition is not fake combat HP');
  entity.health={hp:1200,max_hp:1200,defeated:false,respawn_remaining_s:0,spawn_protection_s:1.2,damage_seq:7,last_attacker:null,last_damage:0,last_damage_kind:'',kills:0,deaths:0};await act(async()=>send());
  assert.equal(document.querySelector('.vehicle-health-hud'),null,'standalone hull overlay is retired');assert.equal(document.querySelector('.vehicle-damage-flash'),null,'joining after historical damage does not flash');assert.equal(canDrive(),true);assert.equal(canAimTurret(),true);
  entity.health={...entity.health,hp:850,spawn_protection_s:0,damage_seq:8,last_damage:350,last_damage_kind:'cannon'};await act(async()=>send());assert.equal(document.querySelector('[aria-label="Vehicle HP"]'),null);assert(document.querySelector('.vehicle-damage-flash'),'a new server damage sequence flashes');await act(async()=>new Promise(resolve=>setTimeout(resolve,210)));assert.equal(document.querySelector('.vehicle-damage-flash'),null);
  await act(async()=>combat.getState().setScope(true));Object.assign(intent,{firePulseUntil:performance.now()+120,directWeaponHeld:'cannon',ramPulseUntil:performance.now()+220,fire:true,keyboardFire:true,gamepadFire:true,ram:true,keyboardRam:true,gamepadRam:true});
  entity.health={...entity.health,hp:0,defeated:true,respawn_remaining_s:3.7,deaths:1};await act(async()=>send());assert.equal(document.querySelector('.vehicle-defeated-banner .recovery-countdown').textContent,'4');assert.match(document.querySelector('[role="timer"]').getAttribute('aria-label'),/Respawn in 4 seconds/);assert.equal(canDrive(),false);assert.equal(canAimTurret(),false);await act(async()=>delaySnapshot());assert.equal(telemetry.getState().data.signal,'stale','the production sampler sees an aged packet');assert.equal(document.querySelector('.vehicle-defeated-banner'),null,'stale packets cannot keep an old countdown on screen');await act(async()=>send());assert.equal(combat.getState().scope,false);assert.equal(intent.firePulseUntil,0);assert.equal(intent.ramPulseUntil,0);assert.equal(intent.directWeaponHeld,null);for(const key of ['fire','keyboardFire','gamepadFire','ram','keyboardRam','gamepadRam'])assert.equal(intent[key],false,key+' released on defeat');
  assert.equal(document.querySelector('.vehicle-recovery-copy strong').textContent,'Recovering vehicle');
  const {usePreferencesStore:prefs}=await load('store/preferences/preferencesStore.ts');
  await act(async()=>prefs.getState().update({inputDevice:'touch'}));
  assert.match(document.querySelector('.vehicle-recovery-copy small').textContent,/Drag to orbit.*Pinch to zoom/);
  await act(async()=>prefs.getState().update({inputDevice:'controller'}));
  for(const key of ['RS','LB','RB'])assert(document.querySelector(`.vehicle-recovery-copy [data-controller-key="${key}"]`));
  await act(async()=>prefs.getState().update({inputDevice:'keyboard'}));
  assert.match(document.querySelector('.vehicle-recovery-copy small').textContent,/Drag to orbit.*Scroll to zoom/);
  await act(async()=>ui.setState({overlay:'cockpit',cockpitTab:'turret'}));assert.equal(canAimTurret(),false,'cockpit turret testing cannot bypass defeat');await act(async()=>ui.setState({overlay:null}));
  entity.health.respawn_remaining_s=0;await act(async()=>send());assert.equal(document.querySelector('.vehicle-defeated-banner .recovery-countdown').textContent,'…');assert.equal(document.querySelector('[role="timer"]').getAttribute('aria-label'),'Waiting for safe spawn');assert.equal(document.querySelector('.vehicle-recovery-copy strong').textContent,'Waiting for safe return');
  entity.health={...entity.health,hp:1200,defeated:false,spawn_protection_s:2};await act(async()=>send());assert.equal(canDrive(),true);assert.equal(canAimTurret(),true);assert.equal(document.querySelector('.vehicle-defeated-banner'),null,'only a confirmed fresh alive snapshot resumes controls');
  const {watchRecoveryCamera}=await load('components/camera/recoveryCamera.ts');
  const {activateWaterReturn}=await load('controls/drivingCamera.ts');
  const {setSocialConnection,receiveSocialResult}=await load('net/socialClient.ts');
  const {useWorldStore:world}=await load('store/world/worldStore.ts');
  const packets=[];
  let stopCamera;
  await act(async()=>{
   setSocialConnection({readyState:WebSocket.OPEN,send:raw=>packets.push(JSON.parse(raw))});
   stopCamera=watchRecoveryCamera();
  });
  try {
   await act(async()=>{
    network.setState({room_id:2});
    entity.health={...entity.health,hp:0,defeated:true,damage_seq:10,deaths:2,last_damage_kind:'water',respawn_remaining_s:11.9};
    send();
   });
   const button=()=>document.querySelector('[data-water-return]');
   assert.equal(button(),null,'armed rooms keep the match timer');
   const setRoom=id=>world.setState({map:{...world.getState().map,combat_allowed:false,combat_world_id:id}});
   await act(async()=>setRoom(3));
   assert.equal(button(),null,'another room cannot grant early recovery');
   await act(async()=>setRoom(2));
   assert.match(button().textContent,/Return to land/);
   assert.equal(document.querySelector('.vehicle-recovery-copy strong').textContent,'Vehicle in water');
   assert.equal(packets.length,0,'watching leaves the server timer and wreck untouched');
   await act(async()=>delaySnapshot());
   assert.equal(button(),null,'stale water snapshots cannot offer a shortcut');
   await act(async()=>send());
   await act(async()=>assert.equal(activateWaterReturn(),true));
   assert.equal(button().disabled,true);
   assert.equal(activateWaterReturn(),false);
   const {request_id,...request}=packets[0];
   assert.deepEqual(request,{action:'water_recovery',type:'social_request',world:2,vehicle:'tank',damage_seq:10,deaths:2});
   await act(async()=>receiveSocialResult({request_id,ok:true,data:{queued:true}}));
   assert.equal(canDrive(),false,'an accepted request is not a confirmed return');
   await act(async()=>{entity.health.respawn_remaining_s=0;send();});
   assert.equal(button(),null);
   assert.equal(document.querySelector('.vehicle-recovery-copy strong').textContent,'Waiting for safe return');
   await act(async()=>{entity.health={...entity.health,hp:1200,defeated:false};send();});
   assert.equal(document.querySelector('.vehicle-defeated-banner'),null);
   assert.equal(canDrive(),true);
  }finally{await act(async()=>{stopCamera();setSocialConnection(null);});}
  await act(async()=>ui.setState({overlay:'pause'}));assert.equal(document.querySelector('.vehicle-health-hud'),null);await act(async()=>ui.setState({overlay:null}));assert.equal(document.querySelector('.vehicle-health-hud'),null);await act(async()=>delaySnapshot());assert.equal(document.querySelector('.vehicle-health-hud'),null);await act(async()=>network.setState({connected:false}));assert.equal(document.querySelector('.vehicle-defeated-banner'),null);
 }finally{if(root)await act(async()=>root.unmount());await server?.close();dom.window.close();for(const[k,v]of original){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}}
});
