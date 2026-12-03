import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {act,createElement as h,Fragment} from 'react';
import {createRoot} from 'react-dom/client';

test('starter Harbor is unarmed until a matching room capability is confirmed',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true}),previous=new Map(),sent=[];
 let vite,root,transport;
 class Socket {
  static OPEN=1;static CONNECTING=0;static CLOSED=3;readyState=1;bufferedAmount=0;
  send(body){if(typeof body==='string')sent.push(JSON.parse(body));}
  close(){this.readyState=3;}
 }
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,
  HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,
  WebSocket:Socket,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 }
 document.hasFocus=()=>true;HTMLElement.prototype.scrollIntoView=()=>{};
 Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});
 try{
  vite=await createServer({mode:'staging',define:{'import.meta.env.VITE_RUST_WS_URL':JSON.stringify('ws://localhost:9999')},
   server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error',cacheDir:'node_modules/.vite-starter-armament-test',optimizeDeps:{noDiscovery:true,include:[]}});
  const load=path=>vite.ssrLoadModule('/src/'+path);
  const {useNetworkStore:network}=await load('store/session/networkStore.ts'),{useWorldStore:world}=await load('store/world/worldStore.ts');
  const {useHubStore:hub}=await load('game/hub/hubStore.ts');
  const {useUIStore:ui}=await load('store/menus/uiStore.ts'),{usePreferencesStore:prefs}=await load('store/preferences/preferencesStore.ts');
  const {useCombatStore:combat,combatIntent:intent,tankFireInputs}=await load('combat/combatStore.ts');
  const capability=await load('combat/combatCapability.ts'),controls=await load('combat/turretControls.ts');
  const {barrageReady,requestTankBarrage}=await load('combat/tankBarrage.ts'),{playerShield,requestGuardBoost}=await load('combat/guardBoost.ts');
  const {DrivingOverlay}=await load('ui/DrivingHUD.tsx'),{CombatHUD}=await load('combat/CombatHUD.tsx');
  const {WeaponEditor}=await load('combat/WeaponEditor.tsx'),{TurretPage}=await load('ui/Cockpit/panels/TurretPage.tsx');
  const {sendInputPacket}=await load('net/inputSender.ts');transport=await load('net/rustSocket.ts');transport.connectRustServer();
  const car={id:'me',kind:'car',room_id:4,team:'red',vehicle_id:'brz',position:[0,1,0],rotation:[0,0,0,1],speed:0,rpm:800,gear:1,fuel:20,temp:80,vehicle_mask:1,player_mask:0,ultimate_fraction:1,
   health:{hp:500,max_hp:500,defeated:false,spawn_protection_s:3},combat:{enabled:true,fire:true,weapon:'primary',yaw:0,pitch:0,x:0,y:1,z:0,role:'assault',shot:1,reload:0}};
  const map={map_id:'harbor_gate',map_revision:'harbor-r1',chunks:[],visuals:[],cell:[360,360],layout:{kind:'fixed_grid',origin:[0,0]},authored_layout:{repeat:false,objects:[]}};
  const snapshot=extra=>({tick:1,received_at_ms:performance.now(),entities:[{...car,...extra},{...car,id:'neighbor',vehicle_id:'sierra'}]});
  network.setState({connected:true,playerId:'me',room_id:4,worldMap:'harbor_gate',snapshot:snapshot()});
  ui.setState({screen:'sandbox',overlay:null,isModeLoading:false});
  prefs.getState().update({inputDevice:'touch',hudGroups:{futuristic:true,turret:true,minimap:false,display:false,climate:false,missions:false,chat:false}});
  world.setState({map:{...map,combat_allowed:false,combat_world_id:4}});
  hub.setState({world:4,actors:{},walkingVehicles:['brz']});
  const savedMount={role:'support',x:.1,y:1.2,z:-.2};
  combat.getState().setMount('brz',savedMount);
  root=createRoot(document.getElementById('root'));
  await act(async()=>root.render(h(Fragment,null,h(CombatHUD),h(DrivingOverlay,{hud:true}),h(WeaponEditor,{vehicle:'brz'}),h(TurretPage))));

  await t.test('the ordinary HUD retains driving instruments while omitting weapon models, abilities and test controls',async()=>{
   assert.equal(capability.combatAllowed(),false);assert.equal(combat.getState().enabled,false);
   assert.deepEqual(capability.armedVehicleIds(network.getState(),world.getState().map),[]);
   for(const selector of ['.turret-joystick','.turret-actions','.barrage-trigger','.ultimate-gauge','.future-identity','.teammate-hud','.active-effects','.future-resource[data-kind="health"]','.ve-weapon-toolbar','[aria-label="Weapons"]'])assert.equal(document.querySelector(selector),null,selector);
   assert(document.querySelector('.future-fuel-row'));assert.equal(document.querySelector('[data-actions-launcher]'),null);
   assert.equal(document.querySelectorAll('[data-comms-launcher]').length,1,'the unarmed HUD retains direct Comms without an Actions toolbar');
   assert.match(document.body.textContent,/This world is unarmed/);
   assert.doesNotMatch(document.body.textContent,/SPAWN PROTECTION ACTIVE/,'open-world arrival does not flash a battle shield notice');
   controls.setTurretEnabled(true);assert.equal(combat.getState().enabled,false,'TEST controls cannot arm this room');
   assert.equal(controls.requestWeaponFire(),false);assert.equal(await requestTankBarrage(),false);assert.equal(await requestGuardBoost(),false);
   assert.equal(playerShield(),null);assert.equal(barrageReady(network.getState()),false);
  });
  await t.test('all admitted Free Drive maps remain unarmed and retain Get out independently of optional HUD widgets',async()=>{
   const savedGroups={...prefs.getState().hudGroups};
   for(const mapId of ['streaming_endless_city','road_precision','harbor_gate']){
    await act(async()=>{
     network.setState({snapshot:snapshot()});
     world.setState({map:{...map,map_id:mapId,combat_allowed:false,combat_world_id:4}});
    });
    assert.equal(combat.getState().enabled,false);
    assert.deepEqual(combat.getState().mounts.brz,savedMount,'a saved kit is retained without being installed in Free Drive');
    assert.deepEqual(capability.armedVehicleIds(network.getState(),world.getState().map),[]);
    assert.equal(document.querySelector('[aria-label="Get out"]').getAttribute('aria-disabled'),'false');
   }
   await act(async()=>prefs.getState().update({hudGroups:Object.fromEntries(Object.keys(savedGroups).map(key=>[key,false]))}));
   assert(document.querySelector('[aria-label="Get out"]'),'hiding battle and instrument widgets cannot remove exit');
   assert.equal(document.querySelectorAll('[data-comms-launcher]').length,1);
   await act(async()=>network.setState({snapshot:snapshot({speed:1})}));
   assert.equal(document.querySelector('[aria-label="Stop to get out"]').getAttribute('aria-disabled'),'true');
   await act(async()=>network.setState({snapshot:snapshot({speed:0})}));
   assert.equal(document.querySelector('[aria-label="Get out"]').getAttribute('aria-disabled'),'false');
   await act(async()=>prefs.getState().update({hudGroups:savedGroups}));
  });
  await t.test('missing or stale capability never arms the same chassis or leaks a held input packet',async()=>{
   for(const candidate of [null,map,{...map,combat_allowed:true},{...map,combat_allowed:true,combat_world_id:9}]){
    await act(async()=>world.setState({map:candidate}));
    assert.equal(capability.combatAllowed(),false);controls.setTurretEnabled(true);assert.equal(combat.getState().enabled,false);
    intent.enabled=true;intent.fire=true;intent.ram=true;
    sendInputPacket();const packet=sent.filter(value=>value.type==='input').at(-1);
    assert(packet);assert.equal(packet.combat.enabled,false);assert.equal(packet.combat.fire,false);assert.equal(packet.combat.ram,false);
    intent.enabled=false;intent.fire=false;intent.ram=false;
   }
  });
  await t.test('an admitted armed match or editor keeps its existing loadout and Harbor return releases every held source',async()=>{
   await act(async()=>world.setState({map:{...map,combat_allowed:true,combat_world_id:4}}));
   assert.equal(capability.combatAllowed(),true);assert.equal(combat.getState().enabled,true);
   assert.deepEqual(capability.armedVehicleIds(network.getState(),world.getState().map),['me','neighbor']);
   assert(document.querySelector('.turret-joystick'));assert(document.querySelector('.turret-fire'));assert(document.querySelector('.ve-weapon-toolbar'));
   assert.equal(controls.requestWeaponFire(),true);
   intent.fire=true;intent.gamepadFire=true;intent.keyboardFire=true;intent.ram=true;intent.ramPulseUntil=performance.now()+1000;
   tankFireInputs.gamepad.primary=true;tankFireInputs.pointer.secondary=true;
   await act(async()=>world.setState({map:{...map,combat_allowed:false,combat_world_id:4}}));
   assert.equal(combat.getState().enabled,false);assert.equal(combat.getState().scope,false);
   assert.deepEqual(combat.getState().mounts.brz,savedMount,'returning from a battle does not erase saved equipment');
   assert.equal(intent.fire,false);assert.equal(intent.gamepadFire,false);assert.equal(intent.keyboardFire,false);assert.equal(intent.ram,false);assert.equal(intent.ramPulseUntil,0);
   for(const source of Object.values(tankFireInputs))assert.deepEqual(source,{primary:false,secondary:false,primaryPulseUntil:0,secondaryPulseUntil:0});
   assert.equal(document.querySelector('.turret-actions'),null);assert.equal(document.querySelector('.barrage-trigger'),null);
  });
 }finally{
  if(root)await act(async()=>root.unmount());transport?.disconnectRustServer();await vite?.close();dom.window.close();
  for(const[key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];
 }
});
