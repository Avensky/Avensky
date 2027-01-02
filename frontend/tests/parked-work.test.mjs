import test from "node:test";
import assert from "node:assert/strict";
import fixture from "./fixtures/compact-snapshot.json" with {type:"json"};
import { decodeCompactSnapshot } from "../src/net/compactSnapshot.ts";
import { SnapshotDecoder } from "../src/net/snapshotDecoder.ts";
import { centennialPatrolId as pickup } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { PlayerFlags, EQUIPMENT_MASK } from "../src/store/input/protocol/inputMasks.ts";
import { encodePackedInput } from "../src/net/packedInput.ts";
import { readWorkPose, validWorkPose } from "../src/net/workSnapshot.ts";
import { workBinding, workControls } from "../src/vehicles/workControls.ts";
import { workTool } from "../src/vehicles/tools/workVehicles.ts";

const id = "stage-medium-truck", parked = (1 << 26) | (1 << 11);
const box = {id:"pilot", vehicle_id:id, room_id:9, rotation:[0,0,0,1], position:[0,0,0], speed:0,
  cockpit_mask:parked, work_pose:0, wheels:Array.from({length:4},()=>({grounded:true}))};

test("only authorized rows carry equipment, including zero and visibility changes",()=>{
  const wire=structuredClone(fixture.compact);
  wire.data[3][0][2]=id;
  wire.data[3][1][2]="stage-garbage-truck";
  const decode=rows=>{wire.data[6].work_poses=rows;return decodeCompactSnapshot(wire)};
  const data=decode([[1,0],[0,158]]).data;
  assert.deepEqual(data.entities.map(e=>e.work_pose),[158,0,undefined]);
  assert.ok(!("work_poses" in data.server_timing));
  assert.deepEqual(decode([]).data.entities.map(e=>e.work_pose),[undefined,undefined,undefined]);
  for (const rows of [null,{},[null],[[0]],[[0,1,2]],[[0,undefined]],[[1,0],[1,0]],[[2,0]],
    [[3,0]],[[-1,1]],[[.5,1]],[[0,-1]],[[0,256]],[[0,null]],[[0,.5]],[[0,"0"]]]) assert.equal(decode(rows),null);
  assert.equal(validWorkPose({...box,vehicle_id:"brz"}),false);
  assert.equal(validWorkPose({...box,work_pose:255}),true);
  assert.equal(validWorkPose({vehicle_id:"brz"}),true);
  const key=structuredClone(fixture.keyframe);
  key.data[3][1][2]=id;
  key.data[6].work_poses=[[1,0]];
  const decoder=new SnapshotDecoder(), pose=msg=>decoder.decode(msg).data.entities[1].work_pose;
  assert.equal(pose(key),0);
  assert.equal(pose({...fixture.delta,patch:[1,64,0,[0,{...key.data[6],work_poses:[[1,255]]}]]}),255);
  assert.equal(pose({...fixture.return_delta,patch:null}),0);
  assert.deepEqual(key.data[6].work_poses,[[1,0]]);
});

