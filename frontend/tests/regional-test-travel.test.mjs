import test from "node:test";
import assert from "node:assert/strict";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { footTravelReady, soloTravelMember, soloTravelVehicle, testTravelAccess, travelMode, travelOverview, travelPins } from "../src/ui/Minimap/testTravel.ts";
import fleet from "../../avenlab-server/src/assets/regional-work-fleet.json" with {type:"json"};
import benches from "../../avenlab-server/src/world/palmBenches.json" with {type:"json"};

const id="review-tacoma-baja";
const station={id:"palm-station",label:"Palm Station · Garden court",x:7454.5,z:14639.6};
const stationRelease={palm_streets:1,palm_station:1,palm_station_point:station};
const launch={id:"palm-launch",label:"Palm Avenue · Fleet start",x:6400,z:14650.861};
const sites=[{id:"palm-east",label:"Palm Avenue · East",x:6888,z:14661},
  {id:"palm-west",label:"Palm Avenue · West",x:7220,z:14652}];
const data={world_id:14,main_world_id:14,profile_id:"pilot",native:{palm_fleet_teleport:1,palm_launch:launch}};
const access=testTravelAccess("staging",data,sites);
const room={id:14,active:true,map:"binational_practice",players:1,members:[{player_id:"me",profile_id:"pilot"}]};
const view={current_world_id:14,regional_world_id:14,main_world_id:14,profile:{id:"pilot"},worlds:[room]};
const car={id:"me",room_id:14,kind:"car",vehicle_id:id,speed:0,position:[0,1,0],rotation:[0,0,0,1]};
const net={connected:true,room_id:14,playerId:"me",snapshot:{entities:[car]}};

test("Solo travel accepts only staged, installed destinations, current membership and the actual vehicle",()=>{
  assert.deepEqual(access.sites,[...sites,launch]);
  for(const mode of ["production","development","test",undefined]) assert.equal(testTravelAccess(mode,data,sites),undefined);
  assert.equal(testTravelAccess("staging",data,[]),undefined);
  for(const bad of [{id:"other"},{x:0},{z:NaN},{label:""}]){
    const native={...data.native,palm_launch:{...launch,...bad}};
    assert.deepEqual(testTravelAccess("staging",{...data,native},sites).sites,sites);
  }
  assert.equal(soloTravelMember(access,{view,stagingSignIn:true}),"me");
  assert.equal(soloTravelMember(access,{view,stagingSignIn:false}),undefined);
  for(const change of [{main_world_id:13},{current_world_id:null},{profile:{id:"stale"}},{regional_world_id:8},
    ...[{players:2},{active:false},{members:[]},{members:[...room.members,...room.members]},{mode:"race"}]
    .map(ch=>({worlds:[{...room,...ch}]}))]){
    assert.equal(soloTravelMember(access,{view:{...view,...change},stagingSignIn:true}),undefined);
  }
  const older=testTravelAccess("staging",{...data,native:{}},sites);
  for(const vehicle_id of ["brz",id,...fleet,"unknown"]){
    const sample={...net,snapshot:{entities:[{...car,vehicle_id}]}};
    assert.equal(soloTravelVehicle(access,"me",sample),vehicle_id==="unknown"?undefined:vehicle_id);
    assert.equal(soloTravelVehicle(older,"me",sample),vehicle_id==="brz"?"brz":undefined);
  }
  for(const change of [{connected:false},{playerId:"peer"},{room_id:4},{snapshot:null},
    {snapshot:{...net.snapshot,match_state:{}}},{snapshot:{entities:[car,car]}}])
    assert.equal(soloTravelVehicle(access,"me",{...net,...change}),undefined);
});

test("Garden court requires the installed station and keeps existing destinations in order",()=>{
  const read=(changes={})=>testTravelAccess("staging",{...data,native:{...data.native,...stationRelease,...changes}},sites);
  const full=read({palm_foot_teleport:1});
  assert.deepEqual(full.sites,[...sites,launch,station]);
  assert.deepEqual(read({palm_fleet_teleport:0}).sites,[...sites,station]);
  assert.equal(soloTravelVehicle(full,"me",{...net,snapshot:{entities:[{...car,vehicle_id:"brz"}]}}),"brz");
  assert.equal(soloTravelVehicle(full,"me",net),id);
  for(const changes of [{palm_station:0},{palm_streets:0},{palm_station_point:null},
    ...[{id:"palm-launch"},{label:"Other"},{x:"7454.5"},{z:NaN},{x:7455.6},{z:14638.4}]
      .map(p=>({palm_station_point:{...station,...p}}))])
    assert.deepEqual(read(changes).sites,access.sites);
  const actor={grounded:true,speed:0};
  assert.equal(travelMode(full,"brz"),"driving");
  assert.equal(travelMode(full,"brz",actor),"walking");
  assert.ok(footTravelReady(actor));
  const seated={...actor,bench:benches[0].id};
  assert.equal(travelMode(full,"brz",seated),undefined);
  assert.equal(footTravelReady(seated),false);
});

