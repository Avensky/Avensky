import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {act,createElement as h} from 'react';
import {createRoot} from 'react-dom/client';

test('minimap team radio shows allies and only enemies detected by living teammates',async t=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true}),old=new Map();let vite,root;
 for(const[key,value]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true})){
  old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 }
 document.hasFocus=()=>true;Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});
 try{
  vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});const load=p=>vite.ssrLoadModule('/src/'+p);
  const {minimapContacts:contacts,projectMinimapContact:project,MINIMAP_ALLY_COLOR:blue,MINIMAP_ENEMY_COLOR:orange}=await load('ui/Minimap/minimapContacts.ts');
  const vehicle=(id,team,x,z=0,extra={})=>({id,kind:'car',vehicle_id:'brz',room_id:4,team,position:[x,1,z],rotation:[0,0,0,1],health:{hp:500,defeated:false},...extra});
  const snapshot=entities=>({tick:1,entities});
  await t.test('an ally reveals a distant enemy to the entire team; boundary is inclusive and exits hide immediately',()=>{
   const me=vehicle('me','red',0),ally=vehicle('ally','red',1000),edge=vehicle('edge','blue',1150),outside=vehicle('outside','blue',1150.001),near=vehicle('near','blue',0,150);
   assert.deepEqual(contacts(snapshot([me,ally,edge,outside,near]),'me').map(c=>c.id),['ally','edge','near']);
   edge.position[0]=1151;assert.deepEqual(contacts(snapshot([me,ally,edge]),'me').map(c=>c.id),['ally']);
  });
  await t.test('defeated allies remain visible but cannot detect; dead enemies and other worlds stay hidden',()=>{
   const me=vehicle('me','blue',0),ally=vehicle('ally','blue',1000,0,{health:{hp:0,defeated:true}}),enemy=vehicle('enemy','red',1050),dead=vehicle('dead','red',5,0,{health:{hp:0,defeated:true}}),elsewhere=vehicle('other-world','red',3,0,{room_id:5});
   const found=contacts(snapshot([me,ally,enemy,dead,elsewhere]),'me');assert.deepEqual(found.map(c=>c.id),['ally']);assert.equal(found[0].defeated,true);
   me.health={hp:0,defeated:true};ally.health={hp:500,defeated:false};assert.deepEqual(contacts(snapshot([me,ally,enemy]),'me').map(c=>c.id),['ally','enemy'],'living teammate supplies detection even when self is defeated');
  });
  await t.test('unknown teams, missing local body and nonfinite positions never reveal targets',()=>{
   const me=vehicle('me','red',0),enemy=vehicle('enemy','blue',1);
   assert.deepEqual(contacts(snapshot([me,enemy]),'missing'),[]);assert.deepEqual(contacts(snapshot([{...me,team:undefined},enemy]),'me'),[]);
   assert.deepEqual(contacts(snapshot([me,{...enemy,team:undefined},vehicle('bad','red',NaN),vehicle('infinite','blue',Infinity)]),'me'),[]);
   assert.deepEqual(contacts(snapshot([me,enemy]),'me',NaN),[]);assert.deepEqual(contacts(snapshot([me,enemy]),'me',-1),[]);
   assert.deepEqual(contacts(snapshot([{...me,position:[0,NaN,0]},enemy]),'me'),[]);
  });
  await t.test('far contacts stay inside both map shapes without changing nearby positions',()=>{
   const near={id:'near',side:'ally',defeated:false,x:10,z:20},far={...near,x:1000,z:1000};
   assert.deepEqual(project(near,0,0,600,true),{x:10,z:20,edge:false});
   const circle=project(far,0,0,600,true),square=project(far,0,0,600,false);
   assert(circle.edge);assert(Math.hypot(circle.x,circle.z)<300);assert.deepEqual(square,{x:276,z:276,edge:true});assert.equal(project(far,0,0,0,true),null);
  });
  const {useNetworkStore:network}=await load('store/session/networkStore.ts'),{useMapTelemetryStore:pose}=await load('store/telemetry/mapTelemetry.ts'),{Minimap}=await load('ui/Minimap/Minimap.tsx');
  const me=vehicle('me','red',0),ally=vehicle('ally','red',1000),enemy=vehicle('enemy','blue',1100),hidden=vehicle('hidden','blue',400);
  network.setState({connected:true,playerId:'me',room_id:4,snapshot:{tick:1,received_at_ms:performance.now(),entities:[me,ally,enemy,hidden]}});pose.setState({x:0,z:0,yaw:0});
  root=createRoot(document.getElementById('root'));
  await t.test("the in-game Navigation menu arms and dismisses the Summit time trial",async()=>{
    const {useWorldStore:world}=await load("store/world/worldStore.ts");
    const {useNavigationStore:nav}=await load("store/world/navigationStore.ts");
    const {useSummitTrial}=await load("ui/Minimap/summitTrialSession.ts");
    const map=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url)));
    try {
      await act(async()=>{world.setState({map});root.render(h(Minimap,{forceExpanded:true}));});
      const entrance=()=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("Summit"));
      assert.equal(entrance().textContent,"Summit time trial");
      assert.equal(useSummitTrial.getState().active,null);
      await act(async()=>entrance().click());
      assert.equal(entrance().getAttribute("aria-pressed"),"true");
      assert.ok(nav.getState().destination);
      const route=document.querySelector('g[aria-label="La Jolla Summit time trial"]');
      assert.deepEqual(Array.from(route.querySelectorAll("title"),el=>el.textContent),
        ["Mount Soledad start","Checkpoint 1","Checkpoint 2","La Jolla Shores finish"]);
      assert.match(document.querySelector(".gps-status").textContent,/cross the summit start downhill/i);
      await act(async()=>entrance().click());
      assert.equal(nav.getState().destination,null);
      assert.equal(document.querySelector('g[aria-label="La Jolla Summit time trial"]'),null);
    } finally {
      await act(async()=>{root.render(null);world.setState({map:null});nav.getState().setDestination(null);});
    }
  });
  await t.test('actual map renders relationship colours and keeps shared detection while self is stationary',async()=>{
   await act(async()=>root.render(h(Minimap,{forceExpanded:true})));
   const allyDot=document.querySelector('[data-player-id="ally"]'),enemyDot=document.querySelector('[data-player-id="enemy"]');assert(allyDot);assert(enemyDot);assert.equal(allyDot.getAttribute('fill'),blue);assert.equal(enemyDot.getAttribute('fill'),orange);assert.equal(allyDot.dataset.edge,'true');
   assert.equal(document.querySelector('[data-player-id="me"]'),null,'existing arrow owns self');assert.equal(document.querySelector('[data-player-id="hidden"]'),null);
   await act(async()=>network.setState({snapshot:{tick:2,received_at_ms:performance.now(),entities:[me,ally,{...enemy,position:[1200,1,0]},hidden]}}));
   assert.equal(document.querySelector('[data-player-id="enemy"]'),null,'enemy leaves shared detection without needing local movement');assert(document.querySelector('[data-player-id="ally"]'));
  });
  await t.test('carrier rings decorate visible contacts and self without revealing a hidden enemy carrier',async()=>{
   const flags=carriers=>({match_id:'carrier-round',phase:'running',flags:carriers.map(([team,carrier])=>({team,carrier,status:'carried',base:[0,1,0],position:[0,1,0],return_remaining_s:0}))});
   const data={tick:3,received_at_ms:performance.now(),entities:[me,ally,enemy,hidden],match_state:flags([['red','hidden'],['blue','ally']])};
   const found=contacts(data,'me');assert.equal(found.find(c=>c.id==='ally').carryingFlag,'blue');assert.equal(found.find(c=>c.id==='hidden'),undefined);
   await act(async()=>{network.setState({connected:false});network.setState({connected:true,snapshot:data});});
   const allyCarrier=document.querySelector('[data-carrier-id="ally"]');assert(allyCarrier);assert.equal(document.querySelector('[data-carrier-id="hidden"]'),null,'flag metadata must not reveal a distant enemy');
   const ring=allyCarrier.querySelector('.map-carrier-ring'),dot=document.querySelector('[data-player-id="ally"]');assert(ring);assert.equal(ring.getAttribute('cx'),dot.getAttribute('cx'));assert.equal(ring.getAttribute('cy'),dot.getAttribute('cy'));assert.equal(allyCarrier.querySelector('path,rect'),null,'carrier decoration is circular, without an offset box-shaped glyph');assert.equal(dot.getAttribute('fill'),blue,'objective ring preserves relationship colour');
   await act(async()=>{network.setState({connected:false});network.setState({connected:true,snapshot:{...data,match_state:flags([['red','enemy'],['blue','me']])}});});
   assert(document.querySelector('[data-carrier-id="enemy"]'));assert(document.querySelector('[data-self-carrier="true"]'));
   assert.equal(document.querySelector('[data-player-id="me"]'),null,'self has a ring, not a duplicate relationship dot');
   await act(async()=>{network.setState({connected:false});network.setState({connected:true,snapshot:{...data,match_state:{...data.match_state,flags:[]}}});});
   assert.equal(document.querySelectorAll('.map-flag-carrier').length,0,'dropped/returned flags remove carrier decoration');
  });
  await t.test('disconnect, room change and body/world reset remove old contacts immediately inside the display interval',async()=>{
   await act(async()=>network.setState({connected:false}));assert.equal(document.querySelectorAll('[data-player-id]').length,0);
   await act(async()=>network.setState({connected:true,snapshot:{tick:3,received_at_ms:performance.now(),entities:[me,ally]}}));assert(document.querySelector('[data-player-id="ally"]'));
   await act(async()=>network.setState({room_id:5}));assert.equal(document.querySelectorAll('[data-player-id]').length,0,'new room must not use stale old-room snapshots');
   await act(async()=>network.setState({room_id:4}));assert(document.querySelector('[data-player-id="ally"]'));
   await act(async()=>network.setState({snapshot:{tick:4,entities:[ally]}}));assert.equal(document.querySelectorAll('[data-player-id]').length,0,'local body removal clears immediately');
   await act(async()=>network.setState({snapshot:null}));assert.equal(document.querySelectorAll('[data-player-id]').length,0);
  });
  await t.test('GPS follows position, updates a changed destination and clears an out-of-range route',async()=>{
   const {useWorldStore:world}=await load('store/world/worldStore.ts');
   const {useNavigationStore:nav}=await load('store/world/navigationStore.ts');
   await act(async()=>root.render(null));
   const oldInterval=window.setInterval;window.setInterval=()=>0;
   try {
   await act(async()=>root.render(h(Minimap,{forceExpanded:true})));
   const road={id:'straight',kind:'road',center:[0,0,0],half_extents:[200,1,10]};
   await act(async()=>{
    world.setState({map:{collider_chunks:[{boxes:[road]}]}});
    pose.setState({x:0,z:0,yaw:0});
    nav.getState().setDestination({x:100,z:0});
   });
   assert.equal(document.querySelector('[data-map-trails]'),null);
   const path=()=>document.querySelector('.gps-map polyline')?.getAttribute('points')??null;
   assert.equal(path(),'0,0 100,0');
   await act(async()=>pose.setState({yaw:90}));assert.equal(path(),'0,0 100,0');
   await act(async()=>pose.setState({x:20}));assert.equal(path(),'20,0 100,0');
   await act(async()=>nav.getState().setDestination({x:-60,z:0}));assert.equal(path(),'20,0 -60,0');
   await act(async()=>pose.setState({z:90}));assert.equal(path(),null);
   await act(async()=>{pose.setState({z:0});nav.getState().setDestination(null);});assert.equal(path(),null);
   } finally {
    await act(async()=>{root.render(null);world.setState({map:null});nav.getState().setDestination(null);});
    window.setInterval=oldInterval;
   }
  });
  await t.test('both map views pick up the shared breach and clear it on reset',async()=>{
   const {useWorldStore:world}=await load('store/world/worldStore.ts');
   const {guardrail}=await load('worldBuilder/generation/harborPieces.ts');
   const {ConsoleNavigationGlance}=await load('ui/Minimap/Minimap.tsx');
   const rail=guardrail("barrier",-1.75,36,1.75,36,0);
   rail.size[0]=10.5;
   const map={map_id:"road_precision",cell:[100,100],collider_chunks:[],authored_layout:{repeat:false,objects:[rail]}};
   const damage=hp=>network.setState({snapshot:{tick:8,entities:[me,ally],asset_health:{"@barrier:1":hp}}});
   const warnings=()=>document.querySelectorAll('[aria-label="Broken guardrail"]').length;
   const previous=pose.getState(),oldInterval=window.setInterval;
   window.setInterval=()=>0;
   try {
    await act(async()=>{
     world.setState({map}); damage(2);
     root.render(h('div',null,h(Minimap,{forceExpanded:true}),h(ConsoleNavigationGlance)));
    });
    await act(async()=>pose.setState({x:0,y:1,z:14,yaw:0}));
    assert.equal(warnings(),0);
    await act(async()=>damage(0));
    assert.equal(warnings(),2);
    await act(async()=>pose.setState({y:9}));
    assert.equal(warnings(),0);
    await act(async()=>pose.setState({y:1}));
    assert.equal(warnings(),2);
    await act(async()=>network.setState({snapshot:null}));
    assert.equal(warnings(),0);
   } finally {
    window.setInterval=oldInterval;
    await act(async()=>{root.render(null);world.setState({map:null});pose.setState(previous);});
   }
  });
  await t.test('Regional Drive cycles the three trail stops and shares the GPS route with the dash',async()=>{
   const {useWorldStore:world}=await load('store/world/worldStore.ts');
   const {useNavigationStore:nav}=await load('store/world/navigationStore.ts');
   const {regionalDrive,regionalMap}=await load('worldBuilder/generation/regionalDrive.ts');
   const {ConsoleNavigationGlance}=await load('ui/Minimap/Minimap.tsx');
   const layout=regionalDrive("downtown"),map=regionalMap(layout);
   const {position:[x,y,z],yaw}=layout.spawns[0],previous=pose.getState();
   const stops=[['trail-bluff','Bluff Dirt Trail'],['trail-dunes','Sand Dunes'],['trail-shore','Shoreline Drive']];
   const full=selector=>document.querySelector('.map-full '+selector);
   const dash=selector=>document.querySelector('.console-navigation-glance '+selector);
   const oldInterval=window.setInterval;window.setInterval=()=>0;
   try {
    await act(async()=>{
     world.setState({map});
     root.render(h('div',null,h(Minimap,{forceExpanded:true}),h(ConsoleNavigationGlance)));
    });
    await act(async()=>pose.setState({x,y,z,yaw}));
    assert.equal(full('[data-map-trails]').textContent,'Trails');
    assert.equal(dash('[data-map-trails]'),null);
    assert.equal(full('.gps-status').textContent,'TRAILS · DIRT & SAND');
    const markers=[...document.querySelectorAll('.map-full .gps-map circle title')];
    const circuit=full('[aria-label="Show Regional Drive"]');
    await act(async()=>circuit.click());
    assert.equal(circuit.getAttribute('aria-pressed'),'true');
    for(const [id,name] of [...stops,stops[0]]){
     const button=full('[data-map-trails]');
     assert.equal(button.getAttribute('aria-label'),'Route to '+name);
     await act(async()=>button.click());
     assert.equal(circuit.getAttribute('aria-pressed'),'false');
     const dest=nav.getState().destination;
     assert.equal(dest.trailId,id);
     const marker=markers.find(t=>t.textContent===name).parentNode;
     assert.deepEqual([dest.x,dest.z],['cx','cy'].map(k=>Number(marker.getAttribute(k))));
     const route=full('.gps-map polyline').getAttribute('points');
     const [left,top,width,depth]=full('.gps-map').getAttribute('viewBox').split(' ').map(Number);
     for(const pair of route.split(' ')){
      const [a,b]=pair.split(',').map(Number);
      assert(a>=left && a<=left+width && b>=top && b<=top+depth,'full map frames every turn');
     }
     assert.equal(dash('.gps-map').getAttribute('viewBox').split(' ')[2],'600');
     const [u,v]=route.split(' ').at(-1).split(',').map(Number);
     assert(Math.hypot(u-dest.x,v-dest.z)<4,name+' reaches the marked stop');
     assert.equal(dash('.gps-map polyline').getAttribute('points'),route);
     assert(full('.gps-status').textContent.startsWith(name+' · '));
     assert.equal(dash('.gps-status').textContent,full('.gps-status').textContent);
    }
    await act(async()=>full('[aria-label="Clear GPS destination"]').click());
    assert.equal(nav.getState().destination,null);
    assert.equal(document.querySelector('.gps-map polyline'),null);
    assert.equal(full('[data-map-trails]').getAttribute('aria-label'),'Route to Bluff Dirt Trail');
   } finally {
    await act(async()=>{root.render(null);world.setState({map:null});nav.getState().setDestination(null);pose.setState(previous);});
    window.setInterval=oldInterval;
   }
  });
  await t.test('the expanded Alpine overlay fits every bend and leaves driver zoom intact',async()=>{
   const {useWorldStore:world}=await load('store/world/worldStore.ts');
   const {alpineCircuit}=await load('worldBuilder/generation/alpineCircuit.ts');
   const layout=alpineCircuit({seed:41,levels:2,biome:"forest",flicker:false});
   const map={map_id:layout.map_id,authored_layout:layout,collider_chunks:[]};
   await act(async()=>{world.setState({map});root.render(h(Minimap,{forceExpanded:true}));});
   assert.equal(document.querySelector('[data-map-trails]'),null);
   const button=document.querySelector('[aria-label="Show Alpine Circuit"]');
   const view=()=>document.querySelector('.gps-map').getAttribute('viewBox').split(' ').map(Number);
   const original=view();
   await act(async()=>button.click());
   const [left,top,width,depth]=view();
   const path=document.querySelector('.gps-map polyline').getAttribute('points').split(' ');
   assert(path.length>100);
   for(const point of path){
    const [x,z]=point.split(',').map(Number);
    assert(x>left&&x<left+width&&z>top&&z<top+depth,point);
   }
   await act(async()=>document.querySelector('[aria-label="Map zoom in"]').click());
   assert.equal(view()[2],width/2);
   await act(async()=>button.click());
   assert.deepEqual(view(),original);
   assert.equal(document.querySelector('.gps-map polyline'),null);
   await act(async()=>{root.render(null);world.setState({map:null});});
  });
  await t.test('Free Drive lists nearby street pins and marks the nearest fuel without drawing a route',async()=>{
   const {useWorldStore:world}=await load('store/world/worldStore.ts');
   const {useNavigationStore:gps}=await load('store/world/navigationStore.ts');
   const {useCityChart:chart}=await load('ui/Minimap/cityChartStore.ts');
   const previous=pose.getState(), oldInterval=window.setInterval;
   window.setInterval=()=>0;
   const map={map_id:"binational_practice",combat_world_id:4,map_revision:"r",collider_chunks:[]};
   const {admittedCityChart,decodeCityChart,loganRevision}=await load('ui/Minimap/cityChart.ts');
   const streets=decodeCityChart([2,"-5000,-2000,5000;4999,-2000,5000;"]);
   const view=()=>document.querySelector(".gps-map").getAttribute("viewBox").split(" ").map(Number);
   const resize=globalThis.ResizeObserver;
   let measure;
   globalThis.ResizeObserver=class {
    constructor(cb){measure=(width,height)=>cb([{contentRect:{width,height}}]);}
    observe(){measure(320,640);}
    disconnect(){}
   };
   const stops=[
    {placeId:"civic-far-fuel-frontage",name:"Far stop",x:850,z:200,fuel:true},
    {placeId:"civic-near-fuel-frontage",name:"Near stop",x:550,z:10,fuel:true},
    {placeId:"civic-park-frontage",name:"Park",x:50,z:10,fuel:false},
   ];
   try {
    await act(async()=>{
     world.setState({map});
     chart.setState({view:{key:"test",world:4,revision:"r",homes:[],start:{x:0,z:0},stops,streets:null}});
     root.render(h(Minimap,{forceExpanded:true,phoneMap:true}));
    });
    await act(async()=>pose.setState({x:0,y:1,z:0,yaw:0}));
    let retried=false;
    await act(async()=>chart.setState({view:{...chart.getState().view,retry:()=>{retried=true;}}}));
    await act(async()=>document.querySelector(".city-load button").click());
    assert.ok(retried);
    await act(async()=>chart.setState({view:{...chart.getState().view,retry:undefined,streets}}));
    const full=document.querySelector("[data-full-city]");
    assert.equal(full.getAttribute("aria-pressed"),"true");
    assert.ok(document.querySelector(".city-scale"));
    assert.equal(document.querySelectorAll('[aria-label="Free Drive streets"] path').length,2);
    assert.deepEqual(view().map(Math.round),[-4600,-11200,11200,22400]);
    await act(async()=>measure(640,320));
    assert.deepEqual(view().map(Math.round),[-21400,-11200,44800,22400]);
    await act(async()=>document.querySelector('[aria-label="Map zoom in"]').click());
    assert.deepEqual(view().map(Math.round),[-10200,-5600,22400,11200]);
    await act(async()=>document.querySelector("[data-follow-driver]").click());
    assert.deepEqual(view(),[-600,-300,1200,600]);
    await act(async()=>full.click());
    assert.equal(full.getAttribute("aria-pressed"),"true");
    const toggle=document.querySelector('[data-map-places]');
    await act(async()=>toggle.click());
    const places=[...document.querySelectorAll('[data-gps-place]')];
    assert.equal(places.length,3);
    assert.match(places[0].textContent,/Park/);
    await act(async()=>places[0].click());
    assert.equal(gps.getState().destination.placeId,stops[2].placeId);
    assert.equal(full.getAttribute("aria-pressed"),"false");
    assert.equal(view()[3],300);
    assert.equal(document.activeElement,toggle);
    await act(async()=>document.querySelector('[data-nearest-fuel]').click());
    assert.deepEqual(gps.getState().destination,{placeId:stops[1].placeId,x:550,z:10});
    assert.match(document.querySelector('.gps-status').textContent,/Near stop.*Stop within/);
    assert.equal(document.querySelector('.gps-map polyline'),null);
    assert.equal(document.querySelector("[data-bay-loop]"), null);
    assert.equal(document.querySelector("[data-street-reference]"), null);
    const pavement = admittedCityChart({ map:map.map_id, world_id:4, main_world_id:4, profile_id:"driver",
      map_revision:loganRevision, native:{source:"regional_mixed",halted:false},
      road_overview:[2,"822,1482,1;3602,2750,1;7322,2825,1;7322,2020,1;5245,1270,1;4000,795,1;1125,-425,1;1387,503,1;"] },4,loganRevision);
    await act(async()=>{
     world.setState({map:{...map,map_revision:loganRevision}});
     chart.setState({view:{...chart.getState().view,revision:loganRevision,streets:pavement}});
    });
    const savedPin=gps.getState().destination;
    const compare = document.querySelector("[data-street-reference]");
    const references = () => document.querySelector('[aria-label="Census street reference"]');
    assert.equal(references(), null);
    await act(async()=>compare.click());
    assert.equal(compare.getAttribute("aria-pressed"), "true");
    assert.equal(references().nextElementSibling.getAttribute("aria-label"), "Free Drive streets");
    assert.match(document.querySelector(".city-reference-key").textContent, /Installed pavement.*2025 Census/);
    const selection = document.querySelector('[aria-label="Zoom to a street"]');
    assert.ok([...selection.options].some(o=>o.value==="Coronado Bridge"));
    const overviewRange = view()[3];
    await act(async()=>{
      selection.value = "Logan Ave";
      selection.dispatchEvent(new Event("change", {bubbles:true}));
    });
    assert.ok(view()[3] < overviewRange);
    assert.deepEqual([...references().querySelectorAll("title")].map(t=>t.textContent), ["Logan Ave"]);
    await act(async()=>measure(320,640));
    assert.equal(view()[3], 2 * view()[2]);
    const beforeHide = view();
    await act(async()=>compare.click());
    assert.equal(references(),null);
    assert.deepEqual(view(),beforeHide);
    assert.deepEqual(gps.getState().destination,savedPin);
    await act(async()=>compare.click());
    await act(async()=>document.querySelector("[data-bay-loop]").click());
    assert.equal(references(),null);
    assert.equal(document.querySelectorAll('[aria-label="Bay Loop landmarks"] title').length,8);
    assert.match(document.querySelector(".city-loop-key").textContent,/Clockwise.*I-5 South.*Imperial Beach.*Orange/);
    await act(async()=>document.querySelector("[data-loop-direction]").click());
    assert.match(document.querySelector(".city-loop-key").textContent,/Counterclockwise.*Pomona.*Imperial Beach.*I-5 North/);
    assert.equal(document.querySelector('.gps-map polyline'),null);
    assert.deepEqual(gps.getState().destination,savedPin);
    await act(async()=>full.click());
    assert.equal(document.querySelector(".city-loop-key"),null);
    await act(async()=>world.setState({map:{...map,map_revision:"other"}}));
    assert.equal(document.querySelector('[data-nearest-fuel]'),null);
   } finally {
    await act(async()=>{root.render(null);chart.setState({view:null});world.setState({map:null});gps.getState().setDestination(null);pose.setState(previous);});
    window.setInterval=oldInterval;
    if(resize)globalThis.ResizeObserver=resize;else delete globalThis.ResizeObserver;
   }
  });
  await t.test('the full GPS directory selects a civic curb, labels the route and restores focus',async()=>{
   const {useWorldStore:world}=await load('store/world/worldStore.ts');
   const {useNavigationStore:gps}=await load('store/world/navigationStore.ts');
   const {geographicDistrict,geoDefault}=await load('worldBuilder/generation/geoDistrict.ts');
   const {layout}=geographicDistrict({...geoDefault,waterfront:true});
   const {lakeMap}=await load('worldBuilder/generation/lakeAster.ts');
   const [x,y,z]=layout.spawns[0].position, previous=pose.getState();
   const oldInterval=window.setInterval;window.setInterval=()=>0;
   try {
   await act(async()=>{
    world.setState({map:lakeMap(layout,"Waterfront drive")});
    root.render(h(Minimap,{forceExpanded:true}));
   });
   await act(async()=>pose.setState({x,y,z,yaw:layout.spawns[0].yaw}));
   const toggle=document.querySelector('[data-map-places]');
   await act(async()=>toggle.click());
   const places=[...document.querySelectorAll('[data-gps-place]')];
   assert.equal(places.length,10);assert.equal(document.activeElement,places[0]);
   await act(async()=>places.find(p=>p.textContent.includes("Central Library")).click());
   assert.equal(gps.getState().destination.placeId,'waterfront-library');
   assert.match(document.querySelector('.gps-status').textContent,/Central Library/);
   assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(document.activeElement,toggle);
   assert.ok(document.querySelector('.gps-map polyline'));
   } finally {
    window.setInterval=oldInterval;
    await act(async()=>{root.render(null);gps.getState().setDestination(null);world.setState({map:null});pose.setState(previous);});
   }
  });
  await t.test('the municipal circuit flag displays the next gate and keeps a timed lap while the map is folded',async()=>{
   const {useWorldStore:world}=await load('store/world/worldStore.ts');
   const {liveDrivingMap,liveCircuit}=await load('navigation/lanes/liveDrivingMap.ts');
   const {pilotCourse}=await load('navigation/lanes/lanePilot.ts');
   const {updateViaductLap}=await load('ui/Minimap/viaductLapSession.ts');
   const source=JSON.parse(readFileSync(new URL('../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json',import.meta.url)));
   const map={...source,collider_chunks:[]},track=liveCircuit(liveDrivingMap(map,"",0,0)).track;
   const pilot=pilotCourse(track),toggle=()=>document.querySelector('[aria-label="Show Municipal Viaduct Circuit"]');
   await act(async()=>{world.setState({map});root.render(h(Minimap,{forceExpanded:true}));});
   await act(async()=>{toggle().focus();toggle().click();});
   assert.equal(document.activeElement,toggle());
   assert.match(document.querySelector('.gps-status').textContent,/Cross the checkered line/);
   assert.ok([...document.querySelectorAll('.gps-map title')].some(n=>n.textContent==='Gate 8'));
   await act(async()=>root.render(null));
   let tick=0;
   for(let s=-10;s<pilot.length+13;s+=4){
    const p=pilot.sample((s+pilot.length)%pilot.length);
    updateViaductLap('local:practice',map,{tick:tick+=8},{position:[p.x,p.y+.9,p.z],wheels:[{grounded:true}]});
   }
   await act(async()=>root.render(h(Minimap,{forceExpanded:true})));
   await act(async()=>toggle().click());
   assert.match(document.querySelector('.gps-status').textContent,/Gate 2\/8 next.*Lap 1 .*Best/);
   await act(async()=>{updateViaductLap(null,null,null,null);root.render(null);});
  });
  await t.test('map opens once per deployment and round, preserving later collapse and saved size',async()=>{
   const {useHudPanelsStore:panels}=await load('store/hud/hudPanelsStore.ts'),{MinimapSessionLifecycle}=await load('ui/Minimap/MinimapSessionLifecycle.tsx'),{useUIStore:ui}=await load('store/menus/uiStore.ts'),{usePreferencesStore:prefs}=await load('store/preferences/preferencesStore.ts');
   const size=prefs.getState().minimapScale;
   await act(async()=>{root.render(null);panels.setState({map:false,mapSessionKey:null});ui.setState({screen:'sandbox',overlay:null,isModeLoading:false});network.setState({connected:true,playerId:'me',room_id:4,snapshot:{tick:10,entities:[me,ally]}});root.render(h(MinimapSessionLifecycle));});
   assert.equal(panels.getState().map,true);await act(async()=>panels.getState().toggle('map'));assert.equal(panels.getState().map,false);
   await act(async()=>network.setState({snapshot:{tick:11,entities:[me,ally]}}));assert.equal(panels.getState().map,false,'ordinary snapshots do not reopen');
   await act(async()=>{ui.setState({overlay:'pause'});ui.setState({overlay:null});});assert.equal(panels.getState().map,false,'closing a pause menu preserves collapse');
   await act(async()=>network.setState({snapshot:{tick:12,entities:[me,ally],match_state:{match_id:'real-round',phase:'running',flags:[]}}}));assert.equal(panels.getState().map,true,'official round start opens once');
   await act(async()=>panels.getState().toggle('map'));await act(async()=>network.setState({snapshot:{tick:13,entities:[me,ally],match_state:{match_id:'real-round',phase:'running',flags:[]}}}));assert.equal(panels.getState().map,false);
   await act(async()=>{ui.setState({screen:'mode_select'});ui.setState({screen:'sandbox'});});assert.equal(panels.getState().map,true,'fresh deployment reopens');assert.equal(prefs.getState().minimapScale,size,'opening is not a saved scale preference change');
  });
 }finally{if(root)await act(async()=>root.unmount());await vite?.close();dom.window.close();for(const[key,value]of old)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
});
