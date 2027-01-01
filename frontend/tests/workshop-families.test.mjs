import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import catalog from "../scripts/pending-fleet.json" with { type: "json" };
import trucks from "../scripts/staging-truck-previews.json" with { type: "json" };
import staging from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import miata from "../scripts/staging-miata-base.json" with { type: "json" };
import baja from "../scripts/staging-baja-detail.json" with { type: "json" };

const pandem = "review-trueno-ae86-pandem-v1", stock = "review-trueno-ae86-1985";
const project = "review-trueno-ae86-project-d";
const standard = "review-model-3-standard-source", realistic = "review-model-3-realistic-graphics";
const ae86 = ["ae86", stock, project, pandem];

test("the workshop keeps one card per family and selects the exact build", async t => {
  const { window } = new JSDOM("<main></main>", {
    url: "http://localhost/?vehicle-review=" + pandem, pretendToBeVisual: true,
  });
  const previous = new Map();
  let server, root;
  try {
    const globals = { window, IS_REACT_ACT_ENVIRONMENT: true };
    for (const key of ["document", "navigator", "HTMLElement", "HTMLSelectElement", "Event",
      "CustomEvent", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"]) globals[key] = window[key];
    for (const [key, value] of Object.entries(globals)) {
      previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    window.HTMLElement.prototype.scrollIntoView = () => {};
    const { createRoot } = await import("react-dom/client");
    const paths = Object.fromEntries([...catalog,...trucks,...baja,...miata].map(row => [row.url, true]));
    const supra = staging.find(row => row.id === "stage-supra-1998");
    paths[supra.url] = true;
    paths["/textures/vehicles/normalized-portraits.webp"] = true;
    paths["/textures/vehicles/workshop-trucks.webp"] = true;
    server = await createServer({
      appType: "custom", logLevel: "error", cacheDir: "node_modules/.vite-workshop-families",
      define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "workshop", paths }) },
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    });
    const load = path => server.ssrLoadModule("/src/" + path);
    const { useUIStore } = await load("store/menus/uiStore.ts");
    const { HEROES } = await load("store/alpha/alphaStore.ts");
    const { HeroWorkshop } = await load("game/heroes/HeroWorkshop.tsx");
    const { useVehicleBrowsePreview: preview } = await load("game/preview/vehicleBrowsePreviewStore.ts");
    const { entries, initialCatalogPosition, workshopBuilds, hasFleetTrial } = await load("game/heroes/workshopCatalog.ts");
    const { workshopResults } = await load("game/heroes/workshopGroups.ts");
    useUIStore.setState({ screen: "heroes", workshopEntry: "vehicle", overlay: null, isModeLoading: false });
    const get = selector => document.querySelector(selector);
    const options = () => [...document.querySelectorAll("[data-family-build]")].map(b=>b.dataset.familyBuild);
    const build = id => get('[data-family-build="'+id+'"]');
    const click = selector => act(async () => {
      const target = get(selector);
      assert.ok(target && !target.disabled, selector);
      target.click();
    });
    const openBuilds = async () => {
      const hero = get("[data-vehicle-customize]");
      if (hero) {
        await act(async()=>hero.click());
        await click('[data-look="kits"]');
        await click("[data-kit-layer=variants]");
      } else {
        await click("[data-vehicle-inspect][aria-pressed=false]");
        const summary = get(".family-builds").closest("details").querySelector("summary");
        await act(async()=>summary.click());
      }
      assert.ok(get('[data-family-build][aria-pressed=true]'));
      for (const card of document.querySelectorAll("[data-family-build], [data-tacoma-fit]")) {
        assert.ok(card.matches(".kit-grid .hero-portrait-card.vehicle-choice"));
        assert.ok(card.querySelector(".vehicle-choice-art :is(img,svg,.hero-portrait-art,.fleet-portrait)"));
      }
    };
    const choose = async id => {
      if (!build(id)) await openBuilds();
      await act(async()=>build(id).click());
    };
    const controller = detail => act(async () => {
      window.dispatchEvent(new CustomEvent("avenlab:panel-action", { detail }));
    });
    const check = async id => {
      assert.equal(get(".vehicle-build select"),null);
      assert.equal(get("[data-family-build]"),null,"no second build picker on the catalog");
      const card = get('[data-grid-item][aria-pressed="true"]');
      assert.ok(card && !card.disabled && !card.closest("[hidden]"), "visible selection for " + id);
      assert.ok(!get("[data-open-vehicle-actions], [data-actions-back]"), "no separate action layer");
      assert.ok(!get(".vehicle-browser [data-fleet-launch], .vehicle-browser [data-open-garage]"));
      assert.equal(get(".hero-workshop-actions [data-vehicle-favorite]").dataset.vehicleFavorite, id);
      if (id === "ae86") {
        assert.equal(card.dataset.hero, id);
        assert.equal(preview.getState().fleetVehicle, null);
        assert.equal(get("[data-fleet-launch]"), null);
      } else {
        assert.equal(card.dataset.fleetCraft, id);
        assert.equal(preview.getState().fleetVehicle.id, id);
        if (get("[data-open-garage]")) {
          assert.equal(get(".menu-frame-header [data-open-garage]").dataset.openGarage, id);
          assert.equal(get("[data-fleet-launch]"),null);
        } else assert.equal(get(".menu-frame-header [data-fleet-launch]").dataset.fleetLaunch, id);
      }
      assert.ok(!document.activeElement.matches("[data-fleet-launch],[data-open-garage]"), "preview leaves departure unfocused");
    };
    root = createRoot(get("main"));
    await t.test("grouping retains the hero, filtered trial, and separate chassis generations", async () => {
      const { groupFleet, fleetFamilyId } = await load("vehicles/fleetFamilies.ts");
      const cars = groupFleet(entries);
      const grouped = cars.map(item=>item.id);
      for (const [hero,build] of [["ae86",pandem],["logistics","review-land-cruiser-lc300-vxr"],
        ["mechanic","review-fortuner-sigma4"],["supra","review-gr-supra-a91-cf"]]) {
        assert.ok(grouped.includes(hero) && !grouped.includes(build));
        const active = groupFleet(entries,build);
        assert.equal(active.find(item=>fleetFamilyId(item.id)===hero).id,build);
        assert.equal(active.length,cars.length);
        assert.deepEqual(groupFleet([{id:build}]),[{id:build}]);
      }
      assert.notEqual(fleetFamilyId(pandem),fleetFamilyId("review-gr86-zn8-xeno-rz"));
      assert.notEqual(fleetFamilyId("review-supra-jza80-versus"),fleetFamilyId("review-gr-supra-lb-silhouette"));
      for (const [a,b] of [
        ["skyline34","stage-nissan-gt-r-black-edition"],
        ["review-wrangler-unlimited-rubicon-2013","review-wrangler-rubicon-4xe-2024"],
        ["review-corvette-grand-sport-1962","review-corvette-stingray-c8-2019"],
        ["review-camry-stock-car-nascar-2015","review-camry-xv70-hybrid"],
      ]) assert.notEqual(fleetFamilyId(a),fleetFamilyId(b));
      for (const id of ["review-tacoma-baja","review-tacoma-baja-sprint","review-tacoma-trd-pro-2024"]) {
        assert.equal(fleetFamilyId(id),"review-tacoma-single-cab");
      }
      const position = {...initialCatalogPosition(), access:"trial", query:"Trueno"};
      const filtered = workshopResults(entries,"all",position,"ae86");
      assert.equal(filtered.results.length,1);
      assert.equal(filtered.results[0].access,"trial");
      assert.equal(filtered.groups[0].count,1);
      assert.equal(filtered.accessModes[0].count,1);
    });

    await t.test("the Ninja and W09 retain each exact build on a single card, including Favorites", async () => {
      const { groupFleet, buildLabel, fleetFamilyLabel } = await load("vehicles/fleetFamilies.ts");
      for (const [head,other,title,version,access] of [
        ["review-kawasaki-ninja-zx-6r","review-kawasaki-ninja-cyberpunk","Kawasaki Ninja","Cyberpunk","trial"],
        ["review-w09-wrecker","review-w09-trx-recovery","W09 Recovery","TRX Recovery","preview"],
      ]) {
        const rows = workshopBuilds(other);
        assert.deepEqual(new Set(rows.map(row=>row.id)),new Set([head,other]));
        assert.ok(rows.every(row=>row.access===access && hasFleetTrial(row.id)===(access==="trial")));
        assert.equal(buildLabel(other),version);
        assert.equal(fleetFamilyLabel(other),title);
        for (const order of [rows,[...rows].reverse()]) assert.deepEqual(groupFleet(order).map(row=>row.id),[head]);
        const favorites = (active, saved, query="") => workshopResults(entries,"all",
          {...initialCatalogPosition(),favoritesOnly:true,query},active,saved).results.map(row=>row.id);
        assert.deepEqual(favorites(other,[head,other]),[other]);
        assert.deepEqual(favorites(head,[head,other],version),[other]);
        assert.deepEqual(favorites(head,[other]),[other]);
        assert.deepEqual(favorites(other,[head]),[head]);
        assert.deepEqual(workshopBuilds(head,rows.filter(row=>row.id===other)).map(row=>row.id),[other]);
      }
    });

    await t.test("the physical ID and career role select the same authorized SUV family", async () => {
      const { groupFleet, buildLabel, fleetFamilyId } = await load("vehicles/fleetFamilies.ts");
      for (const [role,vehicle,alternate] of [
        ["mechanic","fortuner","review-fortuner-sigma4"],
        ["logistics","landcruiser","review-land-cruiser-lc300-vxr"],
      ]) {
        assert.equal(fleetFamilyId(vehicle),role);
        assert.equal(buildLabel(vehicle),"Factory");
        assert.deepEqual(workshopBuilds(vehicle),workshopBuilds(role));
        const rows = [{id:alternate},{id:vehicle}];
        assert.deepEqual(groupFleet(rows),[rows[1]]);
        assert.deepEqual(groupFleet(rows,alternate),[rows[0]]);
        const favorites = workshopResults(entries,"all",
          {...initialCatalogPosition(),favoritesOnly:true},alternate,[vehicle]);
        assert.deepEqual(favorites.results.map(row=>row.id),[role]);
      }
    });

    await t.test("police searches find the two installed donor builds without duplicating the Fortuner family", async () => {
      const sedan = "review-camry-xv70-hybrid", suv = "review-fortuner-sigma4";
      const donors = entries.filter(row => [sedan, suv, "mechanic"].includes(row.id));
      const search = (query, group = "", rows = donors) => workshopResults(rows, "cars", {
        ...initialCatalogPosition(), mode: "Collection", query, group,
      }, "mechanic").results.map(row => row.id);
      assert.deepEqual(new Set(search("")), new Set(["mechanic", sedan]));
      assert.deepEqual(new Set(search("", "Emergency response")), new Set([sedan, suv]));
      assert.deepEqual(search("City patrol"), [sedan]);
      assert.deepEqual(search("police sedan"), [sedan]);
      assert.deepEqual(search("police SUV"), [suv]);
      assert.deepEqual(search("Patrol SUV", "Normalized fleet"), [suv]);
      assert.deepEqual(search("police", "", donors.filter(row => row.id !== suv)), [sedan]);
      const previews = donors.map(row => ({ ...row, access: "preview" }));
      assert.deepEqual(search("patrol", "", previews), []);
      assert.deepEqual(search("", "Emergency response", previews), []);
    });

    const sportFamilies = [
      {
        ids: ["review-gr86-zn8-xeno-rz", "review-gr86-zn8-xeno-wide", "review-gr86-zn8-pandem-v1"],
        name: "Toyota GR86", search: "Xeno widebody", match: "review-gr86-zn8-xeno-wide",
        headLabel: "Xeno RZ",
      },
      {
        ids: ["stage-supra-1998", "review-supra-jza80-bomex", "review-supra-jza80-versus", "review-supra-jza80-varis"],
        name: "Toyota Supra · JZA80", search: "Varis", match: "review-supra-jza80-varis",
        headLabel: "1998",
      },
      {
        ids: ["supra", "review-gr-supra-a91-cf", "review-gr-supra-lb-silhouette"],
        name: "Toyota GR Supra", search: "A91 CF", match: "review-gr-supra-a91-cf",
        headLabel: "Factory",
      },
      {
        ids: ["review-bmw-m3-e46-gtr-2005", "review-bmw-m3-e46-m2-motoring"],
        name: "Palomar R", search: "M2 Motoring", match: "review-bmw-m3-e46-m2-motoring",
        headLabel: "GTR",
      },
    ];
    await t.test("GR86, Palomar and both Supra generations keep independent builds through filters and favorites", async () => {
      const {groupFleet, fleetFamilyId, fleetFamilyLabel, buildLabel} = await load("vehicles/fleetFamilies.ts");
      const heads = sportFamilies.map(f => f.ids[0]);
      assert.equal(new Set([...heads.map(fleetFamilyId),fleetFamilyId("brz"),fleetFamilyId("ae86")]).size,heads.length + 2);
      for (const {ids,name,search,match,headLabel} of sportFamilies) {
        const [head,alternate] = ids;
        const rows = workshopBuilds(head);
        assert.deepEqual(rows.map(row=>row.id),ids);
        assert.equal(buildLabel(head),headLabel);
        assert.ok(rows.every(row=>fleetFamilyId(row.id)===head&&fleetFamilyLabel(row.id)===name));
        assert.deepEqual(workshopBuilds(alternate,[...rows].reverse()).map(row=>row.id),ids);
        assert.deepEqual(groupFleet([...rows].reverse()).map(row=>row.id),[head]);
        assert.deepEqual(groupFleet(rows.slice(1).reverse(),head).map(row=>row.id),[alternate]);
        assert.deepEqual(workshopBuilds(head,rows.slice(1).reverse()).map(row=>row.id),ids.slice(1));
        for (const id of ids) {
          assert.equal(groupFleet(rows,id)[0].id,id);
          assert.equal(groupFleet(rows.filter(row=>row.id===id))[0].access,rows.find(row=>row.id===id).access);
          assert.equal(workshopResults(rows,"cars",{...initialCatalogPosition(),favoritesOnly:true},head,[id]).results[0].id,id);
        }
        assert.deepEqual(workshopResults(rows,"cars",{...initialCatalogPosition(),query:search},head).results.map(row=>row.id),[match]);
        assert.deepEqual(workshopResults([...rows].reverse(),"cars",
          {...initialCatalogPosition(),favoritesOnly:true},head,ids.slice(1)).results.map(row=>row.id),[alternate]);
      }
      const all = entries.filter(row=>sportFamilies.some(f=>f.ids.includes(row.id)));
      assert.deepEqual(new Set(groupFleet(all).map(row=>row.id)),new Set(heads));
      assert.deepEqual(new Set(workshopResults(all,"cars",{...initialCatalogPosition(),query:"Supra"}).results.map(row=>row.id)),
        new Set(["stage-supra-1998","supra"]));
    });
    await t.test("included builds retain their order as they move into a character's garage", async () => {
      const { buildOffers } = await load("game/heroes/garageBuilds.ts");
      const { garageTrialCatalog } = await load("game/heroes/garageAccess.ts");
      const heads = sportFamilies.map(f => f.ids[0]);
      const before = entries.map(row => row.id);
      assert.deepEqual(buildOffers([]), []);
      for (const {ids} of sportFamilies) {
        const [head, ...siblings] = ids;
        const offered = titles => buildOffers(titles).filter(o => o.base === head).map(o => o.item.id);
        assert.deepEqual(offered(siblings), [], "a sibling cannot grant the base or other builds");
        // Exercise every subset of collected builds, including nonconsecutive variants.
        for (let mask = 0; mask < (1 << siblings.length); mask++) {
          const owned = siblings.filter((_, i) => mask & (1 << i));
          const titles = [...heads, ...owned].reverse();
          const available = offered(titles);
          const personal = garageTrialCatalog(entries, titles, false);
          assert.deepEqual(available, siblings.filter(id => !owned.includes(id)));
          assert.deepEqual(workshopBuilds(head, personal).map(item => item.id), [head, ...owned]);
          assert.ok(!personal.some(item => available.includes(item.id)));
        }
      }
      assert.deepEqual(entries.map(row => row.id), before, "browsing one family cannot reorder the catalog");
    });
    await t.test("neutral cards isolate copy edits and refresh on a model revision", async () => {
      const { portraitRevision, needsFamilyPhoto, sheetMatches } = await load("game/preview/familyPortrait.ts");
      const { usePatrolPortrait: store } = await load("game/preview/patrolPortraitStore.ts");
      const { roadMetadata } = await load("vehicles/stagingTestVehicles.ts");
      const { useTrialPortraitKey } = await load("vehicles/cosmetics/useTrialPaint.ts");
      const { VehiclePortrait } = await load("game/heroes/VehicleLayers.tsx");
      const id="review-gr86-zn8-xeno-rz", row=roadMetadata.get(id);
      const item=entries.find(e=>e.id===id);
      const revision=portraitRevision(id);
      const state=store.getState();
      let key;
      function Pictures() {
        key=useTrialPortraitKey(id);
        return h("div",null,h("div",{id:"personal"},h(VehiclePortrait,{item})),
          h("div",{id:"neutral"},h(VehiclePortrait,{item,family:true})));
      }
      const show=()=>act(async()=>root.render(h(Pictures)));
      try {
        await show();
        const first=key;
        assert.equal(sheetMatches(id),true);
        assert.equal(needsFamilyPhoto(id,row.url),false);
        assert.match(get("#neutral img").src,/normalized-portraits\.webp$/);
        await act(async()=>store.setState({keys:{[id]:first},fleet:{[id]:"/personal.webp"}}));
        assert.match(get("#personal img").src,/personal\.webp$/);
        assert.doesNotMatch(get("#neutral img").src,/personal/);
        await act(async()=>get("#neutral img").dispatchEvent(new window.Event("error")));
        assert.ok(get("#neutral svg"));
        assert.ok(needsFamilyPhoto(id,row.url));
        assert.equal(needsFamilyPhoto(id,"/unrelated.glb"),false);
        await act(async()=>store.setState({family:{[id]:{revision,src:"/clean.webp"}}}));
        assert.match(get("#neutral img").src,/clean\.webp$/);
        assert.match(get("#personal img").src,/personal\.webp$/);
        roadMetadata.set(id,{...row,sha256:"a".repeat(64)});
        await show();
        assert.notEqual(key,first);
        assert.notEqual(portraitRevision(id),revision);
        assert.equal(sheetMatches(id),false);
        assert.equal(get("#neutral img"),null);
        assert.equal(get("#personal img"),null);
        const renamed=roadMetadata.get("review-supra-jza80-bomex");
        assert.ok(needsFamilyPhoto(renamed.id,renamed.url));
        const w09=["review-w09-wrecker","review-w09-trx-recovery"];
        assert.notEqual(portraitRevision(w09[0]),portraitRevision(w09[1]));
        for(const name of w09){
          const truck=trucks.find(e=>e.id===name);
          assert.ok(sheetMatches(name));
          assert.ok(portraitRevision(name).includes(truck.sha256));
          assert.equal(needsFamilyPhoto(name,truck.url),false);
        }
      } finally {
        roadMetadata.set(id,row);
        await act(async()=>{root.render(null);store.setState(state,true);});
      }
    });
    await t.test("sports family cards switch their exact registered builds without crossing generations", async () => {
      for (const {ids} of sportFamilies) {
        const head=ids[0], hero=head==="supra";
        await act(async()=>root.render(null));
        window.history.replaceState({}, "", hero?"/":"/?vehicle-review="+head);
        await act(async()=>root.render(h(HeroWorkshop,{key:head,reviewHero:hero?head:HEROES[0].id,reviewTrial:hero?undefined:head})));
        for (const id of [...ids.slice(1),head]) {
          await openBuilds();
          assert.deepEqual(options(),ids);
          await choose(id);
          if(id==="supra"){
            assert.ok(get('[data-hero="supra"][aria-pressed="true"]'));
            assert.equal(preview.getState().fleetVehicle,null);
            assert.equal(get(".hero-workshop-actions [data-vehicle-favorite]").dataset.vehicleFavorite,id);
          } else await check(id);
        }
      }
      await act(async()=>root.render(null));
      window.history.replaceState({}, "", "/?vehicle-review="+pandem);
    });

    await t.test("a direct Pandem review can inspect, change builds by controller and return to the hero", async () => {
      const reviewTrial = new URLSearchParams(window.location.search).get("vehicle-review");
      const position = initialCatalogPosition(reviewTrial);
      const { results } = workshopResults(entries, "all", position, reviewTrial);
      assert.deepEqual(results.filter(row => ae86.includes(row.id)).map(row => row.id), [pandem]);
      assert.equal(results[position.anchor].id, pandem);
      await act(async () => root.render(h(HeroWorkshop, { key: "review", reviewHero: HEROES[0].id, reviewTrial })));
      await check(pandem);
      await act(async () => get('[data-fleet-craft][aria-pressed="true"]').click());
      assert.ok(get("[data-vehicle-picker][data-inspecting]"));
      assert.ok(get(".fleet-customizer"));
      assert.equal(get(".inspection-views"),null);
      await click("[data-vehicle-inspect][aria-pressed=true]");
      await check(pandem);
      await openBuilds();
      assert.deepEqual(new Set(options()),new Set(ae86));
      await choose(stock);
      await check(stock);
      await openBuilds();
      build(stock).focus();
      const adjacent = options()[(options().indexOf(stock)^1)];
      await controller("right");
      assert.equal(document.activeElement.dataset.familyBuild,adjacent);
      await controller("left");
      assert.equal(document.activeElement.dataset.familyBuild,stock);
      await choose("ae86");
      await check("ae86");
      await choose(project);
      await check(project);
    });

    await t.test("Sierra variants keep their own tab, selection and access after a round trip", async () => {
      const hd = "review-sierra-2500-hd-double-cab";
      await act(async () => root.render(null));
      await act(async () => root.render(h(HeroWorkshop, { key: "sierra", reviewHero: "sierra" })));
      const tab = id => get("#hero-workshop-role-tab-" + id);
      await act(async () => tab("cars").click());
      assert.ok(get('[data-hero=sierra][aria-pressed=true]'));
      await choose(hd);
      assert.equal(tab("trucks").getAttribute("aria-selected"), "true");
      await check(hd);
      await choose("sierra");
      assert.equal(tab("cars").getAttribute("aria-selected"), "true");
      assert.ok(get('[data-hero=sierra][aria-pressed=true]'));
      assert.equal(preview.getState().fleetVehicle, null);
      await act(async () => root.render(null));
    });

    await t.test("Tacoma fits both Baja rigs without leaving the single cab or resetting the camera", async () => {
      const single = "review-tacoma-single-cab", sprint = "review-tacoma-baja-sprint", trophy = "review-tacoma-baja";
      const fit = id => '[data-tacoma-fit="'+id+'"]';
      window.history.replaceState({}, "", "/?vehicle-review="+single);
      await act(async () => root.render(h(HeroWorkshop, { key:"pickup", reviewHero:HEROES[0].id, reviewTrial:single })));
      await click("[data-vehicle-inspect][aria-pressed=false]");
      const section = get(fit(single)).closest("details");
      assert.equal(section.querySelector("summary").textContent,"Body kits");
      if (!section.open) await act(async () => section.querySelector("summary").click());
      assert.deepEqual(new Set(options()), new Set(["review-tacoma-trd-pro-2024","review-strand-rescue-08"]));
      const {settleFleetPreview} = await load("game/preview/vehicleBrowsePreviewStore.ts");
      const {trophyFit} = await load("vehicles/tacomaBaja.ts");
      const reset = preview.getState().resetView;
      for (const id of [sprint,trophy,single]) {
        assert.equal(build(id),null);
        await click(fit(id));
        assert.equal(get(fit(id)).getAttribute("aria-pressed"),"true");
        assert.ok(section.isConnected && section.open);
        assert.equal(preview.getState().fleetVehicle.id,id);
        assert.equal(preview.getState().resetView,reset);
        assert.equal(preview.getState().inspecting,true);
        assert.equal(get("[data-vehicle-favorite]").dataset.vehicleFavorite,single);
        assert.equal(get("[data-open-garage]").dataset.openGarage,id);
        const model = preview.getState().fleetVehicle;
        const name = "Toyota Tacoma · Baja No. 27";
        await act(async()=>settleFleetPreview(model,"ready",id===trophy ?
          {name,length:trophyFit.dimensions[2]} : undefined));
        const header = get('[aria-label="Selected vehicle"]');
        assert.equal(header.querySelector("h2").textContent===name,id===trophy);
        assert.ok(header.textContent.includes((id===single ? "17.5" : "17.9")+" ft long"));
        assert.equal(get("[data-fleet-launch]"),null);
      }
      await act(async () => root.render(null));
    });

    await t.test("Tacoma targets the fitted chassis for Drive Out and Place in bay but keeps the same favorite", async () => {
      const single = "review-tacoma-single-cab", sprint = "review-tacoma-baja-sprint", trophy = "review-tacoma-baja";
      window.history.replaceState({}, "", "/?garage-vehicle="+single);
      const { useSocialStore } = await load("store/social/socialStore.ts");
      const { useHeroLoadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
      const world = {id:21,map:"binational_practice",listed:true,regional_garage_fleet:true};
      await act(async () => {
        useSocialStore.setState({registeredProfile:true,view:{full_garage:true,
          profile:{id:"pickup",active_character_id:"one",progression:{owned:[]}},
          worlds:[world], main_world_id:world.id, regional_world_id:world.id, alpha:{skins:[]},
        }});
        useHeroLoadouts.getState().adopt("pickup","brz",{});
        root.render(h(HeroWorkshop,{key:"pickup-drive"}));
      });
      await click("[data-vehicle-inspect][aria-pressed=false]");
      const section = get("[data-tacoma-fit]").closest("details");
      if (!section.open) await act(async () => section.querySelector("summary").click());
      const {placeInBay,currentGarageVehicle,projectedVehicle,useGarageProjection,eligibleProjection} = await load("game/preview/garageProjection.ts");
      assert.equal(projectedVehicle(),null,"a disconnected preview never places a truck");
      await act(async()=>{assert.ok(placeInBay(single,preview.getState().fleetVehicle));});
      for (const id of [trophy,sprint,single]) {
        await click('[data-tacoma-fit="'+id+'"]');
        assert.equal(currentGarageVehicle().heroId,id);
        assert.equal(projectedVehicle().craft,preview.getState().fleetVehicle);
        const drive = get("[data-fleet-launch]");
        assert.ok(!drive.disabled);
        assert.equal(drive.dataset.fleetLaunch,id);
        assert.equal(get("[data-project-vehicle]").dataset.projectVehicle,id);
        assert.equal(get("[data-vehicle-favorite]").dataset.vehicleFavorite,single);
      }
      const {vehicleEntry} = await load("game/heroes/workshopCatalog.ts");
      const rescue = "review-strand-rescue-08";
      await act(async()=>{assert.ok(placeInBay(rescue,vehicleEntry(rescue).craft));});
      const untouched = projectedVehicle();
      await click('[data-tacoma-fit="'+sprint+'"]');
      assert.equal(projectedVehicle(),untouched,"fitting a Tacoma cannot replace another parked vehicle");
      await act(async()=>{assert.ok(placeInBay(sprint,vehicleEntry(sprint).craft));});
      const staff = useSocialStore.getState().view;
      const career = (titles,fitted={}) => ({view:{...staff,full_garage:false,
        profile:{...staff.profile,progression:{...staff.profile.progression,garage_vehicles:titles,
          garage_collection:{active:{},counts:{},finishes:{},veyrite:0,fitted}}}}});
      assert.equal(eligibleProjection(projectedVehicle(),career([sprint]),"brz")?.id,sprint,
        "a standalone title can still board its own truck");
      await act(async()=>useSocialStore.setState(career([sprint,single])));
      assert.equal(projectedVehicle(),null,"a tester selection cannot override the newly owned stock truck");
      const {roadMetadata} = await load("vehicles/stagingTestVehicles.ts");
      const pin = roadMetadata.get(trophy);
      roadMetadata.set(trophy,{...pin,size:1});
      try {
        await act(async()=>useSocialStore.setState(career([single,sprint,trophy],{[single]:trophy})));
        assert.equal(get("[data-fleet-launch]").disabled,true,"missing detail cannot silently launch stock");
        assert.equal(get("[data-project-vehicle]"),null);
        assert.equal(get('[data-tacoma-fit="'+single+'"]').getAttribute("aria-pressed"),"false");
      } finally { roadMetadata.set(trophy,pin); }
      await act(async()=>useGarageProjection.setState({selection:null}));
      await act(async () => root.render(null));
      useSocialStore.setState({registeredProfile:false,view:null});
    });

    await t.test("one MX-5 card keeps independent roof and spoiler fits on both editions", async () => {
      const base = "review-miata-mx5-base", modified = "review-miata-mx5-mx5";
      const { useTrialPortraitKey } = await load("vehicles/cosmetics/useTrialPaint.ts");
      const { portraitRevision } = await load("game/preview/familyPortrait.ts");
      const neutral=portraitRevision(base);
      let baseKey, modifiedKey;
      function MiataPortraitKeys() {
        baseKey=useTrialPortraitKey(base);
        modifiedKey=useTrialPortraitKey(modified);
        return null;
      }
      const { useSocialStore } = await load("store/social/socialStore.ts");
      const { useHeroLoadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
      const { garageCopyKey } = await load("net/garageCopyContext.ts");
      const world = {id:21,map:"binational_practice",listed:true,regional_garage_fleet:true};
      const part = name => '[data-miata-part="' + name + '"]';
      const stored = id => JSON.parse(localStorage.getItem(garageCopyKey(id, "avensky.trialPaint.1.driver." + id) + ".mx5.1"));
      const openParts = async id => {
        await check(id);
        assert.equal(document.querySelectorAll([base,modified].map(v=>'[data-grid-item][data-fleet-craft="'+v+'"]').join(",")).length,1);
        await openBuilds();
        assert.deepEqual(new Set(options()), new Set([base,modified]));
        assert.equal(build(id).getAttribute("aria-pressed"),"true");
        const section = get(part("hardtop")).closest("details");
        const summary = section.querySelector("summary");
        assert.equal(summary.textContent.trim(), "Roof & spoiler");
        await act(async () => summary.click());
        assert.ok(section.open);
        for (const [name,label] of Object.entries({hardtop:"Hardtop",roadster:"Roadster",lip:"Lip spoiler",clean:"Clean deck"})) {
          const card = get(part(name));
          assert.ok(card.matches(".kit-grid .hero-portrait-card.vehicle-choice"));
          assert.ok(card.querySelector(".vehicle-choice-art svg"));
          assert.equal(card.querySelector(".vehicle-choice-name").textContent, label);
        }
      };
      const selected = (roof, deck) => {
        for (const name of ["hardtop","roadster","lip","clean"]) {
          assert.equal(get(part(name)).getAttribute("aria-pressed"), String(name===roof || name===deck), name);
        }
      };
      const switchTo = async id => {
        await act(async () => build(id).closest("details").querySelector("summary").click());
        await choose(id);
        await openParts(id);
      };
      try {
        await act(async () => root.render(null));
        window.history.replaceState({}, "", "/?garage-vehicle="+base);
        await act(async () => {
          useSocialStore.setState({registeredProfile:true,view:{full_garage:true,
            profile:{id:"driver",active_character_id:"one",progression:{owned:[]}},
            worlds:[world], main_world_id:world.id, regional_world_id:world.id, alpha:{skins:[]},
          }});
          useHeroLoadouts.getState().adopt("driver","brz",{});
          root.render([h(HeroWorkshop,{key:"miata"}),h(MiataPortraitKeys,{key:"portrait-keys"})]);
        });
        await openParts(base);
        selected("hardtop","lip");
        const hardtop=baseKey, other=modifiedKey;
        assert.equal(JSON.parse(hardtop)[0],neutral);
        await click(part("roadster"));
        selected("roadster","lip");
        const openTop=baseKey;
        assert.notEqual(openTop,hardtop);
        await click(part("clean"));
        selected("roadster","clean");
        assert.notEqual(baseKey,openTop);
        assert.equal(modifiedKey,other);
        assert.equal(portraitRevision(base),neutral);
        await click(part("lip"));
        assert.equal(baseKey,openTop);
        selected("roadster","lip");
        await switchTo(modified);
        selected("hardtop","lip");
        await click(part("clean"));
        selected("hardtop","clean");
        await click(part("roadster"));
        await click(part("hardtop"));
        selected("hardtop","clean");
        await switchTo(base);
        selected("roadster","lip");
        await switchTo(modified);
        selected("hardtop","clean");
        assert.deepEqual(stored(base), {roadster:true,cleanDeck:false});
        assert.deepEqual(stored(modified), {roadster:false,cleanDeck:true});
        assert.equal(useHeroLoadouts.getState().defaultHero, "brz");
      } finally {
        await act(async () => root.render(null));
        useSocialStore.setState({registeredProfile:false,view:null});
      }
    });

    await t.test("1998 Supra returns focus through setup layers without replacing the preview", async () => {
      const { useSocialStore } = await load("store/social/socialStore.ts");
      const { useHeroLoadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
      const { settleFleetPreview } = await load("game/preview/vehicleBrowsePreviewStore.ts");
      const world = {id:21,map:"binational_practice",listed:true,regional_garage_fleet:true};
      const focused = selector => assert.ok(document.activeElement?.matches(selector), selector);
      window.history.replaceState({}, "", "/?garage-vehicle="+supra.id);
      try {
        await act(async () => {
          useSocialStore.setState({registeredProfile:true,view:{full_garage:true,
            profile:{id:"supra",active_character_id:"one",progression:{owned:[]}},
            worlds:[world], main_world_id:world.id, regional_world_id:world.id, alpha:{skins:[]},
          }});
          useHeroLoadouts.getState().adopt("supra","brz",{});
          root.render(h(HeroWorkshop,{key:"supra-focus"}));
        });
        await click("[data-vehicle-inspect][aria-pressed=false]");
        const craft = preview.getState().fleetVehicle;
        assert.equal(craft.id, supra.id);
        await act(async () => settleFleetPreview(craft,"ready"));
        // Switching the two main categories must retain the exact loaded A80.
        for (const tab of ["paint", "performance", "paint", "performance"]) {
          const selector = "#vehicle-studio-tab-" + tab;
          await click(selector);
          assert.equal(get(selector).getAttribute("aria-selected"), "true");
          assert.equal(get("#vehicle-studio-tab-panel").getAttribute("aria-labelledby"),
            "vehicle-studio-tab-" + tab);
          if (tab === "paint") {
            assert.ok(get('[aria-label="1998 paint schemes"]'), "A80 visual options remain accessible");
          } else {
            assert.ok(get("[data-trial-setup]"), "A80 performance options remain accessible");
          }
          assert.equal(preview.getState().fleetVehicle, craft);
          assert.equal(preview.getState().fleetPhase, "ready");
          assert.equal(useHeroLoadouts.getState().defaultHero, "brz");
        }
        await act(async () => get("[data-trial-setup]").focus());
        await controller("activate");
        focused("[data-trial-back]");
        await click("[data-gear-layer=tires]");
        focused("[data-gear-back]");
        await controller("back");
        focused("[data-gear-layer=tires]");
        await controller("back");
        focused("[data-trial-setup]");
        await controller("activate");
        await click("[data-trial-kits]");
        focused(".trial-suspension [data-ride-close]");
        await click("[data-ride-close]");
        focused("[data-trial-kits]");
        await act(async () => {
          document.activeElement.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
        });
        focused("[data-trial-setup]");
        assert.ok(preview.getState().fleetVehicle === craft);
        assert.equal(preview.getState().fleetPhase, "ready");
        assert.equal(useHeroLoadouts.getState().defaultHero, "brz");
      } finally {
        await act(async () => root.render(null));
        useSocialStore.setState({registeredProfile:false,view:null});
      }
    });

    await t.test("Fortuner builds and patrol equipment share one Body kits section", async () => {
      const suv = "review-fortuner-sigma4";
      await act(async () => root.render(null));
      window.history.replaceState({}, "", "/?garage-vehicle=" + suv);
      const { useSocialStore } = await load("store/social/socialStore.ts");
      const { useHeroLoadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
      await act(async () => {
        useSocialStore.setState({ view: {
          profile: { id: "unit", progression: { owned: [], garage_vehicles: ["fortuner", suv] } },
          worlds: [], alpha: { skins: [] },
        } });
        useHeroLoadouts.getState().adopt("unit", "mechanic", {});
        root.render(h(HeroWorkshop, { key: "unit" }));
      });
      await check(suv);
      await openBuilds();
      const headings = [...document.querySelectorAll(".fleet-customizer summary")].filter(s => s.textContent === "Body kits");
      assert.equal(headings.length, 1);
      const section = headings[0].closest("details");
      assert.deepEqual(new Set(options()), new Set(["mechanic", suv]));
      assert.ok(section.contains(build(suv)));
      const buttons = [...section.querySelectorAll('[aria-label="Patrol equipment"] [role=button]')];
      const patrol = buttons.find(b => b.textContent === "Patrol SUV");
      await act(async () => patrol.click());
      assert.equal(patrol.getAttribute("aria-pressed"), "true");
      assert.equal(preview.getState().fleetVehicle.id, suv);
      await act(async () => buttons.find(b => b.textContent === "Civilian").click());
      assert.equal(patrol.getAttribute("aria-pressed"), "false");
      assert.equal(preview.getState().fleetVehicle.id, suv);
      await act(async () => root.render(null));
    });

    await t.test("a signed-in driver can search a family and launch its alternate build", async () => {
      window.history.replaceState({}, "", "/?garage-vehicle="+pandem+"&extra=1#ok");
      const { useSocialStore } = await load("store/social/socialStore.ts");
      const { useHeroLoadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
      const client = await load("net/socialClient.ts");
      const world = { id: 29, map: "harbor_loop", staging_marina: true };
      const requests = [];
      client.setSocialConnection({ readyState: 1, send(raw) {
        const request = JSON.parse(raw);
        requests.push(request);
        const data = request.action === "world_join" ? { world_id: world.id, map: world.map, staging_marina: true }
          : { world_id: world.id, vehicle: request.vehicle };
        queueMicrotask(() => client.receiveSocialResult({ request_id: request.request_id, ok: true, data }));
      } });
      await act(async () => {
        useSocialStore.setState({ view: { profile: { id: "driver" }, worlds: [world], alpha: { skins: [] } } });
        useHeroLoadouts.getState().adopt("driver", "ae86", {ae86:{body:"#025eaa",finish:"satin"}});
        localStorage.setItem("avensky.trialPaint.1.driver."+project, JSON.stringify({color:"#eea501",finish:"Matte"}));
        localStorage.setItem("avensky.trialPaint.1.other."+stock, JSON.stringify({color:"#00ff00",finish:"Metallic"}));
        root.render(h(HeroWorkshop, { key: "driver" }));
      });
      await check(pandem);
      assert.equal(window.location.search+window.location.hash,"?extra=1#ok");
      assert.equal(useHeroLoadouts.getState().defaultHero,"ae86");
      assert.equal(requests.length,0);
      await act(async () => get('[data-fleet-craft][aria-pressed="true"]').click());
      const paint = id => get('[data-family-paint="' + id + '"]');
      const saved = id => JSON.parse(localStorage.getItem("avensky.trialPaint.1.driver."+id));
      assert.equal(paint(stock), null, "never offer another account's paint");
      await act(async () => paint("ae86").click());
      assert.deepEqual(saved(pandem), {color:"#025eaa",finish:"Satin"});
      await act(async () => paint(project).click());
      assert.deepEqual(saved(pandem), {color:"#eea501",finish:"Matte"});
      assert.equal(useHeroLoadouts.getState().loadouts.ae86.body, "#025eaa");
      assert.equal(saved(stock), null);
      await click("[data-vehicle-inspect][aria-pressed=true]");
      await click("[data-open-filters]");
      await act(async () => {
        const field = get('[aria-label="Search vehicles"]');
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(field, "Model 3");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      assert.equal(get("[data-grid-item]"), null, "previewing search keeps the catalog hidden");
      await click("[data-filter-results]");
      assert.equal(document.querySelectorAll("[data-grid-item]").length, 1);
      await check(standard);
      await openBuilds();
      assert.deepEqual(new Set(options()), new Set([standard, realistic]));
      await choose(realistic);
      await check(realistic);
      assert.deepEqual(requests, []);
      await click(".menu-frame-header [data-fleet-launch]");
      assert.deepEqual(requests.map(r => [r.action, r.world_id, r.vehicle]), [
        ["world_join", world.id, undefined], ["staging_fleet_select", world.id, realistic],
      ]);
      assert.equal(useUIStore.getState().screen, "sandbox");
      assert.equal(useHeroLoadouts.getState().defaultHero, "ae86");
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await server?.close();
    window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