test("Centennial beds share parked controls without changing older truck rows or delta bases",()=>{
  const wire=structuredClone(fixture.keyframe);
  wire.data[3][0][2]=id;
  wire.data[3][1][2]=pickup;
  const meta=wire.data[6];
  meta.work_poses=[[0,158]];
  meta.bed_poses=[[1,0]];
  const decoder=new SnapshotDecoder();
  const first=decoder.decode(wire).data;
  assert.deepEqual(first.entities.map(e=>e.work_pose),[158,0,undefined]);
  assert.ok(!("bed_poses" in first.server_timing));
  const next=decoder.decode({...fixture.delta,patch:[1,64,0,[0,{...meta,bed_poses:[[1,255]]}]]});
  assert.equal(next.data.entities[1].work_pose,255);
  assert.equal(decoder.decode({...fixture.return_delta,patch:null}).data.entities[1].work_pose,0);
  assert.deepEqual(meta.bed_poses,[[1,0]]);
  for (const rows of [null,{},[[0,0]],[[1,1],[1,2]],[[1,-1]],[[1,256]],[[1,null]],[[1,1.5]],[[1,"0"]],[[2,1]]]) {
    meta.bed_poses=rows;
    assert.equal(decodeCompactSnapshot(wire),null);
  }
  delete meta.bed_poses;
  meta.work_poses=[[1,1]];
  assert.equal(decodeCompactSnapshot(wire),null);
  delete meta.work_poses;
  assert.equal(decodeCompactSnapshot(wire).data.entities[1].work_pose,undefined);
  meta.bed_poses=[[1,42]];
  assert.equal(decodeCompactSnapshot(wire).data.entities[1].work_pose,42);
  const legacy={vehicle_id:pickup,bed_pose:0};
  assert.equal(readWorkPose(legacy),true);
  assert.deepEqual(legacy,{vehicle_id:pickup,work_pose:0});
  for (const patch of [{vehicle_id:id},{vehicle_id:"brz"},{work_pose:0},{bed_pose:null},{bed_pose:256}]) {
    assert.equal(readWorkPose({vehicle_id:pickup,bed_pose:23,...patch}),false);
  }
});

test("only a pickup with advertised bed hardware can carry a pallet, including delta restores",()=>{
  const wire=structuredClone(fixture.keyframe);
  wire.data[3][0][2]=id;
  wire.data[3][1][2]=pickup;
  const meta=wire.data[6];
  meta.work_poses=[[0,255]];
  meta.bed_poses=[[1,0]];
  assert.equal(decodeCompactSnapshot(wire).data.entities[1].bed_load,undefined);
  meta.bed_loads=[[1,255]];
  const decoder=new SnapshotDecoder();
  const first=decoder.decode(wire).data;
  assert.deepEqual(first.entities.map(e=>e.bed_load),[undefined,255,undefined]);
  assert.ok(!("bed_loads" in first.server_timing));
  const sample={...meta,bed_poses:[[1,255]],bed_loads:[[1,127]]};
  const delta=decoder.decode({...fixture.delta,patch:[1,64,0,[0,sample]]});
  assert.equal(delta.data.entities[1].bed_load,127);
  assert.equal(decoder.decode({...fixture.return_delta,patch:null}).data.entities[1].bed_load,255);
  assert.deepEqual(meta.bed_loads,[[1,255]]);
  for (const rows of [null,{},[[0,0]],[[1,0],[1,255]],[[1,-1]],[[1,256]],[[1,null]],[[1,1.5]],[[1,"0"]],[[1,127]],[[2,0]]]) {
    meta.bed_loads=rows;
    assert.equal(decodeCompactSnapshot(wire),null);
  }
  meta.bed_loads=[[1,0]];
  assert.equal(decodeCompactSnapshot(wire).data.entities[1].bed_load,0);
  delete meta.bed_poses;
  assert.equal(decodeCompactSnapshot(wire),null);
  assert.equal(readWorkPose({vehicle_id:pickup,bed_pose:255,bed_load:1}),true);
  assert.equal(readWorkPose({vehicle_id:pickup,bed_pose:254,bed_load:1}),false);
  assert.equal(validWorkPose({vehicle_id:id,work_pose:255,bed_load:0}),false);
});

