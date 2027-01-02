import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h, StrictMode } from "react";
import { Group, Mesh } from "three";
import { createCrewLoader, useCrewEquipment } from "../src/vehicles/cosmetics/crewEquipmentLoader.ts";
import { crewPatrolId, fullPatrol } from "../src/vehicles/cosmetics/pickupPatrol.ts";

const guard={...fullPatrol,policeGuard:true};
const bar={...fullPatrol,policeLightbar:true};
const both={...guard,...bar};

test("Raptor cards observe a bounded retry and cannot reuse a missing add-on as a successful fit",async t=>{
  const {window}=new JSDOM("<main></main>");
  const old=new Map();
  for(const [name,value] of Object.entries({window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true})){
    old.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
  }
  const {createRoot}=await import("react-dom/client");
  const root=createRoot(window.document.querySelector("main"));
  t.after(async()=>{
    await act(()=>root.unmount());
    window.close();
    for(const [name,descriptor] of old){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);
      else delete globalThis[name];
    }
  });
  t.mock.timers.enable({apis:["setTimeout"]});
  const requests=[], state={};
  const loader=createCrewLoader(signal=>new Promise((resolve,reject)=>requests.push({signal,resolve,reject})));
  function Rig({parts,copy,role,id}){
    state[role]=useCrewEquipment(loader,id,parts,JSON.stringify([copy,parts]),role==="card"?undefined:copy);
    return null;
  }
  const show=(parts,roles=["card","garage","road"],id=crewPatrolId)=>act(async()=>{
    root.render(h(StrictMode,null,roles.map(role=>h(Rig,{key:role,parts,role,copy:"A",id}))));
  });
  await show(guard,["card"]);
  await show(guard,["garage"],"review-cars3-ford-f-150-raptor");
  await show(fullPatrol);
  assert.equal(requests.length,0);
  assert.ok(state.garage.key);
  await show(guard);
  assert.equal(requests.length,1);
  assert.equal(state.garage.key,"");
  const complete=state.card.key;
  await act(async()=>requests[0].reject(Error("offline")));
  await act(async()=>t.mock.timers.tick(750));
  assert.equal(requests.length,2);
  await act(async()=>requests[1].reject(Error("offline")));
  await act(async()=>t.mock.timers.tick(60000));
  assert.equal(requests.length,2);
  assert.ok(state.garage.key);
  assert.equal(state.garage.key,state.card.key);
  assert.notEqual(state.garage.key,complete);
  await show(bar);
  assert.equal(requests.length,3);
  assert.equal(state.road.key,"");
  const source=new Group();
  await act(async()=>requests[2].resolve(source));
  assert.equal(state.garage.scene,source);
  assert.equal(state.road.scene,source);
  assert.equal(state.garage.key,state.card.key);
  for(const parts of [both,fullPatrol,guard]){
    await show(parts);
    assert.equal(state.road.scene,parts===fullPatrol ? undefined : source);
  }
  assert.equal(state.garage.key,complete);
  assert.equal(requests.length,3);
});

test("last Raptor release cancels backoff, aborts abandoned downloads and disposes late decodes",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const requests=[];
  const loader=createCrewLoader(signal=>new Promise((resolve,reject)=>requests.push({signal,resolve,reject})));
  const release=loader.retain();
  requests[0].reject(Error("offline"));
  await Promise.resolve();
  release();
  await Promise.resolve();
  t.mock.timers.tick(5000);
  assert.equal(requests.length,1);

  const first=loader.retain(),second=loader.retain();
  first();
  await Promise.resolve();
  assert.equal(requests[1].signal.aborted,false);
  second();
  await Promise.resolve();
  assert.equal(requests[1].signal.aborted,true);
  const final=loader.retain();
  const obsolete=new Mesh(),source=new Group();
  let disposed=0;
  obsolete.geometry.addEventListener("dispose",()=>disposed++);
  requests[2].resolve(source);
  requests[1].resolve(obsolete);
  await Promise.resolve();
  assert.equal(disposed,1);
  assert.equal(loader.store.getState().scene,source);
  final();
});
