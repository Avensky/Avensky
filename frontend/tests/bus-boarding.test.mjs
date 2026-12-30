import test from "node:test";
import assert from "node:assert/strict";
import fixture from "./fixtures/compact-snapshot.json" with { type:"json" };
import { decodeCompactSnapshot } from "../src/net/compactSnapshot.ts";
import { busId, validBusFields } from "../src/net/busSnapshot.ts";
import { nearbyBus, riderView, passengerBus } from "../src/game/social/busSeat.ts";

const guest = { id:"guest", vehicle_id:"brz", speed:0, room_id:9, rotation:[0,0,0,1],
  position:[0,0,0], wheels:[{grounded:true}] };
const bus = { ...guest, id:"driver", vehicle_id:busId, position:[3,1,0] };
function view(car=bus, other=guest) {
  return { playerId:"guest", snapshot:{ entities:[other,car] } };
}

test("compact and long passenger manifests agree, reject duplicates and clear on exit",()=>{
  const packet = structuredClone(fixture.compact);
  packet.version = 3;
  packet.data[3].forEach(row => row.push(null));
  packet.data[3][0][2] = busId;
  const meta = packet.data[6];
  meta.bus_riders = [[0,"beta",1,true],[0,"gamma",0,false]];
  const restored = decodeCompactSnapshot(packet).data;
  const entity = restored.entities[0];
  assert.deepEqual(entity.bus_riders, [["beta",1,true],["gamma",0,false]]);
  assert.equal(validBusFields(entity,new Set()), true);
  assert.ok(!("bus_riders" in restored.server_timing));
  assert.deepEqual(riderView({snapshot:restored,playerId:"beta"}),{driver:"alpha",index:1,standing:true});
  for (const bad of [[1,"beta",0,false],[3,"beta",0,false],[0,"alpha",0,false],[0,"",0,false],
    [0,"beta",6,false],[0,"beta",-1,true],[0,"beta",.5,true],[0,"beta",0,1]]) {
    meta.bus_riders = [bad];
    assert.equal(decodeCompactSnapshot(packet),null);
  }
  for (const bad of [["beta",1,false],["gamma",0,true]]) {
    meta.bus_riders = [[0,"beta",0,true],[0,...bad]];
    assert.equal(decodeCompactSnapshot(packet),null);
    assert.equal(validBusFields({...entity,bus_riders:[["beta",0,true],bad]},new Set()),false);
  }
  delete meta.bus_riders;
  assert.equal(decodeCompactSnapshot(packet).data.entities[0].bus_riders,undefined);
});