test("fork signals bind only to the two participating rows and never persist across deltas",()=>{
  const wire=structuredClone(fixture.keyframe);
  wire.data[3][0][2]="stage-forklift";
  wire.data[3][1][2]=pickup;
  const meta=wire.data[6], ready=[255,false,"to_forks"];
  meta.bed_poses=[[1,255]];
  meta.bed_loads=[[1,255]];
  meta.fork_transfers=[[0,ready],[1,ready]];
  const decoder=new SnapshotDecoder(), first=decoder.decode(wire).data;
  assert.deepEqual(first.entities.map(e=>e.fork_transfer),[ready,ready,undefined]);
  assert.ok(!("fork_transfers" in first.server_timing));
  const sample={...meta,fork_transfers:[[0,[23,true,"idle"]]],bed_loads:[[1,0]]};
  const delta=decoder.decode({...fixture.delta,patch:[1,64,0,[0,sample]]});
  assert.equal(delta.data.entities[1].fork_transfer,undefined);
  assert.deepEqual(decoder.decode({...fixture.return_delta,patch:null}).data.entities[1].fork_transfer,ready);
  for(const rows of [null,{},[[0,ready],[0,ready]],[[1,[255,true,"to_bed"]]],[[2,ready]],[[0,[0,false]]],
      [[0,[256,false,"idle"]]],[[0,[0,1,"idle"]]],[[0,[0,false,"fake"]]],[[1,[0,true,"moving"]]]]) {
    meta.fork_transfers=rows;
    assert.equal(decodeCompactSnapshot(wire),null);
  }
  assert.ok(readWorkPose({vehicle_id:pickup,bed_pose:255,bed_load:255,fork_transfer:ready}));
  assert.equal(readWorkPose({vehicle_id:pickup,bed_pose:255,fork_transfer:ready}),false);
  assert.equal(readWorkPose({vehicle_id:"stage-forklift",work_pose:0,fork_transfer:ready}),false);
});

test("the two operators must use separate holds with no fallback to solo grip",()=>{
  const fork_transfer=[255,false,"to_forks"];
  const truck={...box,vehicle_id:pickup,work_pose:255,bed_load:255,fork_transfer};
  const lift={...box,vehicle_id:"stage-forklift",work_pose:undefined,fork_transfer};
  assert.equal(workBinding(truck,"KeyJ").flag,1<<9);
  assert.equal(workBinding(truck,"KeyO"),undefined);
  assert.equal(workBinding(lift,"KeyJ"),undefined);
  assert.equal(workBinding(lift,"KeyO").flag,1<<12);
  assert.equal(workBinding({...lift,fork_transfer:undefined},"KeyI"),undefined);
  assert.equal(workBinding({...lift,fork_transfer:[23,true,"idle"]},"KeyI").flag,64);
  for(const patch of [{wheels:[]},{speed:1},{cockpit_mask:0},{fork_transfer:[255,true,"release"]}]) {
    assert.equal(workBinding({...lift,...patch},"KeyO"),undefined);
    assert.equal(workBinding({...truck,...patch},"KeyJ"),undefined);
  }
  for(const me of [truck,lift]) for(const code of ["KeyK","KeyI"])
    assert.equal(workBinding({...me,fork_transfer:[255,false,"moving"]},code),undefined);
});

test("O uses cargo grip only on an open supported pickup and interlocks the gate",()=>{
  const me={...box,vehicle_id:pickup,work_pose:255,bed_load:0};
  for(const patch of [{bed_load:undefined},{work_pose:254},{cockpit_mask:0},{wheels:[]},{speed:1},{vehicle_id:id}])
    assert.equal(workBinding({...me,...patch},"KeyO"),undefined);
  for(const bed_load of [0,127,255]) {
    const snapshot={...me,bed_load};
    assert.equal(workBinding(snapshot,"KeyO").flag,PlayerFlags.CARGO_GRIP);
    assert.equal(workBinding(snapshot,"KeyK")?.flag,bed_load===127 ? undefined : 128);
  }
});

