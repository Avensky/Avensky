import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";
import { decodeDispatch, dispatchGuide, dispatchTarget, reverseGuide } from "../src/store/missions/dispatchModel.ts";
import { dispatchDestination, yardBearing } from "../src/navigation/dispatchDestination.ts";

const offer = { id:"pumps", title:"Drainage pumps", destination:"High Bridge approach", kg:320, avb:65,
  drop:[108,0,-289], dock:{width:5.4,length:10,reverse_m:3,angle_deg:18} };
const base = { calls:[], loads:[], calling:false, attaching:false, pulling:false, can_call:false, can_rescue:true, dispatch:null, helper:null,
  yard:{held:false,bay:null,x:-292,z:-293,can_reclaim:false,can_tow:false,abandon_in:null},
  freight:{eligible:true,active:null,offers:[offer],receipt:null,pickup:[-292,0,-316]} };
const active = { id:"job-1", offer:offer.id, loaded:false, can_load:false, can_deliver:false, remaining_m:0, dock:null };
const dock = { lateral_m:0,longitudinal_m:1,angle_deg:0,reverse_m:3,inside:true,aligned:true };
const mission = job => ({ ...base, freight:{...base.freight,active:job} });
const mine = { id:"call-1", friend:true, mine:true, name:"Riley", vehicle:"brz", x:71,z:-50,meters:18,seconds:105,attached:false };
const held = { ...base.yard,held:true,bay:2,x:-320,z:-316 };

test("the board rejects invalid dock, call and shared load state", () => {
  const valid = { ...mission({...active,loaded:true,dock}), loads:[{player:"me",offer:"pumps"}],calls:[mine] };
  assert.deepEqual(decodeDispatch(valid),valid);
  assert.equal(decodeDispatch(mission({...active,loaded:true})),null);
  assert.equal(decodeDispatch(mission({...active,loaded:true,dock:{...dock,angle_deg:NaN}})),null);
  assert.equal(decodeDispatch({...base,calls:[{...mine,meters:-1}]}),null);
  assert.equal(decodeDispatch({...base,loads:[{player:"other",offer:"unknown"}]}),null);
  assert.equal(decodeDispatch({...base,yard:{...held,bay:null}}),null);
});

test("tow, rescue and freight share one pin, route to the gate and preserve direct on-foot bearings", () => {
  const job=mission(active), rescue={...job,calls:[mine]};
  assert.equal(dispatchTarget(job).kind,"freight");
  assert.equal(dispatchGuide({...base,calling:true,attaching:true}).instruction,"Stay stopped");
  assert.equal(dispatchGuide({...base,calling:true,pulling:true,helper:"Riley"}).instruction,"Release your brakes");
  assert.deepEqual(dispatchDestination(dispatchTarget(job).position),{x:-308,y:0,z:-282});
  assert.equal(dispatchTarget(rescue).kind,"rescue");
  assert.equal(dispatchTarget({...rescue,yard:held}).kind,"yard");
  assert.equal(dispatchGuide({...job,yard:{...base.yard,abandon_in:0}}).title,"Waiting for an open bay");
  assert.equal(yardBearing([-308,0,-250],Math.PI,[-320,0,-316]),"Gate · 32 m ahead");
  assert.equal(yardBearing([-308,0,-316],0,[-320,0,-316]),"Car · 12 m right");
});

test("reverse guidance follows vehicle coordinates and cannot grant a handoff", () => {
  const job=mission({...active,loaded:true,dock});
  assert.equal(reverseGuide(job,{x:0,z:0,yaw:0}),null);
  assert.match(reverseGuide(job,{x:109,z:-286,yaw:0}).instruction,/too far left/);
  assert.match(reverseGuide(job,{x:107,z:-286,yaw:0}).instruction,/too far right/);
  assert.match(reverseGuide(job,{x:108,z:-286,yaw:24}).title,/Straighten/);
  assert.match(reverseGuide(job,{x:108,z:-286,yaw:175}).title,/Face out/);
  assert.match(reverseGuide(mission({...active,loaded:true,dock:{...dock,longitudinal_m:0,reverse_m:0}})).title,/retry/);
  assert.match(reverseGuide(job).title,/Stop/);
  assert.match(reverseGuide(mission({...active,loaded:true,dock,can_deliver:true})).title,/Unload/);
});

