import miataBasePins from "../scripts/staging-miata-base.json" with { type: "json" };
import electraPins from "../scripts/staging-electra-glide.json" with { type: "json" };
import { sheriffElectra, cityElectra, touringElectra } from "../src/vehicles/electraFleet.ts";
import assert from "node:assert/strict";
import { on } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { createServer } from "vite";

// Keep the real social request/ack, catalog, garage admission and deployment code.
// Substitute only the network connection used by both the social and game protocols.
const transportModule = "virtual:garage-drive-connection";
const transportPlugin = {
  name: "garage-drive-connection",
  enforce: "pre",
  resolveId(id) {
    if (id.endsWith("/modes/WorldContents") || id.endsWith("/modes/preloadWorldApproach") || id === "virtual:garage-runtime") return "\0virtual:garage-runtime";
    if (id === transportModule || id.endsWith("/net/rustSocket")) return `\0${transportModule}`;
  },
  load(id) {
    if (id === "\0virtual:garage-runtime") return `
      export const warmed = [];
      let failure = null;
      export function failPreload(message) { failure = message; }
      export function preloadWorldApproach(map) {
        if (failure) { const message = failure; failure = null; throw new TypeError(message); }
        warmed.push(map.map_id);
      }`;
    if (id === `\0${transportModule}`) return "export let socket; export const connect = value => { socket = value; };";
  },
};

class GameSocket extends EventTarget {
  readyState = WebSocket.OPEN;
  sent = [];
  send(raw) {
    const packet = JSON.parse(raw);
    this.sent.push(packet);
    this.dispatchEvent(new CustomEvent("request", { detail: packet }));
  }
  receive(packet) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(packet) }));
  }
}