test("Centennial driver needs an advertised bed, park and support, with the shell independent of I/K",()=>{
  const me={...box,vehicle_id:pickup};
  assert.equal(workControls({...me,work_pose:undefined}),undefined);
  assert.equal(workBinding({...me,cockpit_mask:0},"KeyI"),undefined);
  assert.equal(workBinding({...me,wheels:me.wheels.slice(1)},"KeyI"),undefined);
  assert.equal(workBinding(me,"KeyK"),undefined);
  assert.equal(workBinding(me,"KeyI").flag,64);
  assert.equal(workBinding({...me,work_pose:1},"KeyK").flag,128);
  assert.equal(workTool(pickup,0).position,"Closed");
  assert.equal(workTool(pickup,255).position,"Open");
  assert.equal(EQUIPMENT_MASK & PlayerFlags.OPEN_BED,0);
  for(const flag of [0,64,128]) {
    const playerMask=flag|PlayerFlags.OPEN_BED;
    assert.equal(new DataView(encodePackedInput({playerMask})).getUint16(30,true),playerMask);
  }
});

test("normal driving keeps headlights and clients wait for parking confirmation",()=>{
  for (const patch of [{work_pose:undefined},{cockpit_mask:0},{speed:1},{health:{defeated:true}},{vehicle_id:"sierra"}]) {
    for(const code of ["KeyI","KeyK"])assert.equal(workBinding({...box,...patch},code),undefined);
  }
  const unsafe={...box,work_pose:158,wheels:box.wheels.slice(1)};
  assert.equal(workBinding(unsafe,"KeyI"),undefined);
  assert.equal(workBinding(unsafe,"KeyK").flag,128);
  assert.equal(workControls({...box,rotation:[1,0,0,0]}).stable,false);
  assert.equal(workBinding(box,"KeyI").flag,64);
  assert.equal(workBinding(box,"KeyK"),undefined,"stowed equipment leaves the headlight key free");
  assert.equal(workBinding({...box,work_pose:1},"KeyK").flag,128);
  assert.equal(workBinding(box,"KeyJ"),undefined);
  assert.equal(workTool(id,158).position,"Cargo floor");
  assert.equal(workTool(id,255).position,"Ground");
});

