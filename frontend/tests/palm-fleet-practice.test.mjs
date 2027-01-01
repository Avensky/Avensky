import test from "node:test";
import assert from "node:assert/strict";
import fleet from "../../avenlab-server/src/assets/staging-test-vehicles.json" with {type:"json"};
import pickups from "../../avenlab-server/src/assets/workshop-trucks.json" with {type:"json"};
import approved from "../../avenlab-server/src/assets/regional-work-fleet.json" with {type:"json"};
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import {nearStart, practiceRole, practiceStops, practiceRun} from "../src/game/hub/palmPracticeRun.ts";
import {palmStops, outerLane} from "../src/world/palmStops.ts";
import {westSection} from "../src/world/palmWestSurface.ts";
import {onPalmWest,palmWest} from "../src/world/palmWest.ts";

const bus = "stage-city-bus";
function parked(vehicle_id, stop) {
  const fit = [...fleet,...pickups].find(row=>row.id===vehicle_id);
  const {x,y,z,direction:d} = stop;
  const wheels = [[fit.frontAxle,fit.frontTrack],[fit.rearAxle,fit.rearTrack]].flatMap(([axle,track]) =>
    [-1,1].map(side => ({
      grounded:true, position:[x+d*axle, y+fit.wheelRadius, z+side*track/2],
    })));
  return { vehicle_id, wheels, speed:0, position:[x,y+fit.originY,z], rotation:[0,d*Math.SQRT1_2,0,Math.SQRT1_2] };
}

test("Palm has distinct signed bus and loading zones past each junction, clear of bicycle lanes", t=>{
  const layers = palmWest();
  t.after(()=>layers.forEach(layer=>layer.geometry.dispose()));
  for (const dir of ["west","east"]) {
    for (const [i, stop] of palmStops.bus[dir].entries()) {
      const loading = palmStops.loading[dir][i];
      assert.equal(stop.name,loading.name);
      assert.ok((loading.x-stop.x)*stop.direction>20);
      for (const {x,z,direction:d,zone} of [stop,loading]) {
        assert.ok(west.junctions.every(j=>Math.abs(x-j.x)>j.half+18));
        assert.ok(onPalmWest(x,z));
        assert.ok(Math.abs((z-westSection(x)[2])*d-outerLane)<1e-6);
        const color = layers.find(l=>l.layer===(zone==="bus"?18:16)).geometry.getAttribute("position");
        assert.ok(color.array.some((value,k)=>k%3===0 && Math.abs(value-x-4*d)<.1 &&
          Math.abs(color.array[k+2]-z)>5 && color.array[k+1]>stop.y+2), zone+" sign at "+x);
      }
    }
  }
});

test("Supported work vehicles start at the native westbound launch and can complete five stops both ways",()=>{
  assert.equal(approved.length,22);
  assert.equal(practiceRole("review-vito-ambulance"),"Rescue");
  assert.equal(practiceRole("review-shvan-92"),"Rescue");
  assert.equal(practiceRole("review-s730-2016"),"Freight");
  assert.equal(practiceRole("review-valley-32"),"Courier");
  assert.equal(practiceRole("review-tactical-44"),"Rescue");
  assert.equal(practiceRole("review-lightbody-85"),"Courier");
  assert.equal(practiceRole("review-colorado-z71"),"Courier");
  assert.equal(practiceRole("review-silverado-centennial"),"Utility");
  assert.equal(practiceRole("review-f150-raptor-crew"),"Courier");
  assert.equal(practiceRole("review-f450-platinum"),"Utility");
  assert.equal(practiceRole("review-cars3-2021-ram-1500-trx"),"Courier");
  assert.equal(practiceRole("review-cars3-ford-f-150-raptor"),"Courier");
  assert.equal(practiceRole("review-tacoma-baja"),undefined);
  assert.throws(()=>practiceRun("review-tacoma-baja","west"));
  assert.equal(practiceRole("brz"),undefined);
  assert.equal(practiceRole("stage-forklift"),undefined);
  assert.equal(practiceRole("review-w09-trx-recovery"),undefined);
  assert.equal(practiceRole("review-tacoma-single-cab"),"Delivery");
  assert.equal(practiceRole("review-tacoma-baja-sprint"),"Courier");
  assert.equal(practiceRole("review-strand-rescue-08"),"Rescue");
  assert.throws(()=>practiceRun("stage-tatra-815","west"));
  for (const id of approved) {
    const role = practiceRole(id);
    assert.ok(role,id);
    for(const direction of ["west","east"]) {
      const route = practiceStops(role,direction), run=practiceRun(id,direction);
      assert.equal(route.length,5);
      assert.equal(route[0].name,direction==="west"?"18th":"9th");
      const launch = parked(id,route[0]);
      if (direction==="west") launch.position=[6400,2.08,14650.86172];
      assert.equal(nearStart(role,launch),direction);
      let tick=0, view;
      for(const [i,stop] of route.entries()) {
        const car=parked(id,stop);
        for(const wheel of car.wheels) assert.ok(onPalmWest(wheel.position[0],wheel.position[2]));
        for(let j=0;j<=90;j++) {
          view=run(car,{tick:tick+=2});
          if (j<90) {
            assert.equal(view.done,false);
            assert.ok(view.title.includes(stop.name),id+" "+view.title);
          }
        }
        if (i<4) assert.ok(view.title.includes(route[i+1].name),id+" "+view.message);
        else assert.equal(view.done,true);
        assert.equal(view.passengers,role==="Bus" ? [4,7,5,6,0][i] : 0);
        tick+=900;
      }
      assert.match(view.message,({Bus:/passengers off/,Delivery:/10 parcels/,Collection:/12 bins/,Transport:/3 cars/,
        Freight:/8 pallets/,Utility:/5 poles/,Courier:/6 parts/,Rescue:/5 rescue kits/})[role]);
      assert.deepEqual(run(parked(id,route[0]),{tick:tick+2}),view);
    }
  }
});

