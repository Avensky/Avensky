import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h, useState } from "react";
import { createServer } from "vite";

test("Named builds copy individual parts or a full off-road setup across cars without buying hardware", async t => {
  const { window } = new JSDOM("<main></main>", { url:"http://localhost/", pretendToBeVisual:true });
  const original = new Map();
  let server, root;
  try {
    const globals = { window, IS_REACT_ACT_ENVIRONMENT:true };
    for (const key of ["document","navigator","HTMLElement","HTMLSelectElement","Event","CustomEvent",
      "localStorage","requestAnimationFrame","cancelAnimationFrame"]) globals[key] = window[key];
    for (const [key, value] of Object.entries(globals)) {
      original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { value, writable:true, configurable:true });
    }
    const { createRoot } = await import("react-dom/client");
    window.HTMLElement.prototype.scrollIntoView = () => {};
    server = await createServer({ appType:"custom", logLevel:"error", cacheDir:"node_modules/.vite-recipe-kit",
      define:{ __STAGING_ASSET_RELEASE__:JSON.stringify({ id:"fixture", paths:{} }) },
      optimizeDeps:{ noDiscovery:true, include:[] }, server:{ middlewareMode:true, hmr:false, ws:false, watch:null } });
    const load = path => server.ssrLoadModule("/src/" + path);
    const { VehicleAppearance } = await load("game/heroes/VehicleAppearance.tsx");
    const { normalizeHeroAppearance:normalize } = await load("vehicles/cosmetics/heroLoadouts.ts");
    const { useSocialStore } = await load("store/social/socialStore.ts");
    const { saveBuild, buildFor, saveTires, ridePresets } = await load("net/rideSetup.ts");
    const { setGarageCopyContext } = await load("net/garageCopyContext.ts");
    const { suspensionSettings } = await load("net/suspensionKits.ts");
    const { suspensionView } = await load("game/preview/suspensionPreview.ts");
    const { initialWheels, editWheels } = await load("game/heroes/wheelStudio.ts");
    const { installedGear, commitGear, recipePieces } = await load("game/heroes/buildRecipe.ts");
    const vehicle = "camaro", profile = "alice", slot = "one", tint = "light-smoke";
    const progression = { garage_suspension:{}, credits:0, owned:["factory"] };
    useSocialStore.setState({view:{ profile:{ id:profile, active_character_id:slot, progression },
      alpha:{ skins:[] }, worlds:[] }});
    const key = "avensky.builds.1."+JSON.stringify([profile,slot,vehicle]);
    localStorage.setItem(key, JSON.stringify([{name:"Legacy",appearance:{body:"#931d29"},tint}]));
    const originalLook = normalize({body:"#ce1818",spoiler:"track",frontBumper:"sport"},vehicle);
    const wheelsBefore = editWheels(editWheels(initialWheels(vehicle),"front",{tread:"rain",rim:"mesh"}),"rear",{tread:"sport"});
    const secondLook = normalize({body:"#f6f6f6",rearBumper:"sport",wheels:wheelsBefore},vehicle);
    const garage = { 1:originalLook, 2:secondLook };
    const gear = () => installedGear(vehicle);
    const stages = () => buildFor(vehicle).stages;
    const select = number => setGarageCopyContext(profile,slot,{[vehicle]:number});
    const get = selector => document.querySelector(selector);
    const apply = ".look-commit [role=button]:last-child";
    const discard = ".look-commit [role=button]:first-child";
    const layer = async id => {
      const active=get("[data-kit-back]")?.dataset.kitBack;
      if (active===id) return;
      if (active) {
        await click("[data-look-back]");
        assert.equal(document.activeElement.dataset.kitLayer,active);
      }
      if (id) await click('[data-kit-layer="'+id+'"]');
    };
    const piece = id => click('[data-recipe-piece="'+id+'"]');
    let preview;
    function Workshop({copy, model = vehicle}) {
      const [draft,tryLook] = useState(null);
      const [appearance,save] = useState(garage[copy]);
      preview = draft ?? appearance;
      return h(VehicleAppearance,{ vehicle:model,profile,glass:tint,draft,tryLook,appearance,
        apply:look=>{garage[copy]=look;save(look);},canSave:true,navigation:null,
        skins:[{id:"factory"}],presets:[],onStagesChange:value=>saveBuild(model,{stages:value}) });
    }
    root = createRoot(get("main"));
    const click = selector => act(async () => {
      const button = get(selector);
      assert.ok(button && !button.disabled && button.getAttribute("aria-disabled") !== "true" && !button.closest("[hidden]"),
        "Expected an active button for " + selector);
      button.click();
    });
    const open = async copy => {
      await act(async()=>root.render(h(Workshop,{key:copy,copy})));
      await click('[data-look="kits"]');
    };
    select(1);
    saveBuild(vehicle,{stages:{tires:3,suspension:2,engine:1}});
    await open(1);
    const originalGear = gear();
    await layer('trail');
    const fullSet = kit => '[data-trail-package="'+kit+'"]';
    const equipment = kit => '[data-trail-kit="'+kit+'"]';
    for (const kit of ["baja","rally"]) {
      for (const part of ["rally","baja","factory"]) {
        await click(fullSet(kit));
        assert.equal(get(equipment(kit)).getAttribute("aria-pressed"),"false");
        await click(equipment(part));
        assert.equal(get(equipment(part)).getAttribute("aria-pressed"),"true");
        assert.equal(get(fullSet(kit)).getAttribute("aria-pressed"),"false");
        assert.equal(get("[data-pending-gear]")?.textContent,undefined,kit+" → "+part+" equipment left a pending setup");
        assert.deepEqual(suspensionView(vehicle).road,originalGear.suspension.ride);
        assert.deepEqual(preview,{...originalLook,trailKit:part});
        assert.deepEqual(gear(),originalGear);
        if (part!=="factory") await click(discard);
      }
    }
    await click('[data-trail-package="baja"]');
    assert.equal(preview.trailKit,"baja");
    assert.equal(preview.wheels.front.tread,"mud");
    assert.match(get("[data-pending-gear]").textContent,/Baja.*all-terrain tires/);
    assert.deepEqual(suspensionView(vehicle).road,ridePresets.Baja);
    assert.deepEqual(gear(),originalGear);
    await layer("presets");
    assert.equal(preview.trailKit,"baja");
    const input = get('[aria-label="Preset name"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(input,"Dust");
      input.dispatchEvent(new Event("input",{bubbles:true}));
    });
    await click("[data-save-preset]");
    await click(discard);
    assert.deepEqual(gear(),originalGear);
    assert.deepEqual(suspensionView(vehicle).road,originalGear.suspension.ride);
    assert.deepEqual(preview,originalLook);
    await act(async()=>{
      select(2);
      saveTires(vehicle,{compound:"rain",front:-1,rear:-2});
      saveBuild(vehicle,{stages:{tires:1,suspension:0,engine:3},gearbox:"sport"});
    });
    await open(2);
    await layer("presets");
    const before = gear();
    await layer("trail");
    await click(fullSet("baja"));
    await layer("presets");
    await click('[data-preset-mix="Dust"]');
    await piece("rims");
    await piece("tires");
    await layer("trail");
    await click(equipment("rally"));
    assert.equal(preview.wheels.front.rim,initialWheels(vehicle).front.rim);
    assert.equal(preview.wheels.front.tread,"rain");
    assert.equal(preview.wheels.rear.tread,"sport");
    assert.deepEqual(suspensionView(vehicle).road,before.suspension.ride);
    assert.match(get("[data-pending-gear]").textContent,/all-terrain tires · Stage 3/);
    await click(discard);
    assert.deepEqual(preview,secondLook);
    await layer("presets");
    await click('[data-preset-mix="Dust"]');
    await piece("tires");
    assert.deepEqual(gear(),before);
    await click(discard);
    await piece("spoiler");
    await piece("suspension");
    assert.deepEqual(preview,{...secondLook,spoiler:"track"});
    await layer("trail");
    await click(fullSet("rally"));
    await click(fullSet("baja"));
    await click(equipment("rally"));
    assert.deepEqual(preview,{...secondLook,spoiler:"track",trailKit:"rally"});
    assert.deepEqual(suspensionView(vehicle).road,ridePresets.Baja,"keep the suspension explicitly mixed before the sets");
    assert.deepEqual(gear(),before);
    await click(apply);
    assert.deepEqual(garage[2],{...secondLook,spoiler:"track",trailKit:"rally"});
    assert.deepEqual(gear().suspension.ride,ridePresets.Baja);
    assert.deepEqual(gear().tires,before.tires);
    assert.deepEqual(stages(),{tires:1,suspension:2,engine:3});
    await layer("presets");
    await click('[data-load-preset="Dust"]');
    assert.equal(preview.frontBumper,"sport");
    assert.equal(preview.trailKit,"baja");
    await click(apply);
    assert.equal(garage[2].body,originalLook.body);
    assert.deepEqual(gear().tires,{setup:{compound:"all-terrain",front:0,rear:0},stage:3});
    assert.deepEqual(stages(),{tires:3,suspension:2,engine:3});
    assert.equal(buildFor(vehicle).gearbox,"sport");
    const full = gear();
    assert.match(get('[data-load-preset="Legacy"]').textContent,/Appearance only/);
    await click('[data-load-preset="Legacy"]');
    await click(apply);
    assert.equal(garage[2].body,"#931d29");
    assert.deepEqual(gear(),full);
    const air = {tires:before.tires,suspension:{setting:"aired",ride:suspensionSettings.aired.ride,stage:2}};
    assert.equal(commitGear(vehicle,air,[]),false);
    assert.equal(commitGear(vehicle,{...air,tires:{...air.tires,stage:9}},["air"]),false);
    assert.deepEqual(gear(),full,"a locked or malformed set cannot apply in part");
    await act(async()=>assert.equal(commitGear(vehicle,air,["air"]),true));
    assert.deepEqual(gear(),air);
    await act(async()=>select(1));
    assert.deepEqual(gear(),originalGear);
    assert.deepEqual(garage[1],originalLook);
    const ae = parts => normalize({ae86_parts:parts},"ae86");
    const pieces = recipePieces("ae86",ae({wing:"pandem",skirts:"pandem"}),ae({fogs:"mesa"}));
    assert.deepEqual(pieces.find(p=>p.id==="ae86-wing").patch,{ae86_parts:{wing:"pandem",fogs:"mesa"}});
    const withWheels = patch=>normalize({wheels:editWheels(initialWheels(vehicle),"both",patch)},vehicle);
    const wheels = recipePieces(vehicle,withWheels({rim:"mesh",tread:"mud"}),withWheels({rim:"wire",tread:"rain"}));
    assert.deepEqual(wheels.find(p=>p.id==="rims").patch.wheels,withWheels({rim:"mesh",tread:"rain"}).wheels);
    assert.deepEqual(wheels.find(p=>p.id==="rubber").patch.wheels,withWheels({rim:"wire",tread:"mud"}).wheels);

    assert.equal(get("[data-sierra-cab]"),null);
    const crew = normalize({body:"#083947",trailKit:"baja"},"sierra");
    garage[3] = crew;
    const originalTruckGear = installedGear("sierra");
    await act(async()=>root.render(h(Workshop,{key:"sierra",copy:3,model:"sierra"})));
    await click('[data-look="kits"]');
    await layer("cab");
    const single = '[data-sierra-cab="single-cab"]', factory = '[data-sierra-cab="factory"]';
    assert.equal(get(factory).getAttribute("aria-pressed"),"true");
    await click(single);
    assert.deepEqual(preview,{...crew,roofStyle:"single-cab"});
    await click(discard);
    assert.deepEqual(preview,crew);
    await click(single);
    await layer('trail');
    await click('[data-trail-kit="rally"]');
    await click(apply);
    assert.deepEqual(garage[3],{...crew,roofStyle:"single-cab",trailKit:"rally"});
    await layer('cab');
    await click(factory);
    await click(apply);
    assert.deepEqual(garage[3],{...crew,trailKit:"rally"});
    assert.deepEqual(installedGear("sierra"),originalTruckGear);

    // Equipment-only Apply preserves the installed setup, including a previously applied complete set.
    const brz = normalize({rimStyle:"wire",rimColor:"#223344"},"brz");
    garage[4] = brz;
    await act(async()=>{
      saveTires("brz",{compound:"rain",front:-1,rear:-2});
      root.render(h(Workshop,{key:"brz",copy:4,model:"brz"}));
    });
    const street = installedGear("brz");
    await click('[data-look="kits"]');
    await layer("trail");
    await click(fullSet("baja"));
    await click(equipment("rally"));
    await click(apply);
    assert.deepEqual(garage[4],{...brz,trailKit:"rally"});
    assert.deepEqual(installedGear("brz"),street);
    await click(fullSet("baja"));
    await click(apply);
    const fitted = installedGear("brz");
    assert.deepEqual(fitted.suspension.ride,ridePresets.Baja);
    assert.equal(fitted.tires.setup.compound,"all-terrain");
    await click(equipment("rally"));
    await click(apply);
    assert.equal(garage[4].wheels.front.tread,"mud");
    assert.deepEqual(installedGear("brz"),fitted);

    await t.test("Whole-car reset restores every cabin color and fitted upgrade only on the selected copy", async () => {
      const {ridePayload,saveRide} = await load("net/rideSetup.ts");
      const { useBrzCabinStudio, useVehicleStudioStore } = await load("game/heroes/vehicleStudioStore.ts");
      const { savedTune, commitTune } = await load("vehicles/tuning/store.ts");
      const { zero } = await load("vehicles/tuning/geometry.ts");
      const { drivetrainProfileFor } = await load("game/heroes/vehicleDrivetrainOptions.ts");
      const { useKits, customize } = await load("vehicles/nitrousInventory.ts");
      const tune={...zero,front:{...zero.front,offset:10},brakes:115,bias:51,surface:"Carbon"};
      const { useCabinLayout, setCabinLayout } = await load("game/heroes/cabinLayout.ts");
      const choose = number => setGarageCopyContext(profile,slot,{brz:number});
      const colors = () => useBrzCabinStudio.getState().colors;
      const { BRZ_CABIN_PARTS } = await load("game/preview/brzCabin.ts");
      const first = Object.fromEntries(BRZ_CABIN_PARTS.map(part=>[part.id,"#be1732"]));
      const recipesBefore=localStorage.getItem(key);
      const inventoryBefore=structuredClone(useSocialStore.getState().view.profile.progression);
      const second = {"seat-fabric":"#193d74","steering-trim":"#eddabe"};
      const restore = '[data-look="restore"]';
      const description = () => document.getElementById(get(apply).getAttribute("aria-describedby")).textContent;
      await act(async () => {
        for (const [copy, trim] of [[2,second],[1,first]]) {
          choose(copy);
          for (const [part, color] of Object.entries(trim)) useBrzCabinStudio.getState().setColor(part,color);
          setCabinLayout("brz",copy===1?"bottle":"empty");
          customize("brz",{color:"Jade",size:"Compact"});
          commitTune("brz",tune);
          useVehicleStudioStore.getState().setTransmission("brz","automatic");
          saveBuild("brz",{gearbox:"sport",induction:"twin",stages:{engine:2,turbo:1,nitrous:1,tires:2,suspension:1}});
          saveTires("brz",{compound:"rain",front:-1,rear:-2});
          saveRide("brz",ridePresets.Circuit);
        }
      });
      const bottles=structuredClone(useKits.getState().brz);
      const original = ridePayload("brz");
      assert.equal(original.ride.gearbox,"sport");
      assert.equal(original.ride.stages.engine,2);
      assert.ok(original.ride.nitrous_bottle);
      await layer(null);
      await click("[data-look-back]");
      await click(restore);
      assert.match(description(), /seat layout/);
      assert.match(description(), /car #1.*seat and steering wheel colors/i);
      assert.equal(get(apply).textContent,"Reset whole car");
      assert.ok(!get("[data-reset-cabin],[data-reset-except-colors]"));
      await click(discard);
      assert.equal(document.activeElement,get(restore));
      assert.equal(useCabinLayout.getState().brz,"bottle");
      assert.deepEqual(ridePayload("brz"),original);
      assert.deepEqual(savedTune("brz"),tune);
      assert.equal(useVehicleStudioStore.getState().transmissions.brz,"automatic");
      assert.deepEqual(colors(),first);

      await click(restore);
      await click(apply);
      assert.equal(document.activeElement,get(restore));
      assert.equal(garage[4].trailKit,"factory");
      assert.equal(useCabinLayout.getState().brz,"seat");
      assert.deepEqual(ridePayload("brz"),{});
      assert.deepEqual(buildFor("brz"),{gearbox:"stock",stages:{}});
      assert.deepEqual(colors(),{});
      assert.deepEqual(useBrzCabinStudio.getState().savedColors,{});
      assert.deepEqual(savedTune("brz"),zero);
      assert.equal(useVehicleStudioStore.getState().transmissions.brz,drivetrainProfileFor("brz").defaultTransmission);
      assert.deepEqual(useKits.getState().brz,bottles);
      assert.deepEqual(useSocialStore.getState().view.profile.progression,inventoryBefore);
      assert.equal(localStorage.getItem(key),recipesBefore);
      await act(async () => choose(2));
      assert.equal(useCabinLayout.getState().brz,"empty");
      assert.deepEqual(colors(),second);
      assert.deepEqual(savedTune("brz"),tune);
      assert.equal(useVehicleStudioStore.getState().transmissions.brz,"automatic");
      const other = ridePayload("brz");
      assert.equal(other.ride.gearbox,"sport");
      assert.equal(other.ride.stages.engine,2);
      await act(async () => choose(1));
      assert.deepEqual(ridePayload("brz"),{});
      assert.deepEqual(colors(),{});

      // A successful server response can arrive after another numbered
      // car has become active. Neither appearance nor setup may leak to it.
      const {HeroSaveQueue,takeConfirmedReset} = await load("game/heroes/HeroSaveQueue.ts");
      const {restoreFactoryEquipment} = await load("game/heroes/factoryReset.ts");
      const {garageCopyKey} = await load("net/garageCopyContext.ts");
      for (const remount of ["none","before receipt","after receipt"]) {
        const gate=Promise.withResolvers();
        const queue=new HeroSaveQueue(()=>gate.promise,()=>assert.fail("stale appearance ack"),()=>{},10000);
        try {
          await act(async()=>{
            choose(1);
            useBrzCabinStudio.getState().setColor("seat-fabric","#bf5322");
            setCabinLayout("brz","bottle");
            saveBuild("brz",{gearbox:"low",stages:{engine:2}});
            saveRide("brz",ridePresets.Circuit);
          });
          const key=garageCopyKey("brz","avensky.confirmed-reset.v1.brz");
          const finish=()=>restoreFactoryEquipment("brz",()=>{});
          queue.enqueue({hero:"brz",vehicle:"brz",copy:1,appearance:normalize({},"brz"),
            makeDefault:false,afterReset:finish});
          const pending=queue.flush();
          await act(async()=>choose(2));
          if(remount==="before receipt")queue.dispose();
          gate.resolve();
          assert.equal(await pending,false);
          assert.equal(window.sessionStorage.getItem(key),"all");
          assert.equal(takeConfirmedReset("brz"),undefined);
          assert.deepEqual(ridePayload("brz"),other);
          assert.deepEqual(colors(),second);
          if(remount==="after receipt")queue.dispose();
          await act(async()=>choose(1));
          if(remount!=="none") {
            const resume=await load("game/heroes/HeroSaveQueue.ts?newWorkshop");
            let stop;
            await act(async()=>{stop=resume.watchConfirmedReset("brz",finish);});
            stop();
            assert.equal(resume.takeConfirmedReset("brz"),undefined);
          }
          assert.equal(window.sessionStorage.getItem(key),null);
          assert.deepEqual(ridePayload("brz"),{});
          assert.deepEqual(colors(),{});
          await act(async()=>choose(2));
          assert.deepEqual(ridePayload("brz"),other);
          assert.deepEqual(colors(),second);
        } finally {queue.dispose();}
      }

      await act(async () => root.render(h(Workshop,{key:"camaro-restore",copy:1})));
      await click(restore);
      assert.doesNotMatch(description(), /steering wheel colors/i);
      await click(discard);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await server?.close();
    window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test("Sierra cab recipes and saves keep the chosen trail equipment and reject other chassis", async () => {
  const { heroAppearanceForSave:save, normalizeHeroAppearance:normalize } = await import("../src/vehicles/cosmetics/heroLoadouts.ts");
  const { recipePieces, trailPackage } = await import("../src/game/heroes/buildRecipe.ts");
  for (const trailKit of ["factory", "rally", "baja"]) {
    const crew = normalize({body:"#083947",trailKit}, "sierra");
    assert.equal(crew.roofStyle, "factory");
    const single = {...crew,roofStyle:"single-cab"};
    const wire = save(single,"sierra");
    assert.equal(wire.roofStyle,"single-cab");
    assert.deepEqual(normalize(wire,"sierra"),single);
    assert.equal(normalize(wire).roofStyle,"single-cab");
    const cab = recipePieces("sierra",single,crew).find(piece=>piece.id==="cab");
    assert.deepEqual(cab.patch,{roofStyle:"single-cab"});
    const restored = save({...single,roofStyle:"factory"},"sierra");
    assert.ok(!("roofStyle" in restored));
    assert.deepEqual(normalize(restored,"sierra"),crew);
    for (const id of ["camaro","brz","review-sierra-2500-hd-double-cab"]) {
      assert.ok(!("roofStyle" in save(single,id)));
    }
    for (const kit of ["rally","baja"]) assert.ok(!("roofStyle" in trailPackage("sierra",single,kit).look));
  }
  assert.equal(normalize({roofStyle:"solid"},"sierra").roofStyle,"factory");
  assert.equal(normalize({roofStyle:"solid"},"camaro").roofStyle,"solid");
});