test("Travel framing follows the destination set and keeps touch pins separated",()=>{
  const crowded=[...access.sites,{id:"inside",x:7110,z:14040},{id:"outside",x:7114,z:14040}];
  for(const [w,h] of [[320,560],[744,215],[1500,780]]){
    const fit=travelOverview(crowded,w/h),unit=fit.range/Math.min(w,h);
    const pins=travelPins(crowded,"palm-launch",w,h,fit.x,fit.z,unit);
    assert.ok(pins.some(p=>p.site.id==="palm-launch"));
    for (const [i,p] of pins.entries()) {
      assert.ok(p.x+p.dx>=Math.min(w*.47,246)+38 && p.x+p.dx<=w-22);
      assert.ok(p.y+p.dy>=22 && p.y+p.dy<=h-22);
      for(const q of pins.slice(i+1)) assert.ok(Math.hypot(q.x+q.dx-p.x-p.dx,q.y+q.dy-p.y-p.dy)>=46);
    }
  }
});

test("The full map offers the fleet start, never requests a move while moving or with another driver",async t=>{
  const dom=new JSDOM("<main></main>",{url:"https://staging.avensky.com/",pretendToBeVisual:true});
  const {window}=dom;
  const old=new Map();
  for(const [name,value] of Object.entries({window,document:window.document,HTMLElement:window.HTMLElement,
    localStorage:window.localStorage,navigator:window.navigator,Event:window.Event,CustomEvent:window.CustomEvent,
    WebSocket:window.WebSocket,IS_REACT_ACT_ENVIRONMENT:true})){
    old.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
  }
  let vite,root,client;
  t.after(async()=>{
    if(root) await act(async()=>root.unmount());
    client?.setSocialConnection(null);
    await vite?.close();
    window.close();
    for(const [key,d] of old) {
      if(d) Object.defineProperty(globalThis,key,d);
      else delete globalThis[key];
    }
  });
  window.setInterval=()=>0;
  vite=await createServer({mode:"staging",server:{middlewareMode:true,hmr:false,ws:false,watch:null},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]}});
  const load=p=>vite.ssrLoadModule("/src/"+p);
  const {Minimap}=await load("ui/Minimap/Minimap.tsx");
  const {useMotionView}=await load("store/session/networkViews.ts");
  const {useNetworkStore:network}=await load("store/session/networkStore.ts");
  const {useSocialStore:social}=await load("store/social/socialStore.ts");
  const {useWorldStore:world}=await load("store/world/worldStore.ts");
  const {useCityChart:chart}=await load("ui/Minimap/cityChartStore.ts");
  const {decodeCityChart}=await load("ui/Minimap/cityChart.ts");
  const {useMapTelemetryStore:pose}=await load("store/telemetry/mapTelemetry.ts");
  client=await load("net/socialClient.ts");
  const requests=[];
  client.setSocialConnection({readyState:WebSocket.OPEN,send:s=>requests.push(JSON.parse(s))});
  const streets=decodeCityChart([2,"-5000,-2000,5000;4999,-2000,5000;"]);
  const map={map_id:room.map,combat_world_id:14,map_revision:"r",combat_allowed:false,collider_chunks:[]};
  const snapshot=speed=>({tick:1,received_at_ms:performance.now(),entities:[{...car,speed}]});
  const stops=[{placeId:"civic-fuel",name:"Nearby fuel",x:30,z:30,fuel:true}];
  world.setState({map});
  chart.setState({view:{key:"test",world:14,revision:"r",homes:[],start:{x:0,z:0},stops,streets,travel:access}});
  social.setState({view,stagingSignIn:true});
  network.setState({...net,snapshot:snapshot(8)});
  pose.setState({x:0,y:1,z:0,yaw:0});
  root=createRoot(document.querySelector("main"));
  await act(async()=>root.render(h(Minimap,{forceExpanded:true,phoneMap:true})));
  const button=()=>document.querySelector("[data-teleports]");
  const submit=()=>document.querySelector(".dev-travel-go");
  assert.equal(button().textContent,"Test travel");
  await act(async()=>button().click());
  assert.equal(document.querySelector(".dev-travel select").value,"palm-launch");
  assert.equal(submit().disabled,true);
  assert.equal(requests.length,0);
  await act(async()=>network.setState({snapshot:snapshot(0)}));
  assert.equal(submit().disabled,false);
  const peers={...view,worlds:[{...room,players:2}]};
  await act(async()=>{social.setState({view:peers});submit().click();});
  assert.equal(button(),null);
  assert.equal(submit(),null);
  assert.ok(document.querySelector("[data-nearest-fuel]"));
  assert.equal(requests.length,0);
  await act(async()=>social.setState({view}));
  assert.equal(submit(),null);
  await act(async()=>button().click());
  await act(async()=>{network.setState({snapshot:snapshot(0)});submit().click();submit().click();});
  assert.equal(requests.length,1);
  const [{request_id,...request}]=requests;
  assert.deepEqual(request,{type:"social_request",action:"regional_teleport",world_id:14,point:"palm-launch"});
  assert.equal(useMotionView.getState().getMe().vehicle_id,id);
  await act(async()=>client.receiveSocialResult({ok:true,request_id,data:{teleported:true,point:launch.id}}));
  assert.equal(submit(),null);
  assert.match(document.querySelector(".gps-status").textContent,/Palm Avenue · Fleet start/);

  const {receiveHubActors,useHubStore:hub}=await load("game/hub/hubStore.ts");
  const walkingAccess=testTravelAccess("staging",{...data,native:{...data.native,...stationRelease,palm_foot_teleport:1}},sites);
  const actor={id:"me",feet:[0,0,1],yaw:0,speed:0,grounded:true};
  let tick=10;
  const walk=patch=>receiveHubActors({world_id:14,tick:tick++,actors:[{...actor,...patch}]},14);
  await act(async()=>{network.setState({snapshot:snapshot(0)});walk({});});
  assert.equal(button(),null,"An older server does not offer foot travel.");
  await act(async()=>{
    chart.setState({view:{...chart.getState().view,travel:walkingAccess}});
    walk({speed:1});
  });
  await act(async()=>button().click());
  assert.equal(submit().disabled,true);
  await act(async()=>walk({}));
  assert.match(submit().textContent,/Travel on foot/);
  const select=document.querySelector(".dev-travel select");
  assert.equal(select.options[3].textContent,"4 · "+station.label);
  await act(async()=>{select.value=station.id;select.dispatchEvent(new Event("change",{bubbles:true}));});
  assert.equal(requests.length,1,"Selecting a destination must not trigger travel.");
  await act(async()=>{network.setState({snapshot:snapshot(0)});submit().click();});
  const {request_id:foot,...travel}=requests[1];
  assert.deepEqual(travel,{...request,point:station.id,on_foot:true});
  await act(async()=>client.receiveSocialResult({ok:true,request_id:foot,data:{teleported:true,on_foot:true,point:station.id}}));
  assert.match(document.querySelector(".gps-status").textContent,/Palm Station · Garden court/);
  assert.match(document.querySelector(".gps-status").textContent,/Vehicle stayed behind/);
  const summon=()=>document.querySelector("[data-summon-vehicle]");
  assert.equal(summon(),null);
  await act(async()=>button().click());
  await act(async()=>{walk({feet:benches[0].feet,bench:benches[0].id});submit().click();});
  assert.equal(hub.getState().actors.me.bench,benches[0].id);
  assert.equal(button(),null);
  assert.equal(submit(),null);
  assert.equal(requests.length,2,"Sitting down cancels an open picker.");
  const feet=[7451.3,12.565,14639.6];
  await act(async()=>walk({feet,summon:true}));
  assert.match(summon().textContent,/Baja No. 27/);
  await act(async()=>{social.setState({view:peers});summon().click();});
  assert.equal(summon(),null);
  assert.equal(requests.length,2);
  await act(async()=>{social.setState({view});network.setState({snapshot:snapshot(0)});});
  await act(async()=>{summon().click();summon().click();});
  assert.equal(requests.length,3);
  const {request_id:call,...dispatch}=requests[2];
  assert.deepEqual(dispatch,{type:"social_request",action:"regional_delivery",world_id:14});
  await act(async()=>client.receiveSocialResult({ok:true,request_id:call,data:{vehicle:id,world_id:14,point:station.id}}));
  const delivery={vehicle:id,drop:[station.x,12.4,station.z],yaw:Math.PI,grade:0,elapsed_ms:50,duration_ms:10000};
  await act(async()=>walk({feet,delivery}));
  assert.deepEqual(hub.getState().actors.me.delivery,delivery);
  assert.equal(button(),null);
  assert.equal(summon(),null);
});

test("I-5 bend points require both installed directions without renumbering existing markers",()=>{
  const south={id:"i5-bend-south",label:"I-5 S · Toward Coronado Ave",x:7097.675,z:14844};
  const north={id:"i5-bend-north",label:"I-5 N · Toward Palm Ave",x:7420.39,z:15325.924};
  const read=(pair,palm_exit4=1)=>testTravelAccess("staging",{...data,native:{
    ...data.native,...stationRelease,palm_north:1,palm_exit4,palm_bend_points:pair}},sites).sites;
  const original=read(undefined);
  assert.deepEqual(read([south,north]),[...original,south,north]);
  for(const invalid of [[north,south],[south],[south,null],[south,{...north,z:15300}],[south,south]])
    assert.deepEqual(read(invalid),original);
  assert.deepEqual(read([south,north],0),original);
});