test("work panel waits for confirmation, releases input on exit and blends replicated poses",async t=>{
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
  vite=await createServer({configFile:false,define:{__STAGING_ASSET_RELEASE__:"null"},server:{middlewareMode:true,hmr:false,ws:false},appType:"custom",
    logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]}});
  const load=path=>vite.ssrLoadModule("/src/"+path);
  const {ConstructionControls}=await load("vehicles/ConstructionControls.tsx");
  const {useNetworkStore:net}=await load("store/session/networkStore.ts");
  const {useInputStore:input}=await load("store/input/inputStore.ts");
  const {PhysicsInterpolationBuffer}=await load("hooks/usePhysicsInterpolator.ts");
  const buffer=new PhysicsInterpolationBuffer();
  for(const [i,value] of [0,158].entries())buffer.setSnapshot(box.id,{...box,work_pose:value},
    {tick:i+1,simulation_time_s:1+i*.1,received_at_ms:1000+i*100});
  assert.equal(buffer.getInterpolated(box.id,50,1100).work_pose,79);
  for(const [i,bed_load] of [0,150].entries()) buffer.setSnapshot("truck",
    {...box,id:"truck",vehicle_id:pickup,work_pose:255,bed_load},
    {tick:i+1,simulation_time_s:1+i*.1,received_at_ms:1000+i*100});
  assert.equal(buffer.getInterpolated("truck",50,1100).bed_load,75);
  const main=document.querySelector("main");
  const update=(patch,other=[])=>act(async()=>net.setState({playerId:box.id,room_id:9,connected:true,
    snapshot:{entities:[{...box,...patch},...other]}}));
  await update({work_pose:undefined});
  root=createRoot(main);
  await act(async()=>root.render(h(ConstructionControls)));
  assert.equal(main.textContent,"");
  await update({cockpit_mask:0});
  assert.match(main.textContent,/Set parking brake/);
  await act(async()=>main.querySelector("button").click());
  assert.equal(input.getState().input.parking_brake,1);
  assert.doesNotMatch(main.textContent,/Deploy/);
  await update({});
  assert.match(main.textContent,/Deploy to floor/);
  const fire=type=>act(async()=>main.querySelector('button').dispatchEvent(new dom.window.KeyboardEvent(type,{bubbles:true,code:"Space"})));
  await fire("keydown");
  assert.equal(input.getState().input.playerMask & 64,64);
  await update({work_pose:158});
  assert.match(main.textContent,/Cargo floor/);
  await fire("keyup");
  assert.equal(input.getState().input.playerMask & 64,0);
  await fire("keydown");
  await update({work_pose:255});
  assert.equal(input.getState().input.playerMask & 64,0,"release even when the last button becomes disabled");
  await update({work_pose:158});
  const button=main.querySelector("button");
  button.setPointerCapture=()=>{};
  const touch=type=>act(async()=>button.dispatchEvent(Object.assign(new dom.window.Event(type,{bubbles:true}),{pointerId:7,button:0})));
  await touch("pointerdown");
  assert.equal(input.getState().input.playerMask & 64,64);
  await touch("pointercancel");
  assert.equal(input.getState().input.playerMask & 64,0);
  await touch("pointerdown");
  await update({work_pose:158,cockpit_mask:0});
  assert.match(main.textContent,/Stowing.*Release the accelerator/);
  assert.equal(input.getState().input.playerMask & 64,0);
  await update({},[{id:"bus",vehicle_id:"stage-city-bus",bus_riders:[[box.id,0,false]]}]);
  assert.equal(main.textContent,"");
  await update({vehicle_id:pickup,work_pose:undefined});
  assert.equal(main.textContent,"");
  await update({vehicle_id:pickup});
  assert.match(main.textContent,/Pickup bed.*Open bed.*Close bed/);
  await fire("keydown");
  assert.equal(input.getState().input.playerMask & 64,64);
  await update({vehicle_id:pickup,work_pose:255});
  assert.equal(input.getState().input.playerMask & 64,0);
  assert.doesNotMatch(main.textContent,/Load & secure/);
  const open={vehicle_id:pickup,work_pose:255,bed_load:0};
  await update(open);
  assert.match(main.textContent,/Load & secure.*320 kg/);
  const grip=main.querySelectorAll("button")[2];
  await act(async()=>grip.dispatchEvent(new dom.window.KeyboardEvent("keydown",{bubbles:true,code:"Space"})));
  assert.equal(input.getState().input.playerMask & 4096,4096);
  await update({...open,bed_load:127});
  assert.ok(main.querySelectorAll("button")[1].disabled);
  assert.equal(input.getState().input.playerMask & 4096,4096);
  await update({...open,bed_load:255});
  assert.match(main.textContent,/Unload pumps.*320 kg secured/);
  await update({...open,work_pose:251,bed_load:255});
  assert.equal(input.getState().input.playerMask & 4096,0);
  const pair={...open,bed_load:255,fork_transfer:[255,false,"to_forks"]};
  await update(pair);
  assert.match(main.textContent,/Take pallet.*To forks/);
  await act(async()=>main.querySelectorAll("button")[2].dispatchEvent(new dom.window.KeyboardEvent("keydown",{bubbles:true,code:"Space"})));
  await update({...pair,bed_load:150,fork_transfer:[255,false,"moving"]});
  assert.equal(input.getState().input.playerMask & 512,512);
  await update({...pair,bed_load:0,fork_transfer:[255,true,"release"]});
  assert.equal(input.getState().input.playerMask & 512,0);
  await update({vehicle_id:"stage-forklift",work_pose:undefined,fork_transfer:[255,true,"to_bed"]});
  assert.match(main.textContent,/Forklift.*320 kg.*Load bed/);
  await update({vehicle_id:"review-sprinter-2006"});
  assert.match(main.textContent,/Cargo doors/);
  await fire("keydown");
  await update({vehicle_id:"brz",work_pose:undefined});
  assert.equal(input.getState().input.playerMask & 64,0);
  assert.equal(main.textContent,"");
});
