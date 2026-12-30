import assert from "node:assert/strict";
import test from "node:test";
import { createRoot, extend } from "@react-three/fiber";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import * as THREE from "three";
import { createServer } from "vite";

// Record the requests at the hero renderer's boundary. Simulate an unavailable
// rig by returning nothing. A second figure would still show up in the scene.
test("all yacht and curb guests request only their slot's hero and keep their walking actors", async t => {
  const dom = new JSDOM("<canvas/>", { pretendToBeVisual:true });
  const { window } = dom;
  const globals = { window, document:window.document, IS_REACT_ACT_ENVIRONMENT:true,
    requestAnimationFrame:window.requestAnimationFrame.bind(window),
    cancelAnimationFrame:window.cancelAnimationFrame.bind(window) };
  const originals = new Map();
  let vite, renderer;
  t.after(async()=>{
    if (renderer) await act(async()=>renderer.unmount());
    await vite?.close();
    window.close();
    for (const [k,v] of originals) {
      if (v) Object.defineProperty(globalThis,k,v);
      else delete globalThis[k];
    }
  });
  for (const [k,v] of Object.entries(globals)) {
    originals.set(k,Object.getOwnPropertyDescriptor(globalThis,k));
    Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
  }
  const dependencies = new Set(["../../game/characters/heroVariants", "../../game/hub/HubCharacter",
    "../../store/missions/dispatchStore", "../../store/presentation/renderSettingsStore",
    "../../hooks/usePhysicsInterpolator", "./LayoutMeshes", "../generation/yachtArrivalRehearsal", "../state/yachtArrivalPreview"]);
  vite = await createServer({configFile:false, esbuild:{jsx:"automatic"}, logLevel:"error",
    server:{middlewareMode:true,hmr:false,ws:false}, appType:"custom", optimizeDeps:{noDiscovery:true},
    plugins:[{name:"guest-test",enforce:"pre",resolveId(id,from){
      if (id==="guest-test" || (dependencies.has(id) && /\/(YachtArrivalGuests|YachtArrivalPlayback|NpcRideShareWorld)\.tsx$/.test(from)))
        return "\0guest-test";
    }, load(id){
      if (id==="\0guest-test") return `
        export const guests=new Map(), heroVariant=slot=>({slot});
        export function HubCharacter(props){ guests.set(props.actorId,props); return null; }
        export const PieceModel=()=>null;
        export const site={id:"scaled",scale:.25,boats:[],duration:20};
        const preview={session:{site,clock:{seconds:0}},seekRevision:1,status:"walking"};
        export const useYachtArrivalPreview=select=>select(preview);
        useYachtArrivalPreview.getState=()=>preview;
        export const arrivalSampleAt=(_,time)=>({boats:[],status:"walking",
          guests:[0,1,2,3].map(slot=>({slot,position:[30+slot,1,time*.5],speed:.5,yaw:.8}))});
        export const board={npc_parties:[]}, useDispatchStore=select=>select({board});
        export const useRenderSettingsStore=select=>select({lowDetail:true});
        export const useFleetPoseReader=()=>()=>({position:[3,1,3],rotation:[0,0,0,1]});
      `;
    }}]});
  const load = name=>vite.ssrLoadModule(name);
  const {guests,board,site} = await load("guest-test");
  const {YachtArrivalPlayback} = await load("/src/worldBuilder/scene/YachtArrivalPlayback.tsx");
  const {NpcRideShareWorld} = await load("/src/vehicles/drivers/NpcRideShareWorld.tsx");
  const canvas=document.querySelector("canvas");
  extend(THREE);
  renderer=createRoot(canvas);
  await renderer.configure({frameloop:"never",size:{width:800,height:450,top:0,left:0},
    gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){},getPixelRatio:()=>1}});
  let store,now=0;
  const render=component=>act(async()=>{store=renderer.render(component);});
  const tick=()=>act(async()=>{
    store.getState().advance(now+=1/60,false);
    store.getState().scene.updateMatrixWorld(true);
  });
  function check(id,slot) {
    const guest=guests.get(id);
    assert.ok(guest,id);
    assert.equal(guest.heroOnly,true);
    assert.equal(guest.look.slot,slot);
    const actor=guest.readActor(), group=store.getState().scene.getObjectByName(id);
    assert.equal(actor?.id,id);
    assert.deepEqual(actor.feet,group.position.toArray());
    assert.equal(actor.yaw,group.rotation.y);
    assert.equal(actor.grounded,true);
    assert.ok(actor.speed>0);
    if(id.startsWith("restaurant-guest-")) {
      assert.equal(actor.speed,2);
      assert.equal(group.getWorldPosition(new THREE.Vector3()).x,30+slot);
    }
    assert.equal(group.children.length,0,"no geometry while the hero is unavailable");
  }
  await render(h(YachtArrivalPlayback,{site}));
  await tick(); await tick();
  for(let i=0;i<4;i++) check("restaurant-guest-"+site.id+"-"+i,i);
  const party={trip:"trip",driver:"cab",phase:"approaching",party_size:6,boarded:0,pickup:[0,0,0],elapsed:0};
  board.npc_parties=[party];
  await render(h(NpcRideShareWorld));
  await tick(); await tick(); await tick();
  for(let i=0;i<6;i++) check("trip-npc-"+i,i);
  board.npc_parties=[{...party,phase:"boarding",boarded:1,elapsed:1.1}];
  await render(h(NpcRideShareWorld));
  await tick();
  assert.equal(store.getState().scene.getObjectByName("trip-npc-0"),undefined);
  assert.ok(store.getState().scene.getObjectByName("trip-npc-1")?.visible);
});