test("Wrong level, facing, lane, speed or missing road contact interrupts the three-second hold",()=>{
  const [first,second]=palmStops.bus.west;
  for(const invalidate of [
    car=>car.position[1]+=4, car=>car.position[2]+=3.55, car=>car.position[2]-=2,
    car=>car.rotation[1]*=-1, car=>car.speed=-.5, car=>car.wheels[0].grounded=false,
    car=>car.wheels[1].position[2]-=4, car=>car.wheels.pop(), car=>car.position[0]-=7,
  ]) {
    const run=practiceRun(bus,"west"), car=parked(bus,first);
    for(let i=0;i<=10;i++) run(car,{simulation_time_s:i/4});
    const bad=parked(bus,first); invalidate(bad);
    assert.doesNotMatch(run(bad,{simulation_time_s:2.75}).message,/hold/);
    for(let i=12;i<24;i++) assert.match(run(car,{simulation_time_s:i/4}).title,/18th/);
    assert.match(run(car,{simulation_time_s:6}).title,/16th/);
  }
  const run=practiceRun(bus,"west"), car=parked(bus,first);
  for(let i=0;i<90;i++) assert.match(run(parked(bus,second),{tick:i*5}).title,/18th/);
  for(const tick of [480,480,480,1200,2200,2210]) assert.match(run(car,{tick}).title,/18th/);
  assert.throws(()=>run(parked("stage-van",first),{tick:2220}));
});

test("Coalesced snapshots at a stationary work stop count three seconds without crediting rollback or stalls",()=>{
  for (const id of approved) {
    const [first] = practiceStops(practiceRole(id),"west");
    const parkedCar = parked(id,first), run = practiceRun(id,"west");
    for (const tick of [0,30,60,60,90,120,150,179]) {
      parkedCar.speed = tick===90 ? .31 : 0;
      assert.match(run(parkedCar,{tick}).title,/18th/);
    }
    assert.match(run(parkedCar,{tick:180}).title,/16th/);
    const rolling = practiceRun(id,"west");
    for(let tick=0;tick<=360;tick+=15) {
      const car = parked(id,first);
      car.position[0] += tick/60 * .19;
      car.speed = .19;
      assert.match(rolling(car,{tick}).title,/18th/);
    }
    const interrupted = practiceRun(id,"west");
    for (const tick of [0,60,120,200,260,320,270,330,390]) {
      assert.match(interrupted(parkedCar,{tick}).title,/18th/);
    }
  }
});

test("Practice HUD and phone follow the installed vehicle and release state on disconnect", async t=>{
  const {JSDOM}=await import("jsdom");
  const {createServer}=await import("vite");
  const {act,createElement:h,Fragment}=await import("react");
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
  const {CareerCourseReceipt,CareerCourseHud}=await load("game/hub/CareerCourseHud.tsx");
  const {usePracticePassengers}=await load("game/hub/palmPracticeStore.ts");
  const {PalmPracticeControls}=await load("game/hub/PalmPractice.tsx");
  function Cabin() {
    const count=usePracticePassengers("me"), other=usePracticePassengers("peer");
    return h("output",{"data-driver":count,"data-peer":other});
  }
  const {admittedSurfaces}=await load("reviews/driveFrame.ts");
  const {palmWestInstallations}=await load("world/regionalSurface.ts");
  const {useWorldStore:world}=await load("store/world/worldStore.ts");
  const {useNetworkStore:net}=await load("store/session/networkStore.ts");
  const map={map_id:"binational_practice",combat_world_id:42};
  const surface={};
  world.setState({map});
  const car={id:"me",room_id:42,...parked(bus,palmStops.bus.west[0])};
  const snapshot=tick=>({tick,entities:[car]});
  net.setState({room_id:42,playerId:"me",connected:true,snapshot:snapshot(1)});
  const main=document.querySelector("main");
  root=createRoot(main);
  await act(async()=>root.render(h(Fragment,null,h(CareerCourseReceipt),h(CareerCourseHud),h(PalmPracticeControls),h(Cabin))));
  assert.equal(main.textContent,"");
  admittedSurfaces.set(map,surface);
  await act(async()=>net.setState({snapshot:snapshot(2)}));
  assert.equal(main.textContent,"");
  palmWestInstallations.add(surface);
  await act(async()=>net.setState({snapshot:snapshot(3)}));
  assert.match(main.querySelector("aside").textContent,/Bus practice.*18th.*3 s/);
  await act(async()=>{
    for(let i=1;i<=6;i++) net.setState({snapshot:snapshot(3+i*30)});
  });
  assert.match(main.querySelector("aside").textContent,/16th.*4 aboard/);
  assert.equal(main.querySelector("output").dataset.driver,"4");
  assert.equal(main.querySelector("output").dataset.peer,"0");
  await act(async()=>main.querySelector("aside button").click());
  assert.equal(main.querySelector("output").dataset.driver,"0");
  assert.equal(main.querySelector("aside"),null);
  await act(async()=>[...main.querySelectorAll("button")].find(b=>b.textContent.includes("Eastbound")).click());
  assert.match(main.querySelector("aside").textContent,/9th/);
  await act(async()=>net.setState({connected:false}));
  assert.equal(main.textContent,"");
});