test("Mission Log routes controller, walking and freight actions through the current server ticket", async t => {
  const dom=new JSDOM('<main id="root"></main>',{url:"http://localhost/",pretendToBeVisual:true});
  const old=new Map(),sent=[];
  class Socket { static OPEN=1; readyState=1; send(data) { sent.push(JSON.parse(data)); } }
  for (const [key,value] of Object.entries({window:dom.window, document:dom.window.document,navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,
    WebSocket:Socket,IS_REACT_ACT_ENVIRONMENT:true})) {
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  HTMLElement.prototype.scrollIntoView=()=>{};
  let vite,root;
  try {
    vite=await createServer({mode:"staging",publicDir:new URL("../public",import.meta.url).pathname,server:{middlewareMode:true,hmr:false,ws:false},appType:"custom",
      logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]}});
    const load=p=>vite.ssrLoadModule("/src/"+p);
    const { MissionsMenu }=await load("game/menus/MissionsMenu.tsx");
    const { DispatchLifecycle }=await load("game/hub/DispatchLifecycle.tsx");
    const { MissionApps }=await load("ui/Cockpit/MissionApps.tsx");
    const { useUIStore:ui }=await load("store/menus/uiStore.ts");
    const { useWorldStore:world }=await load("store/world/worldStore.ts");
    const { useNetworkStore:net }=await load("store/session/networkStore.ts");
    const { useNavigationStore:nav }=await load("store/world/navigationStore.ts");
    const { useMissionRadioStore:radio }=await load("store/missions/missionRadioStore.ts");
    const { useHubStore:hub }=await load("game/hub/hubStore.ts");
    const { useDispatchStore:store,requestDispatch }=await load("store/missions/dispatchStore.ts");
    const client=await load("net/socialClient.ts");
    client.setSocialConnection(new Socket());
    net.setState({connected:true,playerId:"me",room_id:7,snapshot:{tick:1,entities:[{id:"me",vehicle_id:"sierra",position:[0,0,0],rotation:[0,0,0,1]}]}});
    world.setState({map:{map_id:"harbor_loop",land_tornado:true,map_revision:"r1"}});
    ui.setState({screen:"sandbox",overlay:"missions",isModeLoading:false});
    const panel=detail=>act(async()=>window.dispatchEvent(new CustomEvent("avenlab:panel-action",{detail})));
    const row=id=>document.querySelector(`[data-menu-row="${id}"]`);
    const click=id=>act(async()=>{ assert(row(id),id); row(id).click(); });
    const reply=(data,request=sent.at(-1))=>act(async()=>client.receiveSocialResult({request_id:request.request_id,ok:true,data}));
    const refresh=async data=>{
      await act(async()=>{void requestDispatch("status");});
      await reply(data);
    };
    function Fixture() {
      const open=ui(s=>s.overlay==="missions");
      return h(Fragment,null,h(DispatchLifecycle),open?h(MissionsMenu):h(MissionApps));
    }
    root=createRoot(document.querySelector("main"));
    await act(async()=>root.render(h(Fixture)));
    await t.test("controller acceptance supersedes a stale read and does not overwrite GPS", async()=>{
      assert.equal(sent.at(-1).command,"status");
      await reply(base);
      await panel("next_tab");
      assert.match(row("freight_accept:pumps").textContent,/320 kg.*65 AVB/);
      await act(async()=>{nav.getState().setDestination({x:1,z:2});void requestDispatch("status");});
      const stale=sent.at(-1);
      await panel("activate");
      assert.equal(sent.at(-1).command,"freight_accept");
      assert.equal(sent.at(-1).id,"pumps");
      assert.equal(sent.at(-1).world,7);
      assert(row("freight_accept:pumps").disabled);
      await reply(mission(active));
      await reply(base,stale);
      assert.equal(store.getState().board.freight.active.id,active.id);
      assert.deepEqual(nav.getState().destination,{x:1,z:2});
      assert(row("freight_load:job-1").disabled);
      await click("dispatch-gps");
      assert.deepEqual(nav.getState().destination,{x:-308,y:0,z:-282});
    });
    await t.test("load, back in and collect only the confirmed receipt",async()=>{
      await refresh(mission({...active,can_load:true}));
      await click("freight_load:job-1");
      assert.equal(sent.at(-1).id,active.id);
      await reply(mission({...active,loaded:true,dock}));
      assert(row("freight_deliver:job-1").disabled);
      assert.deepEqual(store.getState().target.position,offer.drop);
      await refresh(mission({...active,loaded:true,dock,can_deliver:true}));
      await click("freight_deliver:job-1");
      assert.equal(sent.at(-1).command,"freight_deliver");
      assert.equal(radio.getState().current,null);
      const paid={...base,freight:{...base.freight,receipt:{id:active.id,offer:offer.id,avb:65}}};
      await reply(paid);
      assert.match(radio.getState().current.message,/65 AVB/);
      await refresh(paid);
      assert.equal(radio.getState().history.length,1);
    });
    await t.test("answer a friend, assist and release by the original call ID",async()=>{
      await refresh({...base,calls:[{...mine,mine:false}]});
      assert.match(row("rescue_accept:call-1").textContent,/Friend.*Riley/);
      await click("rescue_accept:call-1");
      await reply({...base,can_rescue:false,calls:[mine]});
      await click("rescue_assist:call-1");
      assert.equal(sent.at(-1).id,mine.id);
      await reply({...base,can_rescue:false,calls:[{...mine,attached:true}]});
      assert.match(row("rescue_assist:call-1").textContent,/Hold the brake/);
      await click("rescue_release:call-1");
      await reply(base);
    });
    await t.test("on foot the gate bearing leads to a free owner reclaim", async()=>{
      await act(async()=>hub.setState({world:7,actors:{me:{feet:[-308,0,-250],yaw:Math.PI}}}));
      await refresh({...base,yard:{...base.yard,can_tow:true}});
      await click("yard_tow");
      await reply({...base,yard:held});
      assert(row("yard_reclaim").disabled);
      await panel("back");
      assert.match(document.querySelector(".mission-open").textContent,/Gate · 32 m ahead/);
      await act(async()=>document.querySelector(".mission-open").click());
      await reply({...base,yard:{...held,can_reclaim:true}});
      await panel("next_tab");
      await click("yard_reclaim");
      assert.equal(sent.at(-1).command,"yard_reclaim");
      await reply(base);
      assert.equal(radio.getState().current,null);
      assert(radio.getState().history.some(event=>event.id.startsWith("yard:")));
    });
    await t.test("a room change retires pending commands, markers and alerts",async()=>{
      await refresh({...base,can_call:true});
      await click("rescue_call");
      const request=sent.at(-1);
      await act(async()=>world.setState({map:{map_id:"harbor_gate",map_revision:"r2"}}));
      await reply({...base,calling:true,dispatch:{id:1,x:100,z:200,eta:14}},request);
      assert.equal(store.getState().board,null);
      assert.equal(store.getState().patrol,null);
      assert.equal(radio.getState().current,null);
      assert.equal(row("rescue_call"),null);
    });
  } finally {
    if(root)await act(async()=>root.unmount());
    await vite?.close();
    dom.window.close();
    for(const [key,value] of old)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];
  }
});
