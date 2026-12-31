import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

// Keep the actual control, network view and camera store. Only replace its
// request boundary so an acknowledgement cannot masquerade as a snapshot.
const fake = "virtual:trolley-social";
const social = {
  name:"trolley-social", enforce:"pre",
  resolveId(id, importer) {
    if (id === fake || (importer?.endsWith("/TrolleyControl.tsx") && id.endsWith("/net/socialClient"))) return "\0" + fake;
  },
  load(id) {
    if (id === "\0" + fake) return `
      export const calls=[];
      export function requestSocial(action, fields) {
        const {promise,resolve,reject}=Promise.withResolvers();
        calls.push({action,fields,resolve,reject});
        return promise;
      }`;
  },
};

test("Travel trolley dispatch follows server departures and releases its view on exit", async t=>{
  const dom=new JSDOM("<main></main>",{url:"http://localhost/"});
  const old=new Map();
  for (const [key,value] of Object.entries({window:dom.window,document:dom.window.document,
    localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true})) {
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
  vite=await createServer({configFile:false,plugins:[social],esbuild:{jsx:"automatic"},
    server:{middlewareMode:true,hmr:false,ws:false},appType:"custom",logLevel:"error",
    optimizeDeps:{noDiscovery:true,include:[]}});
  const load=path=>vite.ssrLoadModule("/src/"+path);
  const {TrolleyControl}=await load("game/hub/TrolleyControl.tsx");
  const {calls}=await vite.ssrLoadModule(fake);
  const {admittedSurfaces}=await load("reviews/driveFrame.ts");
  const {palmWestInstallations}=await load("world/regionalSurface.ts");
  const {useWorldStore:world}=await load("store/world/worldStore.ts");
  const {useNetworkStore:net}=await load("store/session/networkStore.ts");
  const {useGameStore:game}=await load("store/presentation/gameStore.ts");
  const {useLoganRide:ride}=await load("world/loganRide.ts");
  const map={map_id:"binational_practice",combat_world_id:12}, manifest={};
  world.setState({map});
  game.setState({camera:"DEFAULT"});
  net.setState({connected:true,room_id:12,playerId:"driver"});
  const frame=(speed,time,trip)=>act(async()=>{
    net.setState({snapshot:{tick:time*60,simulation_time_s:time,logan_trolley:trip,
      entities:[{id:"driver",room_id:12,vehicle_id:"brz",speed}]}});
  });
  const main=document.querySelector("main");
  const button=label=>{
    const match=[...main.querySelectorAll("button")].find(b=>b.textContent===label);
    assert.ok(match,label+" missing from "+main.textContent);
    return match;
  };
  const click=label=>act(async()=>button(label).click());
  root=createRoot(main);
  await frame(0,0);
  await act(async()=>root.render(createElement(TrolleyControl)));
  assert.equal(main.textContent,"");
  admittedSurfaces.set(map,manifest);
  palmWestInstallations.add(manifest);
  await frame(-2,1);
  assert.ok(button("Stop to dispatch").disabled);
  assert.ok(button("Ride camera").disabled);
  await click("Stop to dispatch");
  assert.equal(calls.length,0);
  await frame(0,2);
  await click("Send to Harbor North");
  assert.ok(button("Dispatching…").disabled);
  assert.equal(calls[0].action,"regional_trolley_depart");
  assert.deepEqual(calls[0].fields,{world_id:12,previous:null});
  const trip={start:2.125,outbound:true};
  await act(async()=>calls[0].resolve({departure:trip}));
  assert.match(main.textContent,/Logan trolley · Barrio Logan/);
  await frame(0,12,trip);
  assert.match(main.textContent,/To Harbor North/);
  assert.ok(button("In service").disabled);
  await click("Ride camera");
  assert.deepEqual(ride.getState(),{view:"outside",driver:"driver",manifest});
  await click("Cab view");
  assert.equal(ride.getState().view,"cab");
  await click("Outside");
  assert.equal(ride.getState().view,"outside");
  await click("Return to car");
  assert.deepEqual(ride.getState(),{});
  await click("Ride camera");
  await frame(2,38,trip);
  assert.deepEqual(ride.getState(),{});
  await frame(0,53,trip);
  assert.match(main.textContent,/Boarding/);
  assert.ok(button("In service").disabled);
  await frame(0,61,trip);
  await click("Send to Barrio Logan");
  assert.deepEqual(calls[1].fields,{world_id:12,previous:trip.start});
  await act(async()=>calls[1].reject(Error("Already sent")));
  assert.equal(main.querySelector('[role="alert"]').textContent,"Already sent");
  await act(async()=>game.setState({camera:"FIRST_PERSON"}));
  assert.ok(button("Use chase view").disabled);
  await act(async()=>game.setState({camera:"DEFAULT"}));
  await click("Ride camera");
  await click("Cab view");
  await act(async()=>root.unmount());
  root=null;
  assert.deepEqual(ride.getState(),{});
  assert.equal(calls.length,2);
});