test("boarding needs nearby stopped vehicles while ride tracking follows the moving bus",()=>{
  assert.equal(nearbyBus(view(),9),"driver");
  assert.equal(nearbyBus(view(),10),undefined);
  for (const change of [{speed:.5},{speed:-.6},{room_id:8},{wheels:[]},{health:{defeated:true}},
    {rotation:[0,0,1,0]},{position:[8,0,0]},{position:[4,3,0]}]) {
    assert.equal(nearbyBus(view({...bus,...change}),9),undefined);
    assert.equal(nearbyBus(view(bus,{...guest,...change,position:change.position ? [-9,0,0] : guest.position}),9),undefined);
  }
  for (const standing of [false,true,false]) {
    const moving = {...bus,position:[305,25,15],speed:11,bus_riders:[["guest",0,standing]]};
    const net = view(moving);
    assert.equal(passengerBus(net),moving);
    assert.deepEqual(riderView(net),{driver:"driver",index:0,standing});
    assert.equal(riderView({...net,playerId:"driver"}),undefined);
    assert.equal(nearbyBus(net,9),undefined);
  }
  assert.equal(passengerBus(view()),undefined);
});
test("parked vehicles cannot start a second ride or offer an absent driver",()=>{
  const kayak = { ...bus, id:"helm", vehicle_id:"stage-marina-tandem-wood-kayak" };
  for (const id of ["guest","driver"]) {
    const state = view();
    state.snapshot.entities.push({...kayak,paddle_crew:[id,0,0,0]});
    assert.equal(nearbyBus(state,9),undefined);
  }
  const state = view();
  state.snapshot.entities.push({...bus,id:"other",position:[5,0,0],bus_riders:[["driver",0,true]]});
  assert.equal(nearbyBus(state,9),"other","skip a parked bus whose owner is a passenger");
});
test("the HUD sends confirmed pose requests, withholds moving exits and returns to the parked car",async t=>{
  const {JSDOM}=await import("jsdom");
  const {createServer}=await import("vite");
  const {act,createElement:h}=await import("react");
  const {createRoot}=await import("react-dom/client");
  const dom=new JSDOM("<main></main>",{url:"http://localhost/",pretendToBeVisual:true});
  const values={window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,
    localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true};
  const old=new Map();
  for(const [key,value] of Object.entries(values)) {
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  let vite,root;
  t.after(async()=>{
    if(root) await act(async()=>root.unmount());
    await vite?.close();
    dom.window.close();
    for(const [key,descriptor] of old) {
      if(descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  vite=await createServer({mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},appType:"custom",
    logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]}});
  const load=path=>vite.ssrLoadModule("/src/"+path);
  const {BusBoarding}=await load("game/social/BusBoarding.tsx");
  const {activateBusAction}=await load("controls/drivingCamera.ts");
  const {useUIStore:ui}=await load("store/menus/uiStore.ts");
  const {useSocialStore:social}=await load("store/social/socialStore.ts");
  const {useNetworkStore:net}=await load("store/session/networkStore.ts");
  const {useHubStore:hub}=await load("game/hub/hubStore.ts");
  const {useHubTransitionStore:transition}=await load("game/hub/hubTransitionStore.ts");
  const {setSocialConnection,receiveSocialResult}=await load("net/socialClient.ts");
  const sent=[];
  setSocialConnection({readyState:1,send:line=>sent.push(JSON.parse(line))});
  social.setState({view:{regional_world_id:9,current_world_id:9,worlds:[
    {id:9,regional_work_fleet:true,map:"binational_practice"}]}});
  ui.setState({screen:"sandbox",overlay:null,isModeLoading:false});
  net.setState({room_id:9,connected:true,...view()});
  const main=document.querySelector("main");
  root=createRoot(main);
  await act(async()=>root.render(h(BusBoarding)));
  const update=(speed,standing)=>act(async()=>net.setState(view({...bus,speed,
    position:[200,1,0],bus_riders:standing===undefined ? undefined : [["guest",0,standing]]})));
  async function action(key,pose) {
    const before=sent.length;
    await act(async()=>{activateBusAction(key);activateBusAction(key);});
    assert.equal(sent.length,before+1);
    const {request_id,...command}=sent.at(-1);
    assert.deepEqual(command,{type:"social_request",action:"staging_bus_ride",world_id:9,driver:"driver",pose});
    await act(async()=>receiveSocialResult({ok:true,request_id}));
  }
  assert.match(main.textContent,/Board City Bus/);
  const walker={id:"guest",feet:[40,0,0],speed:1,yaw:0,grounded:true};
  const transfer={actorId:"guest",vehicle:"brz",kind:"exit"};
  function noBoarding() {
    assert.equal(main.textContent,"");
    assert.equal(activateBusAction("pose"),false,"leave the interaction key available");
    assert.equal(sent.length,0);
  }
  await act(async()=>hub.setState({world:9,actors:{guest:walker}}));
  noBoarding();
  await act(async()=>hub.setState({actors:{guest:{...walker,taxi:{stage:"riding"}}}}));
  noBoarding();
  await act(async()=>hub.setState({world:8}));
  assert.match(main.textContent,/Board City Bus/,"ignore actors in another room");
  await act(async()=>hub.setState({world:9,actors:{}}));
  await act(async()=>transition.setState({preparing:transfer}));
  noBoarding();
  await act(async()=>transition.setState({preparing:null,awaiting:transfer}));
  noBoarding();
  await act(async()=>transition.setState({awaiting:null,transitions:{guest:transfer}}));
  noBoarding();
  await act(async()=>transition.setState({transitions:{}}));
  assert.match(main.textContent,/Board City Bus/);
  await action("pose","seated");
  await update(12,false);
  await act(async()=>{
    hub.setState({actors:{guest:walker}});
    transition.setState({awaiting:transfer});
  });
  assert.match(main.textContent,/Stand up/);
  await action("pose","standing");
  await act(async()=>{
    hub.setState({actors:{}});
    transition.setState({awaiting:null});
  });
  await update(16,true);
  assert.match(main.textContent,/Standing in aisle.*Sit down/);
  await act(async()=>activateBusAction("leave"));
  assert.equal(sent.length,2);
  await action("pose","seated");
  await update(11,false);
  await act(async()=>ui.setState({overlay:"phone"}));
  assert.equal(main.textContent,"");
  await act(async()=>ui.setState({overlay:null}));
  await update(0,false);
  await action("leave","leave");
  await update(0,undefined);
  assert.equal(main.textContent,"");
});
