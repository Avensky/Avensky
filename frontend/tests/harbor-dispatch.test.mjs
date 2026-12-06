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
const flatbed = { ...offer, id:"flatbed", title:"Flatbed recovery", kg:1770, avb:215,
  dock:{width:3.8,length:8,reverse_m:6,angle_deg:8} };
const rig = { ...active, id:"rig-1", offer:flatbed.id, can_cancel:true };
const deck = { ...dock, hitch_deg:0, trailer_x:108, trailer_z:-288, reverse_m:6 };
const recovery = job => ({ ...base, freight:{...base.freight,offers:[offer,flatbed],active:job} });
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

const peer = { id:"peer-car", name:"Riley", vehicle:"brz" };
const offered = { id:"offer-token", other_name:"Riley", vehicle:"brz", role:"owner", stage:"offered" };
const playerTow = (active, candidates = []) => ({ ...base, transport: {active, candidates, eligible:!active} });
const cityCall = { id:"city-call", name:"Riley", vehicle:"brz", reason:"hydrant", x:72, y:12, z:-208, distance_m:42 };
const cityPickup = { ...cityCall, id:"city-ticket", x:-308, z:-306, role:"driver", can_deliver:false };
const waitingBay = {...cityPickup,stage:"awaiting_bay",role:"owner",can_deliver:false,can_reclaim:false,overflow:false,x:38,y:12,z:-28};
const cityTow = (calls, active = null, warning = null) => ({ ...base, parking_tow: {calls, active, warning} });

