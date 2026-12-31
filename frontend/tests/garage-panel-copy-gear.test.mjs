import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import { setGarageCopyContext as select } from "../src/net/garageCopyContext.ts";
import { buildFor, fittedSetting, installSuspension, rideFor, ridePayload, ridePresets,
  saveBuild, saveRide, saveTires, subscribeRide } from "../src/net/rideSetup.ts";
import { stockTires, tiresFor } from "../src/net/tireSetup.ts";
import { setCabinLayout, useCabinLayout } from "../src/game/heroes/cabinLayout.ts";
import { customize, recordReserve, useKits } from "../src/vehicles/nitrousInventory.ts";
import { previewSuspension, suspensionDirty, suspensionView } from "../src/game/preview/suspensionPreview.ts";
import { zero } from "../src/vehicles/tuning/geometry.ts";
import { commitTune, currentTune, previewTune } from "../src/vehicles/tuning/store.ts";

function browser(t) {
  const dom = new JSDOM("<main></main>", {url:"http://localhost/", pretendToBeVisual:true});
  const globals = {window:dom.window, IS_REACT_ACT_ENVIRONMENT:true};
  for (const key of ["document","navigator","HTMLElement","Event","CustomEvent",
    "localStorage","requestAnimationFrame","cancelAnimationFrame"]) globals[key]=dom.window[key];
  for (const [key,value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
    t.after(()=>old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key]);
  }
  t.after(()=>dom.window.close());
}

test("copy switches isolate the on-road payload, cabin, engine, alignment and legacy saves", async t=>{
  browser(t);
  const id = "supra";
  const legacy = "avensky.ride.v1.supra";
  localStorage.setItem(legacy, JSON.stringify(ridePresets.Circuit));
  select("driver","one",{});
  assert.deepEqual(rideFor(id),ridePresets.Circuit);
  const cancelBaja=previewSuspension(id,null,ridePresets.Baja);
  assert.equal(suspensionDirty(id),true);
  assert.equal(suspensionView(id).roadMM,20);
  assert.deepEqual(ridePayload(id),{ride:ridePresets.Circuit});
  cancelBaja();
  assert.equal(suspensionDirty(id),false);
  assert.equal(suspensionView(id).roadMM,-10);
  installSuspension(id,"lift");
  saveTires(id,{...stockTires,compound:"rain"});
  saveBuild(id,{gearbox:"low",stages:{turbo:2,brakes:1},induction:"single"});
  const raised = {...zero,front:{...zero.front,offset:12}};
  commitTune(id,raised);
  setCabinLayout(id,"bottle");
  customize(id,{color:"Jade"});
  const first = ridePayload(id);
  assert.equal(first.ride.air_preset,"lift");
  assert.equal(first.ride.nitrous_bottle,true);
  recordReserve(id,.34);
  const release = previewSuspension(id,"sport");
  const end = previewTune(id,zero);
  let changes=0;
  const unsubscribe=subscribeRide(()=>changes++);
  select("driver","one",{supra:1});
  assert.equal(changes,0);
  select("driver","one",{supra:2});
  assert.equal(changes,1);
  unsubscribe();
  assert.equal(suspensionDirty(id),false);
  assert.deepEqual(currentTune(id),zero);
  assert.deepEqual(ridePayload(id),{});
  assert.equal(fittedSetting(id),"stock");
  assert.equal(tiresFor(id),stockTires);
  assert.equal(useCabinLayout.getState().supra,"empty");
  recordReserve(id,.04);
  assert.equal(useKits.getState().supra.Standard[0],100);
  saveRide(id,ridePresets.Baja);
  saveBuild(id,{gearbox:"sport",stages:{tires:3}});
  saveTires(id,{...stockTires,compound:"track"});
  assert.equal(buildFor(id).induction,undefined);
  const second=ridePayload(id);
  for (const [owner,slot] of [["driver","two"],["guest","one"]]) {
    select(owner,slot,{supra:2});
    assert.deepEqual(ridePayload(id),{});
    select(owner,slot,{});
    assert.deepEqual(ridePayload(id),{});
  }
  select("driver","one",{brz:2});
  release();end();
  assert.deepEqual(currentTune(id),raised);
  assert.equal(buildFor(id).induction,"single");
  assert.equal(useKits.getState().supra.style.color,"Jade");
  assert.deepEqual(ridePayload(id),{ride:{...first.ride,nitrous_fill:34}});
  assert.equal(localStorage.getItem(legacy),JSON.stringify(ridePresets.Circuit));
  installSuspension(id,"stock");
  const reloaded = await import("../src/net/rideSetup.ts?copies");
  assert.equal(reloaded.fittedSetting(id),"stock");
  select("driver","one",{supra:2});
  assert.deepEqual(reloaded.ridePayload(id),second);
  select(null,null,{});
});