test("driving out of the garage uses the admitted Harbor and the parked car", async t => {
  const cache = await mkdtemp(join(tmpdir(), "avensky-drive-admission-"));
  const vite = await createServer({ appType: "custom", logLevel: "error", plugins: [transportPlugin],
    define: { "import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256": JSON.stringify("a".repeat(64)),
      __STAGING_ASSET_RELEASE__: JSON.stringify({id:"fixture",paths:{"/models/vehicles/flying/drones/hornet-quadcopter/model.glb":true,
      ...Object.fromEntries(electraPins.map(pin=>[pin.url,true])),
      "/models/staging-evaluation/vehicles/traffic/city-bus.glb":true,
      "/models/staging-roster/ems-ambulance.glb":true,
      "/models/staging-evaluation/vehicles/traffic/medium-truck.glb":true,
      "/models/staging-evaluation/vehicles/normalized/tacoma-baja.glb":true,
      "/models/staging-evaluation/vehicles/normalized/miata-mx5-mx5.glb":true,
      ...Object.fromEntries(miataBasePins.map(pin=>[pin.url,true])),
      "/models/staging-evaluation/vehicles/normalized/civic-ek9-spoon.glb":true,
      "/models/staging-driving/civic-ek9-spoon-1k.glb":true,
      "/models/staging-evaluation/vehicles/normalized/wrx-sti-sti.glb":true,
      "/models/staging-driving/wrx-sti-sti-lossless.bin":true,
      "/models/staging-detail/tacoma-baja-27.glb":true,
      "/models/staging-detail/trucks/tacoma-single-cab.glb":true,
      "/models/staging-detail/trucks/f150-single-cab.glb":true,
      "/models/staging-detail/trucks/lightbody-85.glb":true,
      "/models/staging-detail/trucks/valley-32.glb":true,
      "/models/staging-detail/trucks/tactical-44.glb":true,
      "/models/staging-detail/trucks/s730-2016.glb":true,
      "/models/staging-detail/trucks/vito-ambulance.glb":true,
      "/models/staging-detail/trucks/shvan-92.glb":true,
      "/models/staging-detail/trucks/colorado-z71.glb":true,
      "/models/staging-detail/trucks/silverado-centennial.glb":true,
      "/models/staging-detail/trucks/f150-raptor-crew.glb":true,
      "/models/staging-driving/trucks/f150-raptor-crew-distance.glb":true,
      "/models/staging-detail/trucks/f450-platinum.glb":true,
      "/models/staging-detail/trucks/ram-1500-trx.glb":true,
      "/models/staging-driving/trucks/ram-1500-trx-distance.glb":true,
      "/models/vehicles/land/sports-cars/supra-1998/model.glb":true}}) },
    cacheDir: cache, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false } });
  t.after(async () => { await vite.close(); await rm(cache, { recursive: true, force: true }); });
  const load = path => vite.ssrLoadModule(`/src/${path}.ts`);
  const { connect } = await vite.ssrLoadModule(transportModule);
  const { driveIntoOpenWorld } = await load("game/alpha/driveIntoOpenWorld");
  const { garageParkingVehicle } = await load("game/preview/garageParkingVehicle");
  const { receiveSocialResult, setSocialConnection } = await load("net/socialClient");
  const { useSocialStore: social } = await load("store/social/socialStore");
  const { useNetworkStore: network } = await load("store/session/networkStore");
  const { useSelectionStore: selection } = await load("store/selection/selectionStore");
  const { useAlphaStore: alpha } = await load("store/alpha/alphaStore");
  const { useHeroLoadouts: loadouts } = await load("vehicles/cosmetics/heroLoadouts");
  const { useUIStore: ui } = await load("store/menus/uiStore");
  const { useGarageParking: parking } = await load("game/preview/garageParkingStore");
  const { useWorldStore: worldState } = await load("store/world/worldStore");
  const { useRenderSettingsStore: render } = await load("store/presentation/renderSettingsStore");
  const { useGameStore: game } = await load("store/presentation/gameStore");
  const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore");
  const { warmed, failPreload } = await vite.ssrLoadModule("virtual:garage-runtime");
  const { saveRide, saveTires, ridePresets, rideFor, fittedSetting, installSuspension, fleetSuspension } = await load("net/rideSetup");
  const { stockTires, tiresFor } = await load("net/tireSetup");
  // Restore inside the active career, before the socket teardown resets its copy keys.
  function preserveRunningGear(vehicle) {
    const ride = rideFor(vehicle), setting = fittedSetting(vehicle), tires = tiresFor(vehicle);
    return () => {
      if (setting) installSuspension(vehicle,setting);
      else saveRide(vehicle,ride);
      saveTires(vehicle,tires);
    };
  }
  const catalog = await readFile(new URL("../public/world-builder/catalog.json", import.meta.url), "utf8").catch(async error => {
    if (error.code !== "ENOENT") throw error;
    // Source-only checkouts ship the map index without the public world assets.
    // Feed the same map IDs through the live manifest parser and admission checks.
    const index = JSON.parse(await readFile(new URL("../src/store/selection/generated/maps.json", import.meta.url), "utf8"));
    return JSON.stringify({ maps: index.map(({ id, name, desc }) => ({ map_id:id, name, desc, file:`${id}_colliders.json` })) });
  });
  t.mock.method(globalThis, "fetch", async url => {
    assert.match(String(url), /^\/world-builder\/catalog\.json\?/);
    return new Response(catalog);
  });

  const hub = { id: 7, map: "harbor_gate", listed: true, locked: false, mode: null };
  const admission = { world_id: hub.id, map: hub.map };
  const playerId = "local-driver";
  const staleMap = "road_precision";
  const validSpawn = vehicle => ({ type: "spawn_ready", player_id: playerId, map: hub.map, vehicle });
  function start(t, { favorite = "sierra", alreadyInHub = false } = {}) {
    const socket = new GameSocket();
    connect(socket);
    setSocialConnection(socket);
    social.setState({ view: {
      profile: { id: "account", active_character_id: "driver" }, main_world_id: 3, garage_world_id: hub.id, worlds: [{ ...hub, id: 3, map: staleMap }, hub],
      current_world_id: alreadyInHub ? hub.id : 900, alpha: { active: { world_id: 900, mode: "ctf", hero: "tank" } },
    } });
    network.setState({ connected: true, playerId, worldMap: staleMap });
    loadouts.getState().adopt("account", favorite);
    alpha.getState().chooseMode("ctf");
    ui.getState().setScreen("main");
    game.setState({ camera: "GALLERY" });
    const transitions = [];
    const entryCameras = [];
    const unsubscribe = ui.subscribe((now, prev) => {
      if (now.screen !== prev.screen) transitions.push(now.screen);
      if (now.screen === "sandbox" && prev.screen !== "sandbox") entryCameras.push(game.getState().camera);
    });
    const abort = new AbortController();
    const requests = on(socket, "request", { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(4000)]) });
    t.after(() => {
      unsubscribe();
      abort.abort();
      socket.dispatchEvent(new Event("close"));
      setSocialConnection(null);
    });
    const nextRequest = async () => (await requests.next()).value[0].detail;
    const drive = (current = () => true) => driveIntoOpenWorld(garageParkingVehicle(loadouts.getState().defaultHero).heroId, current);
    return { socket, drive, nextRequest, transitions, entryCameras };
  }

  await t.test("work vehicles, police bikes and Baja launches wait for the correct main room and never transfer to another world", async t => {
    const {nextRequest, socket} = start(t);
    const {launchGarageFleet, garageTrialWorld} = await load("game/social/launchGarageFleet");
    const marina = {id:29, map:"harbor_loop", staging_marina:true};
    const main = {...hub, id:14, map:"binational_practice", regional_garage_fleet:true,regional_ems_trial:true};
    const view = {...social.getState().view, worlds:[marina,main], main_world_id:main.id, regional_world_id:main.id};
    social.setState({view});
    const reply = (request,data) => receiveSocialResult({request_id:request.request_id,ok:true,data});
    assert.equal(garageTrialWorld(view,"stage-tatra-815"),undefined, "regional garage cannot switch the player to a separate marina");
    await assert.rejects(launchGarageFleet("stage-tatra-815",()=>true),/unavailable/);
    assert.equal(garageTrialWorld({...view,regional_world_id:null},"stage-tatra-815"),marina);
    for (const motorcycle of [sheriffElectra, cityElectra, touringElectra]) {
      assert.equal(garageTrialWorld(view,motorcycle),main);
      assert.equal(garageTrialWorld({...view,regional_world_id:null},motorcycle),undefined);
      assert.equal(garageTrialWorld({...view,main_world_id:29},motorcycle),undefined);
      assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_garage_fleet:false}]},motorcycle),undefined);
    }
    const ems = "stage-silverado-ambulance";
    assert.equal(garageTrialWorld(view,ems),main);
    assert.equal(garageTrialWorld({...view,profile:{id:"account"}},ems),undefined);
    assert.equal(garageTrialWorld({...view,regional_world_id:null},ems),undefined);
    assert.equal(garageTrialWorld({...view,main_world_id:29},ems),undefined);
    assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_ems_trial:false}]},ems),undefined);
    const { garageCatalog,garageTrialCatalog,emsTrialAllowed }=await load("game/heroes/garageAccess");
    const catalog=[{id:"brz",access:"garage"},{id:ems,access:"trial"},{id:"stage-city-bus",access:"trial"}];
    const titles=["brz"];
    assert.ok(emsTrialAllowed(view));
    assert.deepEqual(garageTrialCatalog(catalog,titles,true).map(v=>v.id),["brz",ems]);
    assert.deepEqual(garageCatalog(catalog,titles).map(v=>v.id),["brz"]);
    assert.deepEqual(garageTrialCatalog(catalog,titles,false).map(v=>v.id),["brz"]);
    assert.deepEqual(garageTrialCatalog([{id:ems,access:"preview"}],titles,true),[]);
    assert.deepEqual(titles,["brz"]);
    const miata = "review-miata-mx5-mx5";
    const miataBase = "review-miata-mx5-base";
    assert.equal(garageTrialWorld(view,miataBase),main);
    assert.equal(garageTrialWorld({...view,regional_world_id:null},miataBase),undefined);
    assert.equal(garageTrialWorld({...view,main_world_id:29},miataBase),undefined);
    assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_garage_fleet:false}]},miataBase),undefined);
    assert.equal(garageTrialWorld(view,miata),main);
    assert.equal(garageTrialWorld({...view,regional_world_id:null},miata),undefined);
    assert.equal(garageTrialWorld({...view,main_world_id:29},miata),undefined);
    assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_garage_fleet:false}]},miata),undefined);
    const civic = "review-civic-ek9-spoon";
    assert.equal(garageTrialWorld(view,civic),main);
    assert.equal(garageTrialWorld({...view,regional_world_id:null},civic),undefined);
    assert.equal(garageTrialWorld({...view,main_world_id:29},civic),undefined);
    assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_garage_fleet:false}]},civic),undefined);
    const wrx = "review-wrx-sti-sti";
    assert.equal(garageTrialWorld(view,wrx),main);
    assert.equal(garageTrialWorld({...view,regional_world_id:null},wrx),undefined);
    assert.equal(garageTrialWorld({...view,main_world_id:29},wrx),undefined);
    assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_garage_fleet:false}]},wrx),undefined);
    assert.equal(garageTrialWorld(view,"review-wrx-sti-spec-c"),undefined);
    await assert.rejects(launchGarageFleet("review-wrx-sti-spec-c",()=>true),/unavailable/);
    const pickup = "review-tacoma-single-cab";
    assert.equal(garageTrialWorld({...view,regional_world_id:null},pickup),undefined);
    assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_garage_fleet:false}]},pickup),undefined);
    assert.equal(garageTrialWorld({...view,main_world_id:29},pickup),undefined);
    await assert.rejects(launchGarageFleet("review-strand-rescue-08",()=>true),/unavailable/);
    await assert.rejects(launchGarageFleet("review-w09-wrecker",()=>true),/unavailable/);
    assert.equal(garageTrialWorld({...view,main_world_id:29},"stage-city-bus"),undefined);
    assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,regional_garage_fleet:false}]},"stage-city-bus"),undefined);
    const baja = "review-tacoma-baja";
    assert.equal(garageTrialWorld(view,baja),main);
    assert.equal(garageTrialWorld({...view,main_world_id:29},baja),undefined);
    assert.equal(garageTrialWorld({...view,regional_world_id:null},baja),undefined);
    for (const mismatch of [{regional_garage_fleet:undefined,regional_baja_trial:true,regional_work_fleet:true},{regional_garage_fleet:false},
      {map:"harbor_gate"},{mode:"sandbox"},{locked:true},{listed:false}]) {
      assert.equal(garageTrialWorld({...view,worlds:[marina,{...main,...mismatch}]},baja),undefined);
    }
    const { roadMetadata } = await load("vehicles/stagingTestVehicles");
    const civicPin = roadMetadata.get(civic);
    roadMetadata.set(civic,{...civicPin,sha256:"0".repeat(64)});
    try {
      assert.equal(garageTrialWorld(view,civic),undefined);
      await assert.rejects(launchGarageFleet(civic,()=>true),/unavailable/);
    } finally { roadMetadata.set(civic,civicPin); }
    const wrxPin = roadMetadata.get(wrx);
    const { registeredFleetTransfer, drivingTransfer } = await load("assets/fleetTransfer");
    assert.equal(registeredFleetTransfer(wrxPin,wrxPin.url)?.pin.url,"/models/staging-driving/wrx-sti-sti-lossless.bin");
    const decoder = globalThis.DecompressionStream;
    try {
      globalThis.DecompressionStream = undefined;
      assert.equal(drivingTransfer(wrxPin,wrxPin.url),undefined);
      assert.equal(garageTrialWorld(view,wrx),main);
    } finally { globalThis.DecompressionStream = decoder; }
    roadMetadata.set(wrx,{...wrxPin,sha256:"0".repeat(64)});
    try {
      assert.equal(garageTrialWorld(view,wrx),undefined);
      await assert.rejects(launchGarageFleet(wrx,()=>true),/unavailable/);
    } finally { roadMetadata.set(wrx,wrxPin); }
    const pin = roadMetadata.get(baja);
    roadMetadata.set(baja,{...pin,size:1});
    try {
      await assert.rejects(launchGarageFleet(baja,()=>true),/unavailable/);
    } finally { roadMetadata.set(baja,pin); }
    await assert.rejects(launchGarageFleet("review-unreleased-truck",()=>true),/unavailable/);
    globalThis.location = new URL("https://staging.avensky.com/?garage-safe");
    try {
      await assert.rejects(launchGarageFleet("stage-city-bus",()=>true),/WebGL/);
      await assert.rejects(launchGarageFleet(baja,()=>true),/WebGL/);
      await assert.rejects(launchGarageFleet(miata,()=>true),/WebGL/);
      await assert.rejects(launchGarageFleet(miataBase,()=>true),/WebGL/);
      await assert.rejects(launchGarageFleet(civic,()=>true),/WebGL/);
      await assert.rejects(launchGarageFleet(wrx,()=>true),/WebGL/);
      assert.equal(socket.sent.length,0);
    } finally { delete globalThis.location; }
    const selected = [pickup,baja,wrx,ems,"stage-supra-1998"];
    const tires = {...stockTires,compound:"mud",pressure:-1,width:1,sidewall:2};
    const dampers = {...ridePresets.Baja,rebound:-1};
    const vehicles = ["stage-city-bus","stage-supra-1998",pickup,baja,sheriffElectra,cityElectra,touringElectra,miata,miataBase,civic,wrx,ems,"stage-medium-truck"];
    for (const vehicle of vehicles) {
      const restore = selected.includes(vehicle) ? preserveRunningGear(vehicle) : null;
      try {
        if (restore) {
          saveRide(vehicle,dampers);
          saveTires(vehicle,tires);
        }
        worldState.setState({map:null});
        network.setState({room_id:marina.id});
        const launch = launchGarageFleet(vehicle,()=>true);
        const join = await nextRequest();
        assert.deepEqual([join.action,join.world_id],["world_join",main.id]);
        reply(join,{world_id:main.id,map:main.map,staging_marina:false,garage_departure:join.garage_departure});
        await nextTurn();
        assert.equal(socket.sent.at(-1),join);
        network.setState({room_id:main.id});
        worldState.getState().setMap({map_id:main.map});
        const request = await nextRequest();
        assert.deepEqual([request.action,request.vehicle,request.world_id,request.garage_departure],
          ["staging_fleet_select",vehicle,main.id,join.garage_departure]);
        assert.equal(request.garage_start,"home");
        for (const field of ["nitrous_bottle","runway_id","ride","stages","engine"]) assert.ok(!(field in request));
        if (selected.includes(vehicle)) assert.deepEqual(request.suspension, {...dampers,tire_setup:tires});
        else assert.ok(!("suspension" in request));
        const accepted = vehicle !== "stage-medium-truck";
        if (accepted) {
          reply(request,{world_id:main.id,vehicle,garage_origin:"family_garage"});
          await launch;
        } else {
          receiveSocialResult({request_id:request.request_id,ok:false,message:"Occupied"});
          await assert.rejects(launch,/Occupied/);
        }
        const finish = await nextRequest();
        assert.deepEqual([finish.action,finish.world_id,finish.entered],["garage_departure_finish",main.id,accepted]);
        reply(finish,{});
        assert.equal(loadouts.getState().defaultHero,"sierra");
      } finally {
        restore?.();
      }
      assert.deepEqual(fleetSuspension(vehicle),{},vehicle+" returns to its stock request");
    }
    const rejectedOrigins = [undefined,"palm", "logan_street"];
    for (const origin of rejectedOrigins) {
      const launch = launchGarageFleet(baja,()=>true);
      const join = await nextRequest();
      reply(join,{world_id:main.id,map:main.map,staging_marina:false,garage_departure:join.garage_departure});
      const request = await nextRequest();
      if (origin==="logan_street") network.setState({room_id:marina.id});
      reply(request,{world_id:main.id,vehicle:baja,garage_origin:origin});
      await assert.rejects(launch,/garage|world changed/);
      const finish = await nextRequest();
      assert.equal(finish.entered,false);
      reply(finish,{});
    }
    assert.deepEqual(warmed.splice(0),Array(vehicles.length+rejectedOrigins.length).fill(main.map));
    worldState.setState({map:null});
  });

  await t.test("Pickup equipment, Mexican GTR and Border Patrol parts travel under the owned base vehicle title without tune overrides", async t => {
    const {nextRequest} = start(t);
    const {launchGarageFleet,garageTrialWorld}=await load("game/social/launchGarageFleet");
    const main={...hub,id:14,map:"binational_practice",regional_garage_fleet:true};
    const view={...social.getState().view,worlds:[main],main_world_id:main.id,regional_world_id:main.id};
    social.setState({view});
    const reply=(request,data)=>receiveSocialResult({request_id:request.request_id,ok:true,data});
    for (const vehicle of ["review-tacoma-single-cab","review-cars3-ford-f-150-raptor","review-f450-platinum","review-cars3-2021-ram-1500-trx","review-colorado-z71","review-silverado-centennial","review-f150-raptor-crew","review-lightbody-85","review-valley-32","review-tactical-44","review-s730-2016","review-vito-ambulance","review-shvan-92"]) {
      assert.equal(garageTrialWorld(view,vehicle),main);
      assert.equal(garageTrialWorld({...view,regional_world_id:null},vehicle),undefined);
      assert.equal(garageTrialWorld({...view,worlds:[{...main,regional_garage_fleet:false}]},vehicle),undefined);
      worldState.setState({map:null});
      network.setState({room_id:hub.id});
      const launch=launchGarageFleet(vehicle,()=>true);
      const join=await nextRequest();
      assert.deepEqual([join.action,join.world_id],["world_join",main.id]);
      reply(join,{world_id:main.id,map:main.map,staging_marina:false,garage_departure:join.garage_departure});
      network.setState({room_id:main.id});
      worldState.getState().setMap({map_id:main.map});
      const request=await nextRequest();
      assert.deepEqual([request.action,request.vehicle,request.world_id,request.garage_departure],
        ["staging_fleet_select",vehicle,main.id,join.garage_departure]);
      assert.equal(request.garage_start,"home");
      for (const field of ["engine","turbos","nitrous_bottle","suspension","street_parts"]) assert.ok(!(field in request));
      reply(request,{world_id:main.id,vehicle,garage_origin:"family_garage"});
      await launch;
      const finish=await nextRequest();
      assert.deepEqual([finish.action,finish.world_id,finish.entered],["garage_departure_finish",main.id,true]);
      reply(finish,{});
      assert.deepEqual(warmed.splice(0),[main.map]);
    }
    worldState.setState({map:null});
  });

  await t.test("Supra trial launches carry the current mount after installation and removal", async t => {
    const {nextRequest} = start(t);
    const {launchGarageFleet} = await load("game/social/launchGarageFleet");
    const {setCabinLayout} = await load("game/heroes/cabinLayout");
    const vehicle = "stage-supra-1998";
    const marina = {id:29, map:"harbor_loop", staging_marina:true};
    social.setState({view:{...social.getState().view, worlds:[marina], current_world_id:marina.id}});
    const reply = (request,data)=>receiveSocialResult({request_id:request.request_id,ok:true,data});
    for(const installed of [true,false]){
      setCabinLayout(vehicle,installed?"bottle":"empty");
      const launch = launchGarageFleet(vehicle,()=>true);
      const join = await nextRequest();
      assert.equal(join.action,"world_join");
      reply(join,{world_id:marina.id,map:marina.map,staging_marina:true,garage_departure:null});
      const request = await nextRequest();
      assert.deepEqual([request.action,request.vehicle,request.nitrous_bottle],["staging_fleet_select",vehicle,installed]);
      reply(request,{world_id:marina.id,vehicle});
      await launch;
    }
  });

  await t.test("a declined fleet launch releases only a new marina seat and a retry uses a fresh ticket", async t => {
    const {nextRequest, socket} = start(t);
    const {launchGarageFleet} = await load("game/social/launchGarageFleet");
    const marina = {id:29, map:"harbor_loop", staging_marina:true};
    const view = social.getState().view;
    // Include a stale membership hint: only the server decides whether this attempt owns the slot.
    social.setState({view:{...view, worlds:[marina], current_world_id:marina.id}});
    ui.getState().setScreen("heroes", "vehicle");
    const craft = "hornet-quadcopter";
    const reply = (request, data) => receiveSocialResult({request_id:request.request_id, ok:true, data});
    const joinReply = (request, provisioned) => reply(request, {world_id:marina.id, map:marina.map,
      staging_marina:true, garage_departure:provisioned ? request.garage_departure : null});
    const first = launchGarageFleet(craft, () => true);
    const join = await nextRequest();
    assert.equal(join.action, "world_join");
    joinReply(join, true);
    const select = await nextRequest();
    assert.equal(Object.hasOwn(select,"nitrous_bottle"),false);
    assert.deepEqual([select.action, select.vehicle], ["staging_fleet_select", craft]);
    receiveSocialResult({request_id:select.request_id, ok:false, message:"Launch area occupied"});
    await assert.rejects(first, /Launch area occupied/);
    const release = await nextRequest();
    assert.deepEqual([release.action, release.world_id, release.garage_departure, release.entered],
      ["garage_departure_finish", marina.id, join.garage_departure, false]);
    assert.equal(ui.getState().screen, "heroes");

    const retry = launchGarageFleet(craft, () => true);
    const fresh = await nextRequest();
    assert.notEqual(fresh.garage_departure, join.garage_departure);
    // Delayed cleanup may fail after the next attempt starts; the launch keeps its own result.
    receiveSocialResult({request_id:release.request_id, ok:false, message:"Stale departure"});
    joinReply(fresh, true);
    reply(await nextRequest(), {world_id:marina.id, vehicle:craft});
    await retry;
    const commit = await nextRequest();
    assert.deepEqual([commit.action, commit.garage_departure, commit.entered],
      ["garage_departure_finish", fresh.garage_departure, true]);
    reply(commit, {released:false});
    assert.equal(ui.getState().screen, "sandbox");

    // No ticket for an already-permanent slot, even when the client thinks it is outside.
    social.setState({view:{...view, worlds:[marina], current_world_id:null}});
    const permanent = launchGarageFleet(craft, () => true);
    joinReply(await nextRequest(), false);
    const denied = await nextRequest();
    receiveSocialResult({request_id:denied.request_id, ok:false, message:"Launch area occupied"});
    await assert.rejects(permanent, /Launch area occupied/);
    await nextTurn();
    assert.equal(socket.sent.at(-1).request_id, denied.request_id);
    assert.ok(socket.sent.every(request => request.action !== "world_leave"));
  });

  await t.test("a verified spawn switches from garage to game in one transition and preserves the loaner's owner preference", async t => {
    const { drive, nextRequest, socket, transitions, entryCameras } = start(t, { favorite: "louisiana" });
    const finished = drive();
    const join = await nextRequest();
    assert.equal(join.action, "world_join");
    assert.equal(join.world_id, hub.id);
    assert.equal(socket.sent.length, 1);
    assert.equal(ui.getState().screen, "main");
    receiveSocialResult({ request_id: join.request_id, ok: true, data: admission });
    assert.deepEqual(await nextRequest(), { type: "spawn_request", map: hub.map, vehicle: "brz", mode: "sandbox" });
    assert.equal(selection.getState().getSelectedMap().id, hub.map);
    assert.equal(alpha.getState().hero, "brz");
    const ready = validSpawn("brz");
    for (const mismatch of [{ map: staleMap }, { player_id: "other-driver" }, { vehicle: "sierra" }, { map: undefined }, { player_id: undefined }]) {
      socket.receive({ ...ready, ...mismatch });
      await nextTurn();
      assert.equal(ui.getState().screen, "main", `unexpected spawn acknowledgement ${JSON.stringify(mismatch)}`);
    }
    socket.receive(ready);
    await finished;
    assert.deepEqual(transitions, ["sandbox"]);
    assert.deepEqual(entryCameras, ["FIRST_PERSON"], "the player camera is selected before exposing gameplay");
    assert.equal(loadouts.getState().defaultHero, "louisiana");
  });

  await t.test("manual Drive retains the garage chase shot until the first driver-seat world frame", async t => {
    const { nextRequest, socket, entryCameras } = start(t, { favorite: "brz" });
    t.after(() => parking.getState().completeDeparture());
    parking.getState().start();
    assert.equal(socket.sent.length, 0);
    const finished = parking.getState().depart("brz");
    const join = await nextRequest();
    receiveSocialResult({ request_id: join.request_id, ok: true, data: admission });
    await nextRequest();
    assert.equal(parking.getState().committingDeparture, false);
    socket.receive(validSpawn("brz"));
    await finished;
    assert.equal(ui.getState().screen, "sandbox");
    assert.equal(parking.getState().cameraView, "chase", "the retained garage shot stays independent of gameplay");
    assert.deepEqual(entryCameras, ["FIRST_PERSON"]);
    assert.equal(game.getState().camera, "FIRST_PERSON");
    assert.equal(parking.getState().committingDeparture, true);
    assert.deepEqual(parking.getState().departureTarget, {
      worldId: hub.id, map: hub.map, playerId, vehicle: "brz", ownerId: "account", careerId: "driver",
    });
    parking.getState().completeDeparture();
    assert.equal(parking.getState().committingDeparture, false);
    assert.equal(parking.getState().departureTarget, null);
    assert.equal(parking.getState().driving, false);
  });

  await t.test("Enter World warms only the admitted room during boarding, waits for the rear bumper and retains the shot until gameplay paints", async t => {
    const { nextRequest, socket, transitions, entryCameras } = start(t);
    ui.getState().setActiveMenuIndex(0);
    ui.getState().activateActiveMenuSelection();
    const join = await nextRequest();
    assert.equal(parking.getState().departurePhase, "boarding");
    ui.getState().activateActiveMenuSelection();
    receiveSocialResult({ request_id:join.request_id, ok:true, data:{...admission, garage_departure:join.garage_departure} });
    network.setState({ room_id:hub.id+1 });
    worldState.getState().setMap({map_id:hub.map});
    await nextTurn();
    assert.deepEqual(warmed, []);
    network.setState({ room_id:hub.id });
    worldState.getState().setMap({map_id:staleMap});
    await nextTurn();
    assert.deepEqual(warmed, []);
    worldState.getState().setMap({map_id:hub.map});
    await nextTurn();
    assert.deepEqual(warmed, [hub.map]);
    assert.equal(socket.sent.length, 1);
    parking.getState().finishBoarding();
    assert.equal(parking.getState().departurePhase, "rolling");
    parking.getState().reachApron();
    const spawn = await nextRequest();
    assert.equal(spawn.vehicle, "sierra");
    assert.equal(spawn.garage_departure, join.garage_departure);
    assert.deepEqual(parking.getState().departureTarget, {
      worldId: hub.id, map: hub.map, playerId, vehicle: "sierra", ownerId: "account", careerId: "driver",
    });
    parking.getState().cancelDeparture();
    assert.equal(parking.getState().departurePhase, "outside", "pending spawn owns this final shot");
    socket.receive(validSpawn(spawn.vehicle));
    await nextTurn();
    assert.deepEqual(transitions, ["sandbox"]);
    assert.deepEqual(entryCameras, ["FIRST_PERSON"]);
    assert.equal(parking.getState().committingDeparture,true);
    assert.equal(game.getState().camera, "FIRST_PERSON");
    assert.equal(render.getState().harborArrival, true);
    parking.getState().completeDeparture(); // first frame of the matching gameplay world
    assert.equal(parking.getState().departurePhase,null);
    const committed = await nextRequest();
    assert.deepEqual([committed.action,committed.garage_departure,committed.entered], ["garage_departure_finish",join.garage_departure,true]);
    receiveSocialResult({request_id:committed.request_id,ok:true});
    assert.equal(socket.sent.length, 3);
  });

  for (const source of ["preference", "system"]) {
    await t.test(`reduced motion from the ${source} still enters the driver's seat`, async t => {
      const { nextRequest, socket, entryCameras } = start(t);
      const originalPreference = preferences.getState().reducedMotion;
      const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
      preferences.setState({ reducedMotion: source === "preference" });
      Object.defineProperty(globalThis, "window", { configurable: true, value: {
        matchMedia: query => ({ matches: source === "system" && query === "(prefers-reduced-motion: reduce)" }),
      } });
      t.after(() => {
        preferences.setState({ reducedMotion: originalPreference });
        if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
        else delete globalThis.window;
      });
      network.setState({ room_id: hub.id });
      worldState.getState().setMap({ map_id: hub.map });
      const finished = driveIntoOpenWorld("sierra", () => true, {
        signal: new AbortController().signal, outside: Promise.resolve(), commit() {},
      });
      const join = await nextRequest();
      receiveSocialResult({ request_id: join.request_id, ok: true, data: { ...admission, garage_departure: join.garage_departure } });
      const spawn = await nextRequest();
      assert.equal(game.getState().camera, "GALLERY", "admission alone does not expose a driving camera");
      socket.receive(validSpawn(spawn.vehicle));
      await finished;
      assert.deepEqual(entryCameras, ["FIRST_PERSON"]);
      assert.equal(preferences.getState().reducedMotion, source === "preference", "camera selection preserves the accessibility preference");
      const committed = await nextRequest();
      receiveSocialResult({ request_id: committed.request_id, ok: true });
    });
  }

  await t.test("a room replacement while boarding cannot spawn the car in the new room", async t => {
    const { socket, transitions, nextRequest } = start(t, {alreadyInHub:true});
    network.setState({room_id:hub.id});
    worldState.getState().setMap({map_id:hub.map});
    const restored = new Promise(resolve => {
      const stop = ui.subscribe(s => {
        if (s.mainWorldError) { stop(); resolve(s.mainWorldError); }
      });
    });
    const previous = warmed.length;
    ui.getState().setActiveMenuIndex(0);
    ui.getState().activateActiveMenuSelection();
    const join = await nextRequest();
    receiveSocialResult({request_id:join.request_id,ok:true,data:{...admission,garage_departure:null}});
    for (let i = 0; i < 1000 && warmed.length === previous; i++) await nextTurn();
    assert.equal(warmed.length, previous + 1);
    network.setState({room_id:900});
    parking.getState().finishBoarding();
    parking.getState().reachApron();
    assert.match(await restored,/Harbor session changed/);
    assert.deepEqual(socket.sent.map(p => p.action), ["world_join"]);
    assert.deepEqual(transitions,[]);
  });

  await t.test("cancelling boarding returns immediately and discards a late admission", async t => {
    const { nextRequest, socket, transitions } = start(t);
    ui.getState().setActiveMenuIndex(0);
    ui.getState().activateActiveMenuSelection();
    const join = await nextRequest();
    parking.getState().cancelDeparture();
    await nextTurn();
    assert.equal(ui.getState().mainWorldJoining,false);
    assert.equal(parking.getState().departurePhase,null);
    const cancel = await nextRequest();
    assert.deepEqual([cancel.action,cancel.garage_departure,cancel.entered], ["garage_departure_finish",join.garage_departure,false]);
    ui.getState().activateActiveMenuSelection();
    const retry = await nextRequest();
    assert.notEqual(retry.garage_departure, join.garage_departure);
    receiveSocialResult({ request_id:join.request_id, ok:true, data:{...admission,garage_departure:join.garage_departure} });
    receiveSocialResult({ request_id:cancel.request_id, ok:true, data:{released:true} });
    receiveSocialResult({ request_id:retry.request_id, ok:false, message:"The Harbor is full." });
    await nextTurn();
    assert.equal(socket.sent.length,3);
    assert.deepEqual(transitions,[]);
  });

  await t.test("a rejected cinematic spawn releases the provisionally admitted seat", async t => {
    const { nextRequest, socket, transitions } = start(t);
    network.setState({room_id:hub.id});
    worldState.getState().setMap({map_id:hub.map});
    ui.getState().activateActiveMenuSelection();
    const join = await nextRequest();
    receiveSocialResult({request_id:join.request_id,ok:true,data:{...admission,garage_departure:join.garage_departure}});
    parking.getState().finishBoarding();
    parking.getState().reachApron();
    const spawn = await nextRequest();
    assert.equal(spawn.garage_departure,join.garage_departure);
    socket.receive({type:"spawn_error",map:hub.map,message:"The spawn lane is busy."});
    const cancel = await nextRequest();
    assert.deepEqual([cancel.action,cancel.entered,cancel.garage_departure],["garage_departure_finish",false,join.garage_departure]);
    receiveSocialResult({request_id:cancel.request_id,ok:true,data:{released:true}});
    await nextTurn();
    assert.match(ui.getState().mainWorldError,/spawn lane/);
    assert.deepEqual(transitions,[]);
  });

  for (const alreadyInHub of [false, true]) await t.test(`a destination code failure ${alreadyInHub ? "preserves an existing seat" : "releases only its provisional seat"}`, async t => {
    const { nextRequest, socket, transitions } = start(t, { alreadyInHub });
    worldState.setState({ map: null });
    network.setState({ room_id: hub.id });
    failPreload("Failed to fetch dynamically imported module: /assets/WorldContents-old12345.js");
    ui.getState().setActiveMenuIndex(0);
    ui.getState().activateActiveMenuSelection();
    const join = await nextRequest();
    receiveSocialResult({ request_id: join.request_id, ok: true,
      data: { ...admission, garage_departure: alreadyInHub ? null : join.garage_departure } });
    await nextTurn();
    worldState.getState().setMap({ map_id: hub.map });
    if (!alreadyInHub) {
      const cancel = await nextRequest();
      assert.deepEqual([cancel.action, cancel.garage_departure, cancel.entered], ["garage_departure_finish", join.garage_departure, false]);
      receiveSocialResult({ request_id: cancel.request_id, ok: true, data: { released: true } });
    }
    for (let i = 0; i < 500 && ui.getState().mainWorldJoining; i++) await nextTurn();
    assert.equal(ui.getState().mainWorldJoining, false);
    assert.equal(ui.getState().mainWorldReloadRequired, true);
    assert.match(ui.getState().mainWorldError, /Reload the game/);
    assert.equal(socket.sent.length, alreadyInHub ? 1 : 2);
    assert.equal(socket.sent.some(packet => packet.type === "spawn_request"), false);
    assert.equal(parking.getState().departurePhase, null);
    assert.equal(loadouts.getState().defaultHero, "sierra");
    assert.equal(social.getState().view.profile.active_character_id, "driver");
    assert.deepEqual(transitions, []);
  });

  await t.test("wrong-world and rejected admissions cannot send a spawn request", async t => {
    const { drive, nextRequest, socket, transitions } = start(t);
    for (const reply of [{ ok: true, data: { ...admission, world_id: 8 } },
      { ok: true, data: { ...admission, map: staleMap } }, { ok: false, message: "The Harbor is full." }]) {
      const rejected = assert.rejects(drive(), reply.ok ? /different world/i : /Harbor is full/i);
      const join = await nextRequest();
      assert.equal(join.action, "world_join");
      receiveSocialResult({ request_id: join.request_id, ...reply });
      await rejected;
    }
    assert.equal(socket.sent.length, 3);
    assert.deepEqual(transitions, []);
  });

  await t.test("cancelling during admission or after sending the spawn request keeps the garage visible", async t => {
    const { drive, nextRequest, socket, transitions } = start(t);
    let current = true;
    const first = drive(() => current);
    let join = await nextRequest();
    current = false;
    receiveSocialResult({ request_id: join.request_id, ok: true, data: admission });
    await first;
    assert.equal(socket.sent.length, 1);
    current = true;
    const second = drive(() => current);
    join = await nextRequest();
    receiveSocialResult({ request_id: join.request_id, ok: true, data: admission });
    const spawn = await nextRequest();
    assert.equal(spawn.type, "spawn_request");
    assert.equal(spawn.vehicle, "sierra");
    current = false;
    socket.receive(validSpawn(spawn.vehicle));
    await second;
    assert.deepEqual(transitions, []);
    assert.equal(loadouts.getState().defaultHero, "sierra");
  });

  await t.test("a driver already admitted can retry a rejected spawn with their own vehicle", async t => {
    const { drive, nextRequest, socket, transitions } = start(t, { alreadyInHub: true });
    const rejected = assert.rejects(drive(), /outside the playable map/);
    const first = await nextRequest();
    assert.deepEqual(first, { type: "spawn_request", map: hub.map, vehicle: "sierra", mode: "sandbox" });
    socket.receive({ type: "spawn_error", map: hub.map, message: "outside the playable map" });
    await rejected;
    assert.deepEqual(transitions, []);
    const retry = drive();
    assert.deepEqual(await nextRequest(), first);
    socket.receive(validSpawn("sierra"));
    await retry;
    assert.deepEqual(transitions, ["sandbox"]);
  });

  await t.test("software staging falls back before the garage loads without changing hardware or other origins", async t => {
    const { garageContextAvailable } = await load("game/preview/garageBudget");
    t.after(() => { delete globalThis.location; });
    const canvas = name => ({ getContext: () => ({
      isContextLost: () => false, getExtension: () => null, getParameter: () => name,
    }) });
    const software = canvas("ANGLE (Google, Vulkan SwiftShader Device)");
    globalThis.location = new URL("https://example.org/");
    assert.equal(garageContextAvailable(software), true);
    globalThis.location = new URL("https://staging.avensky.com/");
    assert.equal(garageContextAvailable(software), false);
    assert.equal(garageContextAvailable(canvas("AMD Radeon")), true);
    assert.equal(garageContextAvailable(canvas("WebGL")), true);
    location.search = "?garage-3d";
    assert.equal(garageContextAvailable(software), true);
    assert.equal(garageContextAvailable({ getContext: () => null }), false);
  });

  await t.test("a renderer lost during boarding releases the ticket and retries from the Garage with a temporary BRZ", async t => {
    const { socket, nextRequest, transitions } = start(t, { favorite: "sierra" });
    const regional = { ...hub, id: 14, map: "binational_practice" };
    social.setState({ view: { ...social.getState().view, worlds: [regional],
      regional_world_id: regional.id, main_world_id: regional.id } });
    network.setState({ room_id: regional.id });
    worldState.getState().setMap({ map_id: regional.map });
    globalThis.location = new URL("https://staging.avensky.com/");
    globalThis.window = new EventTarget();
    let unavailable = false;
    globalThis.document = { querySelector: selector =>
      unavailable && selector.includes("data-garage-unavailable") ? {} : null };
    t.after(() => {
      parking.getState().completeDeparture();
      delete globalThis.location; delete globalThis.window; delete globalThis.document;
    });
    const accept = join => receiveSocialResult({ request_id: join.request_id, ok: true,
      data: { world_id: regional.id, map: regional.map, garage_departure: join.garage_departure } });
    assert.equal(garageParkingVehicle("sierra").heroId, "sierra");
    ui.getState().activateActiveMenuSelection();
    const first = await nextRequest();
    accept(first);
    await nextTurn();
    window.dispatchEvent(new Event("avensky:garage-ready"));
    await nextTurn();
    assert.equal(socket.sent.length, 1);
    unavailable = true;
    window.dispatchEvent(new Event("avensky:garage-ready"));
    const cancel = await nextRequest();
    assert.deepEqual([cancel.action, cancel.entered, cancel.garage_departure],
      ["garage_departure_finish", false, first.garage_departure]);
    receiveSocialResult({ request_id: cancel.request_id, ok: true, data: { released: true } });
    await nextTurn();
    assert.match(ui.getState().mainWorldError, /overhead view/);
    assert.equal(garageParkingVehicle("sierra").loaner, true);
    assert.deepEqual(transitions, []);
    ui.getState().activateActiveMenuSelection();
    const second = await nextRequest();
    assert.notEqual(second.garage_departure, first.garage_departure);
    accept(second);
    const spawn = await nextRequest();
    assert.equal(spawn.vehicle, "brz");
    assert.equal(spawn.garage_departure, second.garage_departure);
    assert.equal(spawn.staging_grid, undefined);
    assert.equal(spawn.garage_start, "home");
    assert.equal(parking.getState().departureTarget.roadView, true);
    assert.equal(parking.getState().departureTarget.origin, undefined);
    socket.receive({ ...validSpawn("brz"), map: regional.map, newly_spawned: true, garage_origin: "family_garage" });
    const committed = await nextRequest();
    assert.equal(parking.getState().departureTarget.origin, "family_garage");
    assert.equal(committed.entered, true);
    receiveSocialResult({ request_id: committed.request_id, ok: true });
    assert.deepEqual(transitions, ["sandbox"]);
    assert.equal(loadouts.getState().defaultHero, "sierra");
    unavailable = false;
    assert.equal(garageParkingVehicle("sierra").heroId, "sierra");
  });

  await t.test("private staging can explicitly skip a slow WebGL garage and still requires regional BRZ admission", async t => {
    const { socket, nextRequest, transitions } = start(t, { favorite: "brz" });
    const { stagingRoadViewRequested } = await load("game/preview/garageBudget");
    const { mountGarage } = await vite.ssrLoadModule("/src/game/preview/LiveGarage.tsx");
    t.after(() => { delete globalThis.location; delete globalThis.document; delete globalThis.window; });
    globalThis.location = new URL("https://example.org/?garage-safe");
    assert.equal(stagingRoadViewRequested(), false);
    globalThis.location = new URL("https://staging.avensky.com/");
    assert.equal(stagingRoadViewRequested(), false);
    location.search = "?garage-safe";
    globalThis.window = Object.assign(new EventTarget(), { navigator: {}, WebGL2RenderingContext: class {}, AbortController });
    const documentElement = Object.assign(new EventTarget(), { dataset: {} });
    globalThis.document = Object.assign(new EventTarget(), { documentElement, querySelector: () => null });
    const host = { dataset: {} };
    mountGarage(host);
    assert.equal(host.dataset.garageUnavailable, "");
    assert.equal(host.dataset.garageReady, "true");
    delete globalThis.window;
    delete globalThis.document;

    let target;
    const enter = hero => driveIntoOpenWorld(hero, () => true, {
      signal: new AbortController().signal, outside: new Promise(() => {}), commit: value => { target = value; },
    });
    await assert.rejects(enter("brz"), /regional main world/);
    const regional = { ...hub, id: 14, map: "binational_practice" };
    social.setState({ view: { ...social.getState().view, worlds: [hub, regional],
      regional_world_id: regional.id, main_world_id: regional.id } });
    await assert.rejects(enter("sierra"), /Choose the BRZ/);
    assert.equal(socket.sent.length, 0);
    worldState.setState({ map: null });
    const timers = [], nativeTimer = setTimeout, warmedBefore = warmed.length;
    t.mock.method(globalThis, "setTimeout", (fn, ms, ...args) => {
      timers.push(ms);
      return nativeTimer(fn, ms, ...args);
    });
    const { trailPackage, commitGear } = await load("game/heroes/buildRecipe");
    const { buildFor, saveBuild } = await load("net/rideSetup");
    const original = buildFor("brz");
    const restore = preserveRunningGear("brz");
    const bundle = trailPackage("brz", {coast_base:"frs"}, "baja");
    try {
      assert.ok(commitGear("brz", bundle.gear, []));
      const finished = enter("brz");
      const join = await nextRequest();
      assert.equal(join.world_id, regional.id);
      assert.equal(timers.filter(ms => ms === 30_000).length, 1, "world admission has its own deadline");
      receiveSocialResult({ request_id: join.request_id, ok: true,
        data: { world_id: regional.id, map: regional.map, garage_departure: join.garage_departure } });
      await nextTurn();
      assert.equal(timers.filter(ms => ms === 30_000).length, 2, "the snapshot gets its own deadline after admission");
      assert.equal(socket.sent.length, 1, "wait for the admitted map");
      network.setState({ room_id: regional.id });
      worldState.getState().setMap({ map_id: regional.map });
      const spawn = await nextRequest();
      assert.equal(timers.filter(ms => ms === 30_000).length, 3, "regional spawn confirmation gets its own deadline");
      assert.equal(spawn.garage_departure, join.garage_departure);
      assert.equal(spawn.vehicle, "brz");
      assert.equal(target.roadView, true);
      assert.deepEqual(spawn.ride.tire_setup, { compound:"all-terrain", front:0, rear:0 });
      assert.equal(spawn.ride.height, 2);
      assert.equal(spawn.ride.compression, 1);
      assert.equal(spawn.garage_start, "home");
      assert.deepEqual(transitions, []);
      socket.receive({ ...validSpawn("brz"), map: regional.map, newly_spawned: false, garage_origin: "family_garage" });
      await finished;
      assert.equal(target.origin, undefined, "resuming a live car must not announce a new garage start");
      assert.equal(warmed.length, warmedBefore);
      assert.deepEqual(transitions, ["sandbox"]);
      const committed = await nextRequest();
      assert.equal(committed.entered, true);
      assert.equal(timers.at(-1), 12000, "the subsequent social request retains its normal deadline");
      receiveSocialResult({ request_id: committed.request_id, ok: true });
    } finally {
      restore();
      saveBuild("brz",original);
    }
  });

  await t.test("installed garage continues on foot in one room without a preview drive or client coordinates", async t => {
    const {socket,nextRequest,transitions}=start(t,{favorite:"brz"});
    const regional={...hub,id:14,map:"binational_practice",regional_garage_fleet:true,physical_garage:true,walkable:true};
    social.setState({view:{...social.getState().view,worlds:[regional],regional_world_id:14,main_world_id:14,
      world_resume:{world_id:14,world_map:regional.map,district_id:"world",kind:"street",revision:2,
        position:[4,1,9],yaw:0,garage_id:null,trip:{vehicle:"brz",copy:1,parked:[1,2,3,4]}}}});
    globalThis.location=new URL("https://staging.avensky.com/");
    t.after(()=>{ delete globalThis.location; parking.getState().completeDeparture(); });
    parking.getState().start();
    assert.equal(parking.getState().driving,false);
    ui.getState().setActiveMenuIndex(0);
    ui.getState().activateActiveMenuSelection({continueTrip:true});
    assert.equal(parking.getState().departurePhase,"arriving");
    ui.getState().activateActiveMenuSelection();
    const join=await nextRequest();
    assert.equal(join.action,"world_join");
    assert.equal(join.world_id,regional.id);
    receiveSocialResult({request_id:join.request_id,ok:true,data:{
      world_id:regional.id,map:regional.map,garage_departure:join.garage_departure}});
    network.setState({room_id:regional.id});
    worldState.getState().setMap({map_id:regional.map});
    const spawn=await nextRequest();
    assert.equal(spawn.garage_start,"continue");
    assert.equal(spawn.garage_departure,join.garage_departure);
    for(const key of ["position","parked","yaw","world_resume","staging_grid"])assert.equal(spawn[key],undefined);
    socket.receive({...validSpawn("brz"),map:regional.map,newly_spawned:true,garage_origin:"last_location",walking:true});
    const finish=await nextRequest();
    assert.equal(finish.entered,true);
    assert.equal(parking.getState().departureTarget.walking,true);
    receiveSocialResult({request_id:finish.request_id,ok:true});
    assert.deepEqual(transitions,["sandbox"]);
    assert.equal(socket.sent.filter(packet=>packet.action==="world_join").length,1);
  });

  await t.test("a saved fleet vehicle uses the same admission and walking reveal as a hero", async t => {
    const {nextRequest,transitions}=start(t,{favorite:"brz"});
    const room={...hub,id:14,map:"binational_practice",regional_garage_fleet:true,physical_garage:true,walkable:true};
    const vehicle="stage-supra-1998";
    const view={...social.getState().view,worlds:[room],regional_world_id:room.id,main_world_id:room.id};
    const point={world_id:room.id,world_map:room.map,district_id:"world",kind:"street",revision:4,
      position:[6,1,10],yaw:.3,garage_id:null,trip:{vehicle,copy:1,parked:[4,1,15,0]}};
    social.setState({view:{...view,world_resume:point}});
    const {enterGarageWorld}=await load("game/preview/driveGarageHero");
    t.after(()=>parking.getState().completeDeparture());
    enterGarageWorld({continueTrip:true});
    assert.equal(parking.getState().departurePhase,"arriving");
    const join=await nextRequest();
    const reply=(request,data)=>receiveSocialResult({request_id:request.request_id,ok:true,data});
    assert.equal(join.action,"world_join");
    reply(join,{world_id:room.id,map:room.map,staging_marina:false,garage_departure:join.garage_departure});
    network.setState({room_id:room.id});
    worldState.getState().setMap({map_id:room.map});
    const request=await nextRequest();
    assert.deepEqual([request.action,request.garage_start,request.vehicle,request.garage_departure],
      ["staging_fleet_select","continue",vehicle,join.garage_departure]);
    reply(request,{world_id:room.id,vehicle,walking:true,garage_origin:"last_location"});
    const finish=await nextRequest();
    assert.equal(finish.entered,true);
    reply(finish,{});
    assert.deepEqual(transitions,["sandbox"]);
    assert.equal(parking.getState().departureTarget.walking,true);
    assert.equal(parking.getState().departureTarget.vehicle,vehicle);
    assert.equal(loadouts.getState().defaultHero,"brz");
    social.getState().acknowledgeCharacter({...view.profile,active_character_id:"another",progression:{cosmetics_revision:5}});
    assert.equal(social.getState().view.world_resume,null);
    social.getState().acknowledgeCharacter({...view.profile,progression:{cosmetics_revision:4}},point);
    assert.equal(social.getState().view.world_resume,null,"stale character replies cannot donate their position");
  });

  await t.test("manual regional shutter waits for its confirmed map and releases only its own failed lease", async t => {
    const {socket,nextRequest,transitions}=start(t,{favorite:"brz"});
    const regional={...hub,id:14,map:"binational_practice",regional_garage_fleet:true};
    social.setState({view:{...social.getState().view,worlds:[regional],
      regional_world_id:regional.id,main_world_id:regional.id}});
    globalThis.location=new URL("https://staging.avensky.com/");
    t.after(()=>{delete globalThis.location; parking.getState().leave();});
    network.setState({room_id:hub.id});
    worldState.getState().setMap({map_id:hub.map});
    const ready=[];
    const first=driveIntoOpenWorld("brz",()=>true,undefined,target=>ready.push(target));
    const join=await nextRequest();
    assert.equal(join.action,"world_join");
    assert.equal(join.world_id,regional.id);
    assert.ok(join.garage_departure);
    receiveSocialResult({request_id:join.request_id,ok:true,data:{
      world_id:regional.id,map:regional.map,garage_departure:join.garage_departure}});
    await nextTurn();
    assert.equal(socket.sent.length,1,"join ACK is not a map or a spawn");
    network.setState({room_id:regional.id+1});
    worldState.getState().setMap({map_id:regional.map});
    await nextTurn();
    assert.equal(socket.sent.length,1,"a matching map in a different room cannot spawn");
    network.setState({room_id:regional.id});
    worldState.getState().setMap({map_id:regional.map});
    const spawn=await nextRequest();
    assert.equal(spawn.vehicle,"brz");
    assert.equal(spawn.garage_departure,join.garage_departure);
    assert.equal(spawn.garage_start,"home");
    const rejected=assert.rejects(first,/blocked departure/);
    socket.receive({type:"spawn_error",map:regional.map,message:"blocked departure"});
    await rejected;
    const finish=await nextRequest();
    assert.deepEqual([finish.action,finish.garage_departure,finish.entered],
      ["garage_departure_finish",join.garage_departure,false]);
    receiveSocialResult({request_id:finish.request_id,ok:true});
    assert.deepEqual(transitions,[]);
    assert.deepEqual(ready,[]);
  });

  await t.test("Drive Out stays with the boarded copy when a selection receipt arrives late", async t => {
    const { placeOrder } = await load("game/heroes/garageOrders");
    const { garageCopyNumber } = await load("net/garageCopyContext");
    const regional = { ...hub, id: 14, map: "binational_practice" };
    globalThis.location = new URL("https://staging.avensky.com/");
    t.after(() => { delete globalThis.location; });

    for (const phase of ["before shutter", "during join", "after spawn", "explicit Enter World", "other vehicle"]) {
      await t.test(phase, async t => {
        const cinematic = phase === "explicit Enter World";
        const other = phase === "other vehicle";
        const favorite = cinematic ? "brz" : "supra";
        const { socket, nextRequest, transitions } = start(t, { favorite });
        t.after(() => { parking.getState().completeDeparture(); parking.getState().leave(); });
        const collection = active => ({ counts: { supra: 2, brz: 2 }, active, finishes: {}, veyrite: 0 });
        const titles = ["supra", "brz"];
        const slot = "copy-" + phase;
        social.setState({ registeredProfile: true, view: {
          ...social.getState().view, worlds: [regional], regional_world_id: regional.id, main_world_id: regional.id,
          profile: { id: "account", active_character_id: slot, progression: {
            default_hero: favorite, garage_vehicles: titles, garage_revision: 0, cosmetics_revision: 0,
            garage_collection: collection({ supra: 2 }),
          } },
        } });
        network.setState({ room_id: regional.id });
        worldState.getState().setMap({ map_id: regional.map });
        saveRide("supra", ridePresets.Rally);
        social.getState().acknowledgeProgression("account", p => ({ ...p, garage_collection: collection({}) }));
        saveRide("supra", ridePresets.Circuit);
        assert.equal(garageCopyNumber("supra"), 1);

        // Queue a real select and delay only its successful server reply.
        const vehicle = other ? "brz" : "supra";
        const order = { kind: "select", vehicle, number: 2, avb: 0, veyrite: 0, revision: 0, cosmetics: 0 };
        const selected = placeOrder("account", slot, order);
        const request = await nextRequest();
        assert.equal(request.action, "garage_order");
        async function confirmSelection() {
          receiveSocialResult({ request_id: request.request_id, ok: true, data: {
            order, character_slot_id: slot, garage_revision: 1, cosmetics_revision: 1, cash: 0,
            garage_collection: collection({ [vehicle]: 2 }), garage_vehicles: titles, garage_suspension: {}, hero_loadouts: {},
          } });
          assert.equal(await selected, true);
          assert.equal(garageCopyNumber(vehicle), 2);
          assert.deepEqual(rideFor("supra"), other ? ridePresets.Circuit : ridePresets.Rally);
        }

        if (!cinematic) parking.getState().start();
        if (phase === "before shutter") await confirmSelection();
        const finished = cinematic
          ? parking.getState().startDeparture("supra", () => ui.getState().screen === "main")
          : parking.getState().depart("supra");
        if (phase === "before shutter") {
          await nextTurn();
          assert.equal(socket.sent.length, 1, "the stale driver must not request admission");
          await finished;
        } else {
          const join = await nextRequest();
          assert.equal(join.action, "world_join");
          assert.ok(join.garage_departure);
          if (phase === "during join") await confirmSelection();
          receiveSocialResult({ request_id: join.request_id, ok: true, data: {
            world_id: regional.id, map: regional.map, garage_departure: join.garage_departure,
          } });
          if (cinematic) {
            parking.getState().finishBoarding();
            parking.getState().reachApron();
          }
          if (phase !== "during join") {
            const spawn = await nextRequest();
            assert.equal(spawn.vehicle, "supra");
            assert.equal(spawn.ride.spring, ridePresets.Circuit.spring);
            await confirmSelection();
            socket.receive({ ...validSpawn("supra"), map: regional.map, newly_spawned: true, garage_origin: "family_garage" });
          }
          const finish = await nextRequest();
          assert.deepEqual([finish.action, finish.garage_departure, finish.entered],
            ["garage_departure_finish", join.garage_departure, other]);
          receiveSocialResult({ request_id: finish.request_id, ok: true });
          await finished;
        }
        assert.deepEqual(transitions, other ? ["sandbox"] : []);
        assert.equal(parking.getState().committingDeparture, other);
        if (!other) {
          assert.equal(parking.getState().driving, false);
          assert.equal(parking.getState().departurePhase, null);
          assert.equal(parking.getState().departureTarget, null);
        }
      });
    }
  });

  await t.test("the normal regional home accepts the saved setup on each of the 14 road heroes",async t=>{
    const {socket,nextRequest}=start(t);
    const {HEROES}=await load("store/alpha/alphaStore");
    const {canDriveGarageHero}=await load("game/preview/driveGarageHero");
    globalThis.location=new URL("https://staging.avensky.com/");
    t.after(()=>{delete globalThis.location;});
    const regional={...hub,id:14,map:"binational_practice"};
    const view={...social.getState().view,worlds:[regional],current_world_id:regional.id,
      regional_world_id:regional.id,main_world_id:regional.id};
    social.setState({view});
    network.setState({room_id:regional.id});
    worldState.getState().setMap({map_id:regional.map});
    const road=HEROES.filter(h=>canDriveGarageHero(h.id,view));
    assert.equal(road.length,14);
    for (const {id,vehicle} of road) {
      assert.equal(garageParkingVehicle(id).model,vehicle);
      const tires={...stockTires,compound:"rain",pressure:1,width:2,sidewall:-1};
      const ride={...ridePresets.Rally,rebound:0};
      const restore=preserveRunningGear(vehicle);
      try{
        saveTires(vehicle,tires);
        saveRide(vehicle,ride);
        const finished=driveIntoOpenWorld(id,()=>true);
        const spawn=await nextRequest();
        assert.equal(spawn.vehicle,vehicle);
        assert.equal(spawn.garage_start,"home");
        assert.equal(spawn.garage_departure,undefined);
        assert.deepEqual(spawn.ride.tire_setup,tires);
        assert.equal(spawn.ride.spring,-2);
        assert.equal(spawn.ride.rebound,0);
        socket.receive({...validSpawn(vehicle),map:regional.map,newly_spawned:true,garage_origin:"family_garage"});
        assert.equal(await finished,true);
      } finally {
        restore();
      }
    }
  });
});