test("owned-car tow offers and city parking tickets validate independently of legacy freight boards", () => {
  for (const board of [base, playerTow(null,[peer]), playerTow(offered), cityTow([cityCall]), cityTow([],cityPickup),cityTow([],waitingBay)]) {
    assert.equal(decodeDispatch(board),board);
  }
  for (const reason of ["hydrant","red_curb","traffic","breakdown","unattended"]) {
    const warned=cityTow([],null,{reason,remaining_s:12});
    assert.match(dispatchGuide(warned).instruction, reason === "unattended" ? /within 60 m/ : /within 8 m/);
  }
  for (const board of [playerTow({...offered,role:"spectator"}),playerTow({...offered,stage:"accepted"}),
    playerTow(null,[{...peer,id:""}]), cityTow([{...cityCall,reason:"unknown"}]),
    cityTow([{...cityCall,distance_m:-5}]),cityTow([],{...waitingBay,y:NaN}),cityTow([],{...waitingBay,can_reclaim:true}), cityTow([],null,{reason:"hydrant",remaining_s:-1})]) {
    assert.equal(decodeDispatch(board),null);
  }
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

test("flatbed pickup faces the office and waits for server clearance", () => {
  const pickup = recovery(rig);
  assert.match(dispatchGuide(pickup).instruction,/facing the office/);
  assert.equal(reverseGuide(pickup,{x:0,z:0,yaw:0}),null);
  assert.match(reverseGuide(pickup,{x:-292,z:-316,yaw:-13}).title,/Face the office/);
  assert.match(reverseGuide(pickup,{x:-292,z:-313,yaw:0}).title,/Center/);
  const centered = {x:-292,z:-316,yaw:0};
  assert.match(reverseGuide(pickup,centered).instruction,/Keep rear clear/);
  assert.match(reverseGuide(recovery({...rig,can_load:true}),centered).title,/Hitch/);
});

test("the deck guides parking even when the truck is clear of the bay", () => {
  const job = {...rig,loaded:true,dock:deck};
  const board = recovery(job);
  assert.equal(decodeDispatch(board),board);
  for (const invalid of [{hitch_deg:NaN},{hitch_deg:-185},{trailer_x:Infinity},{trailer_z:null}]) {
    assert.equal(decodeDispatch(recovery({...job,dock:{...deck,...invalid}})),null);
  }
  assert.equal(decodeDispatch(recovery({...job,can_cancel:"yes"})),null);
  const truck = {x:107,z:-281,yaw:0};
  assert.match(reverseGuide(board,truck).title,/Stop/);
  const live = {x:108.5,z:-286,yaw:0,hitch_deg:-5};
  const guide = reverseGuide(board,truck,live);
  assert.match(guide.instruction,/0.5 m too far left · Hitch 5°/);
  assert.match(reverseGuide(board,truck,{...live,hitch_deg:13}).title,/Straighten hitch/);
  assert.match(reverseGuide(board,truck,{...live,yaw:-9}).title,/Align deck/);
  const warning = reverseGuide(board,truck,{...live,x:0,z:0,hitch_deg:-49});
  assert.match(warning.title,/Jackknife/);
  assert.match(warning.instruction,/Pull forward/);
  assert.match(reverseGuide(recovery({...job,dock:{...deck,reverse_m:4,longitudinal_m:0,trailer_z:-289}}),truck).title,/retry/);
  assert.match(reverseGuide(recovery({...job,can_deliver:true}),truck).title,/Deliver/);
});

const taxiRide = {
  id: "ride-1", destination: "yard", stop: "yard", stage: "waiting", can_board: false, remaining_s: 5,
  pickup: [-90, 0, -64], dropoff: [-284, 0, -304],
};
const taxiBoard = (active, extra = {}) => ({ ...base, taxi: { available: true, can_enter_home: false, active }, ...extra });

test("taxi updates preserve older boards and require valid rider stops and positions", () => {
  assert.equal(decodeDispatch(base), base);
  for (const change of [{ stop: "home" }, { pickup: [0, 0] }, { remaining_s: -1 }, { stage: "booked" }, { can_board: 1 }]) {
    assert.equal(decodeDispatch(taxiBoard({ ...taxiRide, ...change })), null);
  }
  for (const ride of [null, taxiRide, { ...taxiRide, stop: "overflow" }, { ...taxiRide, destination: "home", stop: "home" }]) {
    const board = taxiBoard(ride);
    assert.equal(decodeDispatch(board), board);
  }
});

const rideOffer = {
  id: "shift-1/offer-1", live: false, party_size: 2, fare: 42,
  pickup: { label: "Workshop", position: [-90, 0, -64] },
  dropoff: { label: "South Gate", position: [128, 3, -100] },
};
const driverBoard = (shift = {}) => ({ ...base, rideshare: {
  eligible: true, capacity: 3, on_shift: false, shift_id: null, active: null, offers: [], receipt: null, ...shift,
} });
const onDuty = { on_shift: true, shift_id: "shift-1" };
const assigned = { id: "trip-1", offer: rideOffer, phase: "pickup", seats: [], boarded: 0, can_depart: false, at_pickup: false, can_pickup: false, can_dropoff: false, can_cancel: true };

test("ride share decodes shift identity, real stops, and distinct passenger seats", () => {
  assert.equal(decodeDispatch(base), base);
  for (const change of [{ shift_id: null }, { capacity: -1 }, { offers: [{ ...rideOffer, party_size: 0 }] },
    { offers: [{ ...rideOffer, pickup: { label: "Bad", position: [0, 0] } }] },
    { active: { ...assigned, phase: "onboard", seats: ["rear_left", "rear_left"] } },
    { active: { ...assigned, phase: "onboard", seats: ["rear_left", "driver"] } }]) {
    assert.equal(decodeDispatch(driverBoard({ ...onDuty, ...change })), null);
  }
  const boarded = driverBoard({ ...onDuty, active: { ...assigned, phase: "onboard", boarded: 2, seats: ["rear_right", "rear_left"] } });
  const board = { ...boarded, rideshare_cars: [{ player: "driver", seats: ["rear_right", "rear_left"] }] };
  assert.equal(decodeDispatch(board), board);
  assert.equal(decodeDispatch({ ...board, rideshare_cars: [{ player: "driver", seats: ["rear_right", "driver"] }] }), null);
});

test("public curb groups validate the positions and doors for each rider", () => {
  const waiting = { id: "curb-1", phase: "waiting", positions: [[1, 0, 1], [2, 0, 1]], yaw: 1.5 };
  const walking = { ...waiting, phase: "boarding", driver: "driver", seats: ["rear_right", "rear_left"],
    doors: [[3, 0, 1], [3, 0, 2]], via: [[2, 0, 1], [2, 0, 2]], progress: 0.25, duration_s: 4 };
  const board = parties => ({ ...base, rideshare_parties: parties, curbside_revision: 2 });
  for (const party of [waiting, walking, { ...walking, phase: "alighting" }]) assert.ok(decodeDispatch(board([party])));
  for (const parties of [[waiting, waiting], [{ ...waiting, positions: [] }], [{ ...walking, doors: [[3, 0, 1]] }],
    [{ ...walking, duration_s: 0 }], [{ ...walking, via: [false, true] }], [{ ...walking, progress: 1.1 }],
    [{ ...walking, seats: ["rear_left", "rear_left"] }]]) assert.equal(decodeDispatch(board(parties)), null);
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
    const { HubHud }=await load("game/hub/HubHud.tsx");
    const { HarborPhone }=await load("game/hub/HarborPhone.tsx");
    const { sendHubMotion }=await load("game/hub/hubControls.ts");
    const { djReaction }=await load("store/radio/djProgram.ts");
    const { useUIStore:ui }=await load("store/menus/uiStore.ts");
    const { useWorldStore:world }=await load("store/world/worldStore.ts");
    const { useNetworkStore:net }=await load("store/session/networkStore.ts");
    const { useNavigationStore:nav }=await load("store/world/navigationStore.ts");
    const { useMissionRadioStore:radio }=await load("store/missions/missionRadioStore.ts");
    const { useHubStore:hub,receiveHubActors }=await load("game/hub/hubStore.ts");
    const { useDispatchStore:store,requestDispatch,trackRideShareRoute,pollDispatch }=await load("store/missions/dispatchStore.ts");
    const { localTrailerPose }=await load("world/trailerPose.ts");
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
      const overlay=ui(s=>s.overlay);
      return h(Fragment,null,h(DispatchLifecycle),overlay==="missions"?h(MissionsMenu):overlay==="phone"?h(HarborPhone):h(MissionApps));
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
    await t.test("a moving rig cannot unhitch and delivery uses the server ticket",async()=>{
      await refresh(recovery(null));
      await click("freight_accept:flatbed");
      assert.equal(sent.at(-1).id,"flatbed");
      await reply(recovery(rig));
      assert(row("freight_load:rig-1").disabled);
      assert.match(row("freight_load:rig-1").textContent,/Hitch flatbed.*facing the office/);
      await refresh(recovery({...rig,can_load:true}));
      await click("freight_load:rig-1");
      assert.equal(sent.at(-1).id,rig.id);
      const loaded = {...rig,loaded:true,dock:deck};
      await reply(recovery({...loaded,can_cancel:false}));
      assert(row("freight_cancel:rig-1").disabled);
      assert(row("freight_deliver:rig-1").disabled);
      const truck = {...net.getState().snapshot.entities[0],position:[108,1.09,-281.66],room_id:7};
      const frame = async (tick,trailer,room_id=7) => act(async()=>net.setState({
        snapshot:{tick,entities:[{...truck,trailer,room_id}]},
      }));
      await frame(2,[0,0,0]);
      assert.ok(Math.abs(localTrailerPose().z-flatbed.drop[2])<1e-5);
      await frame(3,[-49,0,0]);
      assert.match(reverseGuide(store.getState().board,undefined,localTrailerPose()).title,/Jackknife/);
      await frame(4,[NaN,0,0]);
      assert.equal(localTrailerPose(),null);
      await frame(5,[5,1,0],8);
      assert.equal(localTrailerPose(),null);
      await frame(6,[0,0,0]);
      await refresh(recovery({...loaded,can_deliver:true}));
      assert.equal(row("freight_cancel:rig-1").disabled,false);
      await click("freight_deliver:rig-1");
      assert.equal(sent.at(-1).command,"freight_deliver");
      assert.equal(sent.at(-1).id,rig.id);
      const paid = recovery(null);
      paid.freight.receipt = {id:rig.id,offer:flatbed.id,avb:flatbed.avb};
      await reply(paid);
      assert.match(radio.getState().current.message,/215 AVB/);
    });
    await t.test("Dispatch requests consent by candidate ID and both roles act only on their current ticket", async()=>{
      await refresh(playerTow(null,[peer]));
      const offer = row("transport_offer:peer-car");
      assert.match(offer.textContent,/Riley.*BRZ/);
      await click("transport_offer:peer-car");
      assert.equal(sent.at(-1).id,peer.id);
      await reply(playerTow({...offered,role:"driver"}));
      assert(row("transport_cancel:offer-token"));
      assert.equal(row("transport_accept:offer-token"),null);
      await click("transport_cancel:offer-token");
      await reply(playerTow(null));
      await refresh(playerTow(offered));
      assert.match(radio.getState().current.message,/BRZ.*decline/);
      assert.equal(document.activeElement, row("transport_decline:offer-token"));
      await panel("activate");
      assert.equal(sent.at(-1).command,"transport_decline");
      await reply(playerTow(null));
      const retry={...offered,id:"fresh-offer"};
      await refresh(playerTow(retry));
      await panel("down");
      assert.equal(document.activeElement,row("transport_accept:fresh-offer"));
      await panel("activate");
      assert.equal(sent.at(-1).command,"transport_accept");
      assert.equal(sent.at(-1).id,retry.id);
      assert(row("transport_accept:fresh-offer").disabled);
      assert.equal(row("transport_release:fresh-offer"),null);
      const loaded={...retry,stage:"loaded"};
      await reply(playerTow(loaded));
      assert.equal(radio.getState().current,null);
      assert.match(row("transport_release:fresh-offer").textContent,/Unload my BRZ/);
      await refresh(playerTow({...loaded,role:"driver"}));
      assert.match(row("transport_release:fresh-offer").textContent,/Unload Riley’s BRZ/);
      await click("transport_release:fresh-offer");
      assert.equal(sent.at(-1).id,retry.id);
      await reply(playerTow(null));
    });
    await t.test("city tow grace, pickup routing, driver handoff and owner reclaim stay distinct",async()=>{
      await refresh(cityTow([],null,{reason:"red_curb",remaining_s:10}));
      assert.match(radio.getState().current.message,/Red curb.*within 8 m/);
      await refresh(cityTow([],null,{reason:"red_curb",remaining_s:0}));
      assert.match(radio.getState().current.title,/listed/);
      await refresh(cityTow([cityCall]));
      const first = radio.getState().current;
      assert.equal(first.id, "city-call:city-call");
      assert.match(first.title, /fire hydrant/);
      assert.match(djReaction("open-line", first).text, /Mission Log.*Dispatch/);
      assert.equal(djReaction("soft-landing", first), null);
      await act(async()=>radio.getState().dismissCurrent(first.id));
      await refresh(cityTow([cityCall]));
      assert.equal(radio.getState().current,null);
      const urgent = {...cityCall,id:"through-lane",reason:"traffic"};
      await refresh(cityTow([urgent,cityCall],null,{reason:"red_curb",remaining_s:10}));
      assert.match(radio.getState().current.id,/^city-parking:/);
      await refresh(cityTow([urgent,cityCall]));
      assert.match(radio.getState().current.title,/Blocking traffic/);
      await refresh(cityTow([cityCall]));
      assert.equal(radio.getState().current,null,"a previously announced call moving back to first stays quiet");
      assert.match(row("parking_tow_claim:city-call").textContent,/Blocking a fire hydrant/);
      assert(row("parking_tow_claim:city-call").disabled);
      await click("parking-gps:city-call");
      assert.deepEqual(nav.getState().destination,{x:cityCall.x,y:cityCall.y,z:cityCall.z});
      await refresh(cityTow([{...cityCall,distance_m:12}]));
      await click("parking_tow_claim:city-call");
      assert.equal(sent.at(-1).id,cityCall.id);
      await reply(cityTow([],cityPickup));
      assert(row("parking_tow_deliver:city-ticket").disabled);
      assert(row("parking_tow_release:city-ticket"));
      await click("dispatch-gps");
      assert.deepEqual(nav.getState().destination,{x:-308,y:0,z:-282});
      await refresh(cityTow([],{...cityPickup,role:"owner"}));
      assert.equal(row("parking_tow_release:city-ticket"),null);
      assert.equal(row("parking_tow_deliver:city-ticket"),null);
      assert.match(radio.getState().current.message,/free.*after delivery/);
      await refresh(cityTow([],{...cityPickup,can_deliver:true}));
      await click("parking_tow_deliver:city-ticket");
      assert.equal(sent.at(-1).id,cityPickup.id);
      await reply({...cityTow([]),yard:{...held,can_reclaim:true}});
      assert(row("yard_reclaim"));
      await click("yard_reclaim");
      await reply(base);
    });
    await t.test("pending city recovery shows the actual car and only offers reclaim at checked locations",async()=>{
      await refresh(cityTow([],waitingBay));
      assert.match(radio.getState().current.message,/Locate your BRZ/);
      assert.equal(row("yard_reclaim"),null);
      assert.equal(row("parking_tow_release:city-ticket"),null);
      assert.match(row("dispatch-gps").textContent,/Locate my BRZ/);
      assert.deepEqual(store.getState().target,{kind:"vehicle",label:"Your BRZ",position:[38,12,-28]});
      await click("dispatch-gps");
      assert.deepEqual(nav.getState().destination,{x:38,y:12,z:-28});
      const overflow = {...waitingBay,name:"Harbor Recovery",overflow:true,x:-392,y:.72,z:-300};
      await refresh(cityTow([],overflow));
      assert.match(radio.getState().current.title,/workshop overflow/);
      assert(row("yard_reclaim").disabled);
      assert.match(row("dispatch-gps").textContent,/workshop parking overflow/);
      await click("dispatch-gps");
      assert.deepEqual(nav.getState().destination,{x:-392,y:.72,z:-300});
      await refresh(cityTow([],{...overflow,can_reclaim:true}));
      await click("yard_reclaim");
      assert.equal(sent.at(-1).command,"yard_reclaim");
      await reply(base);
      assert.equal(store.getState().target,null);
      assert.equal(radio.getState().current,null);
      await refresh(cityTow([],waitingBay));
      await refresh({...cityTow([]),yard:{...held,can_reclaim:true}});
      assert.equal(store.getState().target.kind,"yard");
      assert.match(row("yard_reclaim").textContent,/Bay 2/);
      await click("yard_reclaim"); await reply(base);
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
    await t.test("a Harbor driver uses the phone to accept a pickup, seat riders and collect a confirmed fare", async () => {
      const walker = hub.getState().actors.me;
      await act(async () => { hub.setState({ actors: {} }); ui.getState().setOverlay("phone"); });
      await reply(driverBoard());
      const shell = () => document.querySelector("[data-phone-shell]");
      const tile = shell().querySelector('[data-phone-app="rideshare"]');
      assert(!tile.disabled);
      assert(shell().querySelector('[data-phone-app="taxi"]').disabled);
      await act(async () => tile.focus());
      await panel("activate");
      assert.match(shell().textContent, /3 passenger seats/);
      await panel("activate");
      assert.equal(sent.at(-1).command, "rideshare_start");
      const liveOffer = { ...rideOffer, id: "live-player", party_size: 1, live: true };
      const liveGroup = { ...liveOffer, id: "live-group", party_size: 3 };
      const offers = [rideOffer, liveOffer, liveGroup, { ...rideOffer, id: "oversize", party_size: 5 }];
      await reply(driverBoard({ ...onDuty, offers }));
      assert.equal(row("rideshare_accept:oversize"), null);
      assert.match(row("rideshare_accept:live-player").textContent, /Pick up a player/);
      assert.match(row("rideshare_accept:live-group").textContent, /Pick up 3 players/);
      assert.match(row("rideshare_accept:shift-1/offer-1").textContent, /2 riders.*Workshop.*South Gate.*42 AVB/);
      await click("rideshare_accept:shift-1/offer-1");
      assert.deepEqual([sent.at(-1).command, sent.at(-1).id], ["rideshare_accept", rideOffer.id]);
      await reply(driverBoard({ ...onDuty, active: assigned }));
      assert(row("rideshare_pickup:trip-1").disabled);
      await click("rideshare-route");
      assert.deepEqual(nav.getState().destination, { x: -90, y: 0, z: -64 });
      await refresh(driverBoard({ ...onDuty, active: { ...assigned, can_pickup: true } }));
      await click("rideshare_pickup:trip-1");
      assert.deepEqual([sent.at(-1).command, sent.at(-1).id], ["rideshare_pickup", "trip-1"]);
      await reply(driverBoard({ ...onDuty, active: { ...assigned, boarding: true } }));
      assert.match(shell().textContent, /Passengers are walking to the car/);
      assert.equal(row("rideshare_pickup:trip-1"), null);
      const aboard = { ...assigned, phase: "onboard", boarded: 2, seats: ["rear_right", "rear_left"], can_cancel: false };
      await refresh(driverBoard({ ...onDuty, active: aboard }));
      assert.match(shell().textContent, /Occupied seats · rear right, rear left/);
      assert(row("rideshare_dropoff:trip-1").disabled);
      assert(row("rideshare_cancel:trip-1").disabled);
      assert.deepEqual(nav.getState().destination, { x: 128, y: 3, z: -100 }, "explicit pickup GPS follows boarding");
      const alternate = { label: "Overflow", position: [42, 6, -105] };
      await refresh(driverBoard({ ...onDuty, active: { ...aboard, offer: { ...rideOffer, dropoff: alternate } } }));
      assert.deepEqual(nav.getState().destination, { x: 42, y: 6, z: -105 }, "a re-assigned stop updates GPS");
      const manual = { ...nav.getState().destination };
      await act(async () => nav.getState().setDestination(manual));
      await refresh(driverBoard({ ...onDuty, active: aboard }));
      assert.equal(nav.getState().destination, manual, "a hand-set waypoint at identical coordinates stays in place");
      await refresh(driverBoard({ ...onDuty, active: { ...aboard, can_dropoff: true, can_cancel: true } }));
      await click("rideshare_dropoff:trip-1");
      assert.deepEqual([sent.at(-1).command, sent.at(-1).id], ["rideshare_dropoff", "trip-1"]);
      await reply(driverBoard({ ...onDuty, offers: [rideOffer], receipt: { id: "trip-1", fare: 42 } }));
      assert.match(shell().textContent, /Last fare paid · 42 AVB/);
      assert.equal(nav.getState().destination, manual, "delivery leaves a replacement waypoint alone");
      assert(row("rideshare_accept:shift-1/offer-1"));
      await refresh(driverBoard({ ...onDuty, active: { ...assigned, offer: liveOffer, at_pickup: true } }));
      assert.equal(row("rideshare_pickup:trip-1"), null);
      assert.match(shell().textContent, /Waiting for the passenger to board/);
      await click("rideshare-route");
      await click("rideshare_cancel:trip-1");
      assert.deepEqual([sent.at(-1).command, sent.at(-1).id], ["rideshare_cancel", "trip-1"]);
      await reply(driverBoard({ ...onDuty, offers: [rideOffer] }));
      assert.equal(nav.getState().destination, null, "cancelling clears a trip-owned route");
      await refresh(driverBoard({ ...onDuty, offers: [liveGroup] }));
      await click("rideshare_accept:live-group");
      assert.equal(sent.at(-1).id, "live-group");
      const partlyAboard = { ...assigned, offer: liveGroup, at_pickup: true, boarded: 2, seats: ["rear_right", "rear_left"] };
      await reply(driverBoard({ ...onDuty, active: partlyAboard }));
      assert.match(shell().textContent, /2 of 3 riders aboard/);
      assert.match(shell().textContent, /Occupied seats · rear right, rear left/);
      assert(row("rideshare_depart:trip-1").disabled);
      assert.equal(row("rideshare_pickup:trip-1"), null, "individual live riders decide when to board");
      await click("rideshare-route");
      let routeWrites = 0;
      const stopCounting = nav.subscribe(() => { routeWrites++; });
      await refresh(driverBoard({ ...onDuty, active: { ...partlyAboard, can_depart: true } }));
      await refresh(driverBoard({ ...onDuty, active: { ...partlyAboard, can_depart: true } }));
      stopCounting();
      assert.equal(routeWrites, 0, "new boarding information at the same stop leaves navigation subscribers idle");
      await click("rideshare_depart:trip-1");
      assert.deepEqual([sent.at(-1).command, sent.at(-1).id], ["rideshare_depart", "trip-1"]);
      const shortened = { ...aboard, offer: { ...liveGroup, party_size: 2, fare: 32 }, can_dropoff: true };
      await reply(driverBoard({ ...onDuty, active: shortened }));
      assert.match(shell().textContent, /2 riders · 32 AVB/);
      assert.equal(row("rideshare_depart:trip-1"), null);
      assert.deepEqual(nav.getState().destination, { x: 128, y: 3, z: -100 });
      await click("rideshare_dropoff:trip-1");
      await reply(driverBoard({ ...onDuty, receipt: { id: "trip-1", fare: 32 } }));
      assert.equal(nav.getState().destination, null);
      await click("rideshare_end:shift-1");
      assert.deepEqual([sent.at(-1).command, sent.at(-1).id], ["rideshare_end", "shift-1"]);
      await reply(driverBoard());
      await panel("back");
      assert.equal(document.activeElement.dataset.phoneApp, "rideshare");
      await act(async () => { hub.setState({ actors: { me: walker } }); ui.setState({ overlay: "missions", missionLogTab: "log" }); });
      await reply(base);
      await panel("next_tab");
    });
    await t.test("a player on foot can call, board, reclaim and ride home from the phone",async()=>{
      const heldCar = {...base.yard, held:true, bay:2};
      const taxi = ride => taxiBoard(ride, {yard:heldCar});
      await refresh(taxi(null));
      await panel("back");
      const opener = () => document.querySelector('[aria-label="Open Harbor Taxi"]');
      assert(opener());
      await act(async()=>opener().click());
      await reply(taxi(null));
      const shell = () => document.querySelector('[aria-label="Avensky phone"]');
      const tile = id => shell().querySelector(`[data-phone-app="${id}"]`);
      assert.equal(shell().querySelector("h1").textContent,"Taxi");
      await panel("back");
      assert.equal(document.activeElement,tile("taxi"));
      await act(async()=>tile("messages").click());
      assert.match(shell().textContent,/No messages yet/);
      await panel("back");
      assert.equal(document.activeElement,tile("messages"));
      await act(async()=>tile("missions").click());
      await reply(taxi(null));
      assert(document.querySelector("[data-mission-reader]"));
      await panel("back");
      await reply(taxi(null));
      assert.equal(document.activeElement,tile("missions"));
      await act(async()=>tile("dispatch").click());
      assert(row("yard_reclaim").disabled);
      await panel("back");
      await act(async()=>tile("taxi").click());
      await panel("activate");
      assert.deepEqual([sent.at(-1).command,sent.at(-1).id],["taxi_request","yard"]);
      await reply(taxi(taxiRide));
      assert.match(shell().textContent,/Pickup in 5s/);
      await click("taxi_cancel:ride-1");
      assert.equal(sent.at(-1).command,"taxi_cancel");
      await reply(taxi(null));
      await click("taxi_request:yard");
      await reply(taxi({...taxiRide,stage:"ready",remaining_s:60}));
      assert(row("taxi_board:ride-1").disabled);
      await click("taxi-pickup-route");
      assert.deepEqual(nav.getState().destination,{x:-90,y:0,z:-64});
      await refresh(taxi({...taxiRide,stage:"ready",remaining_s:59,can_board:true}));
      await panel("back");
      assert.equal(document.activeElement,tile("taxi"));
      await panel("back");
      await act(async()=>opener().click());
      await reply(taxi({...taxiRide,stage:"ready",remaining_s:52,can_board:true}));
      await panel("activate");
      assert.deepEqual([sent.at(-1).command,sent.at(-1).id],["taxi_board","ride-1"]);
      await reply(taxi({...taxiRide,stage:"riding",remaining_s:12}));
      assert.match(shell().textContent,/Riding to Harbor Tow Yard/);
      assert.equal(row("taxi_cancel:ride-1"),null);
      const passengerHost = document.createElement("section");
      document.body.append(passengerHost);
      const passengerRoot = createRoot(passengerHost);
      const walker = hub.getState().actors.me;
      try {
        await panel("back");
        await panel("back");
        await act(async()=>{
          hub.setState({actors:{me:{...walker,taxi:{stage:"riding",cab:taxiRide.pickup,yaw:0}}}});
          passengerRoot.render(h(HubHud,{walking:true,drivingVehicle:false}));
        });
        assert.match(passengerHost.querySelector('[role="status"]').textContent,/Taxi to Harbor Tow Yard.*12s to arrival/);
        assert.equal(passengerHost.querySelector(".hub-jump-action"),null);
        assert.equal(sendHubMotion({send(){assert.fail("passenger sent movement")}},1000,false),true);
        await act(async()=>passengerHost.querySelector(".taxi-passenger button").click());
        await reply(taxi({...taxiRide,stage:"riding",remaining_s:0}));
        assert.match(row("taxi_cancel:ride-1").textContent,/End ride/);
      } finally {
        await act(async()=>passengerRoot.unmount());
        passengerHost.remove();
        await act(async()=>hub.setState({actors:{me:walker}}));
      }
      await refresh(taxiBoard({...taxiRide,stage:"arrived",remaining_s:0},{yard:{...heldCar,can_reclaim:true}}));
      assert.match(row("yard_reclaim").textContent,/Bay 2/);
      await click("yard_reclaim");
      assert.equal(sent.at(-1).command,"yard_reclaim");
      await reply(taxiBoard(null));
      await click("taxi_request:home");
      assert.deepEqual([sent.at(-1).command,sent.at(-1).id],["taxi_request","home"]);
      const home = {...taxiRide,id:"ride-2",destination:"home",stop:"home",stage:"arrived",remaining_s:0};
      await reply(taxiBoard(home));
      assert.equal(row("taxi-enter-home"),null);
      await refresh({...base,taxi:{available:true,can_enter_home:true,active:home}});
      await click("taxi-enter-home");
      assert.equal(ui.getState().screen,"taxi_home");
      await act(async()=>ui.setState({screen:"sandbox",overlay:"missions",missionLogTab:"log"}));
      await reply(base);
      await panel("next_tab");
    });
    await t.test("seated observers with a closed phone refresh on a new room curb revision", async () => {
      await act(async () => ui.setState({ overlay: null }));
      await refresh({ ...base, curbside_revision: 1 });
      const originalNow = Date.now;
      let before = sent.length;
      try {
        let now = Date.now() + 1900;
        Date.now = () => now;
        await act(async () => pollDispatch());
        assert.equal(sent.length, before + 1, "a room without hub events polls within a four-second walk");
        await reply({ ...base, curbside_revision: 1 });
        before = sent.length;
        now += 350;
        const actors = (world_id, tick, curbside_revision) => act(async () =>
          receiveHubActors({ world_id, tick, actors: [], curbside_revision }, 7));
        await actors(8, 100, 2);
        assert.equal(sent.length, before);
        await actors(7, 100, 2);
        assert.equal(sent.length, before + 1);
        assert.equal(sent.at(-1).command, "status");
        await reply({ ...base, curbside_revision: 2 });
        await actors(7, 101, 2);
        await actors(7, 99, 3);
        assert.equal(sent.length, before + 1, "duplicate and out-of-order frames do not repoll");
      } finally {
        Date.now = originalNow;
      }
      await act(async () => ui.setState({ overlay: "missions" }));
      await reply(base);
      await panel("next_tab");
    });
    await t.test("a room change retires pending commands, markers and alerts",async()=>{
      await refresh({...driverBoard({ ...onDuty, active: assigned }),can_call:true});
      await act(async () => trackRideShareRoute("trip-1"));
      assert.deepEqual(nav.getState().destination, { x: -90, y: 0, z: -64 });
      await click("rescue_call");
      const request=sent.at(-1);
      await act(async()=>world.setState({map:{map_id:"harbor_gate",map_revision:"r2"}}));
      await reply({...base,calling:true,dispatch:{id:1,x:100,z:200,eta:14}},request);
      assert.equal(store.getState().board,null);
      assert.equal(store.getState().patrol,null);
      assert.equal(nav.getState().destination,null,"switching rooms retires only the trip-owned waypoint");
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