test("disabled storage preserves gear on each session copy",()=>{
  select("session","one",{});
  installSuspension("camaro","lift");
  setCabinLayout("camaro","bottle");
  select("session","one",{camaro:2});
  assert.deepEqual(ridePayload("camaro"),{});
  select("session","one",{camaro:1});
  assert.equal(ridePayload("camaro").ride.air_preset,"lift");
  assert.equal(ridePayload("camaro").ride.nitrous_bottle,true);
  select(null,null,{});
});

test("one mounted paint inspector follows each copy and restores its previous finish", async t=>{
  browser(t);
  const {createRoot}=await import("react-dom/client");
  const server=await createServer({appType:"custom",logLevel:"error",cacheDir:"node_modules/.vite-copy-gear",
    optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
  const root=createRoot(document.querySelector("main"));
  try {
    const load = path=>server.ssrLoadModule("/src/"+path);
    const {useSocialStore}=await load("store/social/socialStore.ts");
    const {setGarageCopyContext}=await load("net/garageCopyContext.ts");
    const {useChoice,useTrialPortraitKey}=await load("vehicles/cosmetics/useTrialPaint.ts");
    const {useWindowTint}=await load("vehicles/cosmetics/useWindowTint.ts");
    const {useWrxRallyChoice}=await load("vehicles/cosmetics/useWrxRally.ts");
    const {WRX_STI:id,fullRally}=await load("vehicles/cosmetics/wrxRallyChoice.ts");
    const {useBrzCabinStudio,useVehicleStudioStore}=await load("game/heroes/vehicleStudioStore.ts");
    const choose=(copy,slot="one")=>act(async()=>setGarageCopyContext("driver",slot,{[id]:copy,brz:copy}));
    useSocialStore.setState({profileOwner:"driver",view:null});
    localStorage.setItem("avensky.trialPaint.1.driver."+id,JSON.stringify({color:"#123456",finish:"Gloss"}));
    function Controls(){
      const paint=useChoice(id), tint=useWindowTint(id), rally=useWrxRallyChoice(id);
      const portrait=useTrialPortraitKey(id);
      return h("button", {onClick:()=>{
        paint.change({color:"#eedd99",finish:"Matte"});
        tint.save("bronze");
        rally.change(fullRally);
        useBrzCabinStudio.getState().setColor("seat-fabric","#eedd99");
        useVehicleStudioStore.getState().setTransmission("brz","manual");
      }},portrait);
    }
    const button=()=>document.querySelector("button");
    await choose(1);
    await act(async()=>root.render(h(Controls)));
    const first=button().textContent;
    assert.match(first,/#123456/);
    await choose(2);
    assert.doesNotMatch(button().textContent,/#123456/);
    await act(async()=>button().click());
    const second=button().textContent;
    assert.match(second,/#eedd99.*Matte.*bronze.*spoiler/);
    await choose(1);
    assert.equal(button().textContent,first);
    assert.deepEqual(useBrzCabinStudio.getState().colors,{});
    assert.equal(useVehicleStudioStore.getState().transmissions.brz,undefined);
    await choose(1,"other");
    assert.doesNotMatch(button().textContent,/#123456|#eedd99/);
    await choose(2);
    assert.equal(button().textContent,second);
    assert.equal(useBrzCabinStudio.getState().colors["seat-fabric"],"#eedd99");
    assert.equal(useVehicleStudioStore.getState().transmissions.brz,"manual");
  } finally {
    await act(async()=>root.unmount());
    await server.close();
  }
});
