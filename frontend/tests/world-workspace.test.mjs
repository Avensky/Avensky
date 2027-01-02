import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { legacyRegional } from "./fixtures/legacyRegional.mjs";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";

test("the world workspace keeps navigation, edits and draft decisions in their active layer", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const unexpectedRequests = [];
  class OffscreenObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const fetchCatalog = async url => {
    const path = new URL(String(url), "http://localhost/").pathname;
    if (path === "/world-builder/catalog.json") return {
      ok: true, json: async () => ({ maps: [{ map_id: "harbor_loop", file: "harbor_loop_colliders.json", name: "Harbor Loop", desc: "Installed test template" }] }),
    };
    unexpectedRequests.push(path);
    throw Error("Unexpected network request in local authoring test: " + path);
  };
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, IntersectionObserver: OffscreenObserver,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    fetch: fetchCatalog, IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  // JSDOM does not draw or lay out elements. Keep real picture components, but
  // leave GLB portraits offscreen and expose the actual controls to focus routing.
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.closest("[hidden]") ? [] : [new dom.window.DOMRect(0, 0, 120, 60)];
  };
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({ appType: "custom", logLevel: "error",
      server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { WorldBuilderPanel } = await load("worldBuilder/panels/WorldBuilderPanel.tsx");
    const { useWorldProjectStore: projects, readWorldProject } = await load("worldBuilder/state/worldProjectStore.ts");
    const { useWorldEditorNavigation: navigation } = await load("worldBuilder/state/worldEditorNavigation.ts");
    const { useLayoutStore: layout } = await load("worldBuilder/state/layoutStore.ts");
    const { useBuilderStore: builder } = await load("worldBuilder/state/builderStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { routeMenuAction } = await load("controls/inputRouting.ts");
    const actions = await load("worldBuilder/state/builderActions.ts");
    const { harborLoopMap } = await load("worldBuilder/generation/harborLoop.ts");
    const { scopeObjects } = await load("worldBuilder/document/layoutScopes.ts");
    const { layoutJSON } = await load("worldBuilder/document/layoutDocument.ts");
    // Mount the real wrapper/panels and stores without the game's WebGL scene.
    root = createRoot(document.getElementById("root"));
    const heading = () => document.querySelector(".ww-panel-heading h2")?.textContent;
    const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
    const named = (name, within = document) => [...within.querySelectorAll('[role="button"],[role="tab"],button')]
      .find(element => (element.getAttribute("aria-label") ?? element.textContent.replace(/\s+/g, " ").trim()) === name);
    const tile = name => [...document.querySelectorAll(".ww-tile")].find(element => element.getAttribute("aria-label") === name);
    const click = async element => {
      assert.ok(element, "the requested control is present");
      assert.notEqual(element.getAttribute("aria-disabled"), "true", "the requested control is enabled");
      await act(async () => element.click());
    };
    const route = action => act(async () => routeMenuAction(action));
    const type = async (input, value) => {
      assert.ok(input, "the expected input is present");
      await act(async () => {
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(input, value);
        input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      });
    };
    const reset = async () => {
      await act(async () => root.render(null));
      localStorage.clear();
      await act(async () => {
        ui.setState({ screen: "world_builder", overlay: null, isModeLoading: false });
        projects.setState({ projects: [], activeProjectId: null, activeMapId: null, activeSavedWorldId: null, view: "projects", status: "" });
        builder.setState({ doc: null, saved: null, projectId: null, past: [], future: [], selected: null, bounds: null, loadingMap: null, workspace: "layout", presentation: "workspace" });
        layout.setState({ doc: null, saved: null, projectId: null, past: [], future: [], selected: null, selectedSpawn: null, placing: null, view: "3d", tool: "select", cursor: [0, 0, 0], status: "" });
        navigation.getState().reset();
        root.render(h(WorldBuilderPanel));
      });
    };
    const createUI = async name => {
      await click(named("Archive"));
      await click(named("Map templates"));
      await click(named("Harbor Loop"));
      assert.equal(heading(), "Create local draft");
      await type(document.querySelector(".ww-field input"), name);
      await click(named("Create local draft", document.querySelector("form")));
      assert.equal(projects.getState().view, "editor");
      assert.equal(layout.getState().doc.title, name);
      return projects.getState().activeProjectId;
    };
    const createAPI = async (name = "Harbor workbench") => {
      await reset();
      await act(async () => actions.createWorldProject({ name, source: harborLoopMap(), template: "harbor-loop" }));
      assert.equal(heading(), "World Overview");
      return projects.getState().activeProjectId;
    };
    const enter = async id => {
      const group = layout.getState().doc.groups.find(group => group.id === id);
      assert.ok(group, "the authored group exists");
      await click(tile(group.name));
      assert.equal(navigation.getState().scopeId, id);
      assert.equal(heading(), group.name);
    };
    const enterWorkshop = async () => {
      for (const id of ["harbor-district", "workshop-block", "harbor-workshop"]) await enter(id);
    };
    const renameArea = async name => {
      await click(named("Manage Area"));
      const dialog = document.querySelector('[role="dialog"]');
      await type(dialog.querySelector("input"), name);
      await click(named("Save Name", dialog));
      assert.equal(heading(), name);
    };
    const back = () => click(named("Back one world editing level"));
    const pointer = (target, type, x, y) => target.dispatchEvent(new dom.window.PointerEvent(type, {
      bubbles: true, cancelable: true, button: 0, pointerType: "touch", pointerId: 1, isPrimary: true, clientX: x, clientY: y,
    }));

    await t.test("the archived Harbor template opens real groups and Back walks building → block → district → projects", async () => {
      await reset();
      assert.equal(heading(), "My world");
      const id = await createUI("Harbor workshop plan");
      assert.equal(layout.getState().doc.map_id, "harbor_loop");
      assert.equal(layout.getState().selected, null);
      assert.equal(navigation.getState().scopeId, null);
      assert.ok(layout.getState().doc.objects.some(object => object.id === "workshop-floor"));
      await enterWorkshop();
      const location = document.querySelector('[aria-label="Editing location"]');
      assert.equal(location.querySelectorAll('[role="button"]').length, 4);
      assert.match(location.textContent, /Harbor workshop plan.*Harbor district.*Harbor workshop block.*Harbor workshop/);
      for (const parent of ["workshop-block", "harbor-district", null]) {
        const child = navigation.getState().scopeId;
        await back(); assert.equal(navigation.getState().scopeId, parent);
        assert.equal(document.activeElement.id, "world-scope-" + child, "Back restores focus to the area card just exited");
      }
      assert.equal(heading(), "World Overview");
      await back();
      assert.equal(heading(), "My world");
      assert.equal(projects.getState().activeProjectId, id);
      assert.equal((await readWorldProject(id)).document.authored_layout.title, "Harbor workshop plan");
    });

    await t.test("two UI-created worlds sharing a map retain independent names, groups and reopen behavior", async () => {
      await reset();
      const north = await createUI("North Harbor");
      await enter("harbor-district");
      await renameArea("North quay");
      await back(); await back();
      const south = await createUI("South Harbor");
      assert.notEqual(north, south);
      assert.equal(layout.getState().doc.groups.find(group => group.id === "harbor-district").name, "Harbor district");
      await enter("harbor-district");
      await renameArea("South quay");
      await back(); await back();
      assert.equal(projects.getState().projects.length, 2);
      await click(named("Archive"));
      await click(named("Open North Harbor"));
      assert.equal(projects.getState().activeProjectId, north);
      assert.equal(layout.getState().doc.title, "North Harbor");
      assert.equal(layout.getState().doc.groups.find(group => group.id === "harbor-district").name, "North quay");
      assert.equal(navigation.getState().scopeId, null, "opening a project starts at its world scope");
      assert.equal((await readWorldProject(south)).document.authored_layout.groups.find(group => group.id === "harbor-district").name, "South quay");
      assert.equal((await readWorldProject(north)).project.mapId, (await readWorldProject(south)).project.mapId);
    });

    await t.test("Three Cities directory filters buildings and food stalls and frames their actual parking", async () => {
      await createAPI();
      assert.equal(named("Building directory"), undefined);
      const installed = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json", import.meta.url), "utf8")).authored_layout;
      const { threeCityBuildings } = await load("worldBuilder/generation/threeCityBuildings.ts");
      const { threeCityStreetFood } = await load("worldBuilder/generation/threeCityStreetFood.ts");
      const { residentBayId } = await load("worldBuilder/generation/threeCityParking.ts");
      const buildings = threeCityBuildings(installed);
      const home = buildings.find(b => b.residential && installed.objects.some(o => o.id===residentBayId(b.id)));
      const stall = threeCityStreetFood(installed.objects)[0];
      const mall = buildings.find(b=>b.id==="galleria-court-hall");
      const parkingGroup = installed.groups.find(g=>g.id===mall?.parkingGroupId);
      assert.ok(home && stall && mall && parkingGroup);
      const ids = new Set([...buildings.filter(b=>b.kind==="building" && !b.residential).slice(0,12).map(b=>b.id),
        home.id, residentBayId(home.id), stall.id, ...parkingGroup.objectIds]);
      for (const o of installed.objects) {
        if ((o.id.startsWith("resident-") && !o.id.startsWith("resident-bay-")) || o.id.startsWith("p1-")) ids.add(o.id);
      }
      const fixture = {...installed, objects:installed.objects.filter(o=>ids.has(o.id)),
        groups:installed.groups.map(g=>({...g, objectIds:g.objectIds.filter(id=>ids.has(id))}))};
      await act(async () => layout.setState({doc:fixture, saved:fixture, past:[], future:[]}));
      await click(named("Building directory"));
      assert.equal(heading(), "Building directory");
      const status = () => document.querySelector(".ww-directory [role=status]").textContent;
      const records = threeCityBuildings(fixture);
      const count = records.filter(b=>b.kind==="building").length;
      assert.equal(status(), `1–10 of ${count} buildings`);
      await click(named("Next page"));
      assert.equal(status(), `11–${Math.min(count,20)} of ${count} buildings`);
      await type(document.querySelector('.ww-directory input'), mall.name);
      assert.equal(document.querySelector(".ww-directory-result").getAttribute("aria-label"), "Frame "+mall.name);
      await click(named("Frame "+mall.name));
      assert.ok(document.querySelector(".ww-directory-result").textContent.includes("24 marked bays"));
      await click(named("Frame shared lot"));
      assert.equal(layout.getState().selected, parkingGroup.id+"-lot");
      await type(document.querySelector('.ww-directory input'), "");
      await click(named("Facilities"));
      const facility = records.find(b=>b.kind==="facility");
      assert.ok(facility);
      await type(document.querySelector('.ww-directory input'), facility.name);
      await click(named("Frame "+facility.name));
      assert.equal(layout.getState().selected, facility.id);
      await type(document.querySelector('.ww-directory input'), "");
      await click(named("Housing"));
      assert.equal(status(), "1–1 of 1 building");
      const result = document.querySelector(".ww-directory-result");
      assert.ok(result.textContent.includes(home.parking[0]));
      assert.ok(result.textContent.includes("Assigned bay"));
      await click(named("Frame "+home.name));
      assert.equal(layout.getState().selected, home.id);
      assert.equal(layout.getState().focus, "selected");
      assert.ok(fixture.groups.find(g=>g.id===navigation.getState().scopeId).objectIds.includes(home.id));
      await click(named("Frame assigned bay"));
      assert.equal(layout.getState().selected, residentBayId(home.id));
      await click(named("Street food"));
      assert.equal(status(), "1–1 of 1 stall");
      await type(document.querySelector('.ww-directory input'), "no such kiosk");
      assert.equal(status(), "No matching stalls.");
      await type(document.querySelector('.ww-directory input'), stall.name);
      await click(named("Frame "+stall.name));
      assert.equal(layout.getState().selected, stall.id);
      assert.equal(layout.getState().doc, fixture, "framing a site never dirties the world");
      await back();
      assert.notEqual(heading(), "Building directory");

      const withoutRamp = {...fixture, objects:fixture.objects.filter(o=>!o.id.includes("ramp") && o.id!==parkingGroup.id+"-lot")};
      await act(async () => layout.setState({doc:withoutRamp}));
      await click(named("Building directory"));
      await click(named("Housing"));
      assert.ok(document.querySelector(".ww-directory-result").textContent.includes(home.parking[0]));
      assert.ok(document.querySelector(".ww-directory-result").textContent.includes("Needs a parking assignment"));
      assert.equal(named("Frame assigned bay"), undefined);
      await click(named("All buildings"));
      await type(document.querySelector('.ww-directory input'), mall.name);
      assert.ok(!document.querySelector(".ww-directory-result").textContent.includes("Shared lot"));
    });

    await t.test("Summit Crossing previews the ridge trail and saves the chosen surface and seed", async () => {
      const original = await createAPI();
      await click(named("Generate"));
      await click(tile("Summit Crossing"));
      assert.equal(named("Ridge loop").getAttribute("aria-pressed"), "true");
      assert.equal(named("Rebuild this crossing"), undefined);
      assert.equal(document.querySelectorAll(".ww-road-plan circle").length, 3);
      await click(named("Desert ridges"));
      assert.match(document.querySelector(".ww-road-plan").textContent, /sand return/);
      await click(named("Next seed"));
      await click(named("32 spaces"));
      await click(named("Create separate project"));
      const id = projects.getState().activeProjectId;
      assert.notEqual(id, original);
      const saved = await readWorldProject(id);
      assert.equal(saved.project.template, "summit-desert-42-1-0-ridge");
      assert.equal(saved.document.authored_layout.objects.filter(o => o.terrain?.trail && o.terrain.surface === "sand").length, 3);
      await click(named("Generate"));
      await click(tile("Summit Crossing"));
      assert.equal(named("Rebuild this crossing"), undefined);
    });

    await t.test("Summit Crossing can rebuild a point-to-point project in one undoable edit", async () => {
      await createAPI();
      await click(named("Generate"));
      await click(tile("Summit Crossing"));
      await click(named("Point to point"));
      assert.equal(document.querySelector(".ww-road-plan"), null);
      await click(named("Create separate project"));
      const id = projects.getState().activeProjectId, before = layout.getState().doc;
      assert.equal((await readWorldProject(id)).project.template, "summit-forest-41-2-0");
      assert.ok(!before.objects.some(o => o.terrain?.trail));
      await click(named("Generate"));
      await click(tile("Summit Crossing"));
      await act(async () => named("Rebuild this crossing").focus());
      await route("activate");
      assert.equal(heading(), "World Overview");
      assert.equal(projects.getState().activeProjectId, id);
      const upgraded = layout.getState().doc;
      assert.equal(upgraded.objects.filter(o => o.terrain?.trail).length, 3);
      assert.equal(layout.getState().past.length, 1);
      await click(named("Undo"));
      assert.equal(layout.getState().doc, before);
      await click(named("Redo"));
      assert.equal(layout.getState().doc, upgraded);
      await back();
      assert.deepEqual((await readWorldProject(id)).document.authored_layout, upgraded);
    });

    await t.test("a renamed original Alpine project repairs its two starts in a single undoable edit", async () => {
      await reset();
      const {legacyAlpineCircuit}=await load("worldBuilder/generation/alpineCircuit.ts");
      const {lakeMap}=await load("worldBuilder/generation/lakeAster.ts");
      const old=legacyAlpineCircuit({seed:14,biome:"desert",levels:1,flicker:false});
      await act(async()=>actions.createWorldProject({name:"Alpine test hill",template:"alpine-desert-14-1-0",layout:old,source:lakeMap(old)}));
      const id=projects.getState().activeProjectId, before=layout.getState().doc;
      await click(named("Generate"));
      await click(tile("Alpine Circuit"));
      await act(async()=>named("Repair Alpine starts").focus());
      await route("activate");
      assert.equal(heading(),"World Overview");
      assert.equal(projects.getState().activeProjectId,id);
      assert.deepEqual(layout.getState().doc.spawns.map(pad=>pad.position),[[-2.5,0,-209],[-2.5,0,-221]]);
      assert.deepEqual(layout.getState().doc.objects,before.objects);
      await click(named("Undo"));
      assert.equal(layout.getState().doc,before);
      await click(named("Redo"));
      await back();
      assert.deepEqual((await readWorldProject(id)).document.authored_layout.spawns[1].position,[-2.5,0,-221]);
    });

    await t.test("Alpine Circuit previews a seeded loop and saves a separate garage project", async () => {
      const original = await createAPI();
      const before = layout.getState().doc;
      await click(named("Generate"));
      await click(tile("Summit Crossing"));
      assert.equal(heading(), "Summit Crossing");
      await back();
      await act(async () => tile("Alpine Circuit").focus());
      await route("activate");
      assert.equal(heading(), "Alpine Circuit");
      assert.equal(named("Forested peaks").getAttribute("aria-pressed"), "true");
      assert.equal(named("64 · Two decks").getAttribute("aria-pressed"), "true");
      const seed = document.querySelector('.ww-field input[inputmode="numeric"]');
      const plan = () => document.querySelector(".ww-road-plan polygon")?.getAttribute("points");
      const initial = plan();
      assert.ok(initial);
      await type(seed, "4294967296");
      assert.equal(plan(), undefined);
      assert.equal(named("Create separate project").getAttribute("aria-disabled"), "true");
      await type(seed, "41");
      assert.equal(plan(), initial);
      await click(named("Next seed"));
      assert.equal(seed.value, "42");
      assert.notEqual(plan(), initial);
      await act(async () => seed.focus());
      await route("left");
      assert.equal(plan(), initial);
      await route("right");
      assert.equal(seed.value, "42");
      await click(named("Rolling hills"));
      await click(named("32 spaces"));
      await click(named("Steady lights"));
      assert.equal(layout.getState().doc, before);
      await click(named("Create separate project"));
      const id = projects.getState().activeProjectId;
      assert.notEqual(id, original);
      const saved = await readWorldProject(id);
      assert.equal(saved.project.template, "alpine-hills-42-1-1");
      const objects = saved.document.authored_layout.objects;
      assert.equal(objects.filter(o => o.piece === "parking-bay").length, 32);
      assert.ok(objects.some(o => o.piece === "pass-flicker"));
      assert.deepEqual((await readWorldProject(original)).document.authored_layout, before);
    });

    await t.test("Alpine outer ridges and open forest are optional controls on a separate project", async () => {
      await createAPI();
      await click(named("Generate"));
      await click(tile("Alpine Circuit"));
      const plan = () => document.querySelector(".ww-road-plan polygon").getAttribute("points");
      const original = plan();
      await act(async () => named("Switchback pass").focus());
      await route("activate");
      assert.notEqual(plan(),original);
      assert.match(document.querySelector(".ww-road-plan").textContent,/2 hairpins .*9.6% max grade/);
      assert.equal(named("Open forest").getAttribute("aria-disabled"),"true");
      assert.equal(named("Open forest").getAttribute("aria-pressed"),"true");
      await click(named("Switchback pass"));
      assert.equal(plan(),original);
      assert.equal(named("Open forest").getAttribute("aria-pressed"),"false");
      const ridge = "Outer ridges · +180 m";
      assert.equal(named(ridge).getAttribute("aria-pressed"),"false");
      await act(async () => named(ridge).focus());
      await route("activate");
      assert.equal(named(ridge).getAttribute("aria-pressed"),"true");
      await click(named("Open forest"));
      assert.equal(named("Open forest").getAttribute("aria-pressed"),"true");
      await click(named("Create separate project"));
      const saved = await readWorldProject(projects.getState().activeProjectId);
      assert.equal(saved.project.template,"alpine-forest-41-2-0-outer-open");
      const {groups} = saved.document.authored_layout;
      assert.equal(groups.find(g=>g.id==="grove").objectIds.length,560);
      assert.equal(groups.find(g=>g.id==="outer-ridges").objectIds.length,8);
      await enter("outer-ridges");
    });

    await t.test("Marinas & Beaches previews each layout as a reusable plan and furnishes an existing shore", async () => {
      const project = await createAPI();
      const before = layout.getState().doc;
      const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
      const { readChunkPlan } = await load("worldBuilder/generation/chunkPlan.ts");
      async function openWaterfronts() {
        await click(named("Generate"));
        const shoreline = document.querySelector('section[aria-label="Shorelines and parks"]');
        assert.ok(shoreline?.contains(tile("Marinas & Beaches")));
        assert.ok(shoreline.contains(tile("Planting")));
        await click(tile("Marinas & Beaches"));
        assert.equal(heading(), "Marinas & Beaches");
      }
      let plan;
      for (const [label,style] of [["Yacht basin","yacht-basin"], ["Marina cove","marina-cove"], ["Dune beach","dune-beach"]]) {
        await openWaterfronts();
        if (style === "dune-beach") await click(named("Beaches & launches"));
        await click(named(label)); await click(named("Next seed")); await click(named("Add to this map"));
        await click(named("Separate"));
        assert.equal(layout.getState().doc,before);
        if (style === "dune-beach") assert.doesNotMatch(document.body.textContent,/occupied slips/);
        else {
          const preview = useValleyPreview.getState().preview;
          const yacht = style === "yacht-basin";
          assert.ok(document.body.textContent.includes(yacht ? "3 docks · 60 occupied slips · 1 boat alongside" : "2 docks · 40 occupied slips"));
          const parent = preview.id + "-waterfront-slips";
          const docks = preview.doc.groups.filter(group => group.parentId === parent);
          assert.equal(docks.length, yacht ? 3 : 2);
          for (const dock of docks) assert.equal(dock.objectIds.filter(id => id.includes("-marina-moored-")).length,20);
        }
        plan = document.querySelector('[aria-label="Reusable chunk plan"]').value;
        assert.deepEqual(readChunkPlan(plan).recipe,{kind:"waterfront",style,seed:18,
          ...(style !== "dune-beach" && {includeParking:true})});
        assert.throws(() => readChunkPlan(plan.replace(style,"unmapped-style")));
        await click(named("Cancel landscape"));
        assert.equal(useValleyPreview.getState().preview,null);
        await click(named("Add to this map")); await click(named("Add "+label));
        assert.equal(projects.getState().activeProjectId,project);
        assert.equal(navigation.getState().scopeId,"land-1");
        await click(named("Undo")); assert.deepEqual(layout.getState().doc,before);
      }
      await click(named("Generate")); await click(tile("Import chunk plan"));
      await act(async () => {
        const input = document.querySelector(".ww-field textarea");
        Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(input,plan);
        input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
      await click(named("Load plan")); await click(named("Add to this map"));
      assert.ok(named("Add Dune beach")); assert.equal(document.querySelector('[aria-label="Reusable chunk plan"]').value,plan);
      await click(named("Cancel landscape")); assert.equal(layout.getState().doc,before);

      const { terrainPatch } = await load("worldBuilder/document/terrainGrid.ts");
      const { colliderBox } = await load("worldBuilder/generation/excavation.ts");
      const patch = terrainPatch("shore-test-park", "Test bay park", [
        [[2000,2,0],[2080,2,0]], [[2000,2,80],[2080,2,80]],
      ], "#718353", "terrain-grid", "grass");
      const water = colliderBox("shore-test-water","excavated-water",[2100,-.05,40],[40,.05,80],"#56877c",0,false);
      const other = terrainPatch("shore-test-sand", "Test bay beach", [
        [[2000,2,120],[2080,2,120]], [[2000,2,160],[2080,2,160]],
      ], "#c5b58b", "terrain-grid", "sand");
      const groups = before.groups.map((group,i) => i ? group : {...group,objectIds:[...group.objectIds,patch.id,water.id,other.id]});
      const grown = {...before, groups, objects:[...before.objects,patch,water,other]};
      await act(async () => layout.setState({doc:grown, selected:patch.id}));
      await openWaterfronts(); await click(named("Furnish existing shore"));
      const previousCamera = layout.getState().cameraRevision;
      await click(named("Next patch")); assert.equal(layout.getState().selected,other.id);
      assert.equal(layout.getState().cameraRevision,previousCamera+1);
      assert.equal(layout.getState().focus,"selected");
      await click(named("Previous patch")); assert.equal(layout.getState().selected,patch.id);
      await click(named("Preview furnishings"));
      const review = useValleyPreview.getState().preview;
      assert.equal(layout.getState().doc,grown);
      assert.ok(review.addedPieces.length > 0);
      assert.ok(review.addedPieces.every(item => review.doc.groups[0].objectIds.includes(item.id)));
      await click(named("Cancel furnishings preview"));
      assert.equal(useValleyPreview.getState().preview,null);
      await click(named("Preview furnishings"));
      await act(async () => layout.getState().select(other.id));
      assert.equal(useValleyPreview.getState().preview,null);
      assert.match(document.body.textContent,/selected patch changed/);
      await click(named("Previous patch")); assert.equal(layout.getState().selected,patch.id);
      await click(named("Preview furnishings")); await click(named("Apply furnishings"));
      assert.equal(layout.getState().doc.objects.length,grown.objects.length+review.addedPieces.length);
      await click(named("Undo")); assert.deepEqual(layout.getState().doc,grown);
      await click(named("Build new waterfront")); await click(named("Marina cove"));
      await click(named("Create separate project"));
      const separate = projects.getState().activeProjectId;
      assert.notEqual(separate,project);
      const separateWorld = await readWorldProject(separate);
      assert.equal(separateWorld.project.template,"waterfront-marina-cove-17");
      assert.ok(separateWorld.document.authored_layout.objects.some(piece => piece.piece === "parking-bay"));
      assert.deepEqual((await readWorldProject(project)).document.authored_layout,grown);
    });

    await t.test("the regional place directory frames a golf course in Plan without changing the draft", async () => {
      const source = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url),"utf8"));
      await reset();
      await act(async () => actions.createWorldProject({ name:"Regional places",source,template:"binational_practice" }));
      await act(async () => layout.setState({view:"plan"}));
      const before = layout.getState().doc, history = layout.getState().past.length;
      await click(named("San Diego places"));
      for (let i=0; !named("Golf courses") && i<80; i++)
        await act(async () => new Promise(resolve => setTimeout(resolve,25)));
      await click(named("Golf courses"));
      const choices = document.querySelector('[aria-label="San Diego place directory"] select');
      assert.ok(choices);
      await act(async () => {
        choices.value="balboa-park-golf-course";
        choices.dispatchEvent(new dom.window.Event("change",{bubbles:true}));
      });
      await click(named("Locate in this draft"));
      const {focusedPlace:place,focus,doc,past}=layout.getState();
      assert.equal(focus,"place");
      assert.equal(place.name,"Balboa Park Golf Course");
      const marker=document.querySelector('svg [aria-label="Balboa Park Golf Course"]');
      assert.ok(marker);
      const [x,z,w,d]=marker.closest("svg").getAttribute("viewBox").split(" ").map(Number);
      assert.ok(Math.abs(x+w/2-place.center[0]) < 1e-6);
      assert.ok(Math.abs(z+d/2-place.center[2]) < 1e-6);
      assert.equal(doc,before);
      assert.equal(past.length,history);
      assert.equal(document.querySelector('a[href*="place=balboa-park-golf-course"]').getAttribute("target"),"_blank");
      // Venue reference -> club layout stays in one editor and never replaces
      // the atlas pin or inserts a duplicate district without a preview.
      await click(named("Yacht clubs"));
      const clubs = document.querySelector('[aria-label="San Diego place directory"] select');
      await act(async () => {
        clubs.value = "southwestern-yacht-club";
        clubs.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      });
      await click(named("Design a similar yacht club"));
      assert.equal(heading(), "Marinas & Beaches");
      assert.equal(named("Yacht guest arrivals").getAttribute("aria-pressed"), "true");
      assert.equal(named("Yacht club restaurant").getAttribute("aria-pressed"), "true");
      assert.match(document.body.textContent,/Design reference: Southwestern Yacht Club/);
      assert.match(document.body.textContent,/not an automatic replacement/);
      assert.equal(layout.getState().doc, before);
      assert.equal(layout.getState().past.length, history);
    });

    await t.test("a yacht club district can rehearse restaurant arrivals without changing the saved draft", async () => {
      const { useYachtArrivalPreview } = await load("worldBuilder/state/yachtArrivalPreview.ts");
      const { yachtArrivalSites } = await load("worldBuilder/generation/yachtArrivalRehearsal.ts");
      await createAPI();
      const open = async () => { await click(named("Generate")); await click(tile("Marinas & Beaches")); };
      await open();
      assert.ok(!named("Preview yacht arrivals"));
      await click(named("Yacht guest arrivals")); await click(named("Yacht club restaurant")); await click(named("Create separate project"));
      const doc = layout.getState().doc, history = layout.getState().past.length;
      const [site] = yachtArrivalSites(doc);
      assert.ok(site);
      await open();
      layout.setState({wireframe:true});
      await click(named("Preview yacht arrivals"));
      assert.equal(layout.getState().wireframe,false);
      assert.equal(useYachtArrivalPreview.getState().session.doc,doc);
      assert.equal(layout.getState().selected,site.dock.id);
      await click(named("Watch guests unload"));
      assert.equal(layout.getState().selected,site.gate.id);
      await click(named("Stop arrivals"));
      assert.equal(useYachtArrivalPreview.getState().session,null);
      await click(named("Watch guests unload"));
      assert.ok(useYachtArrivalPreview.getState().session);
      await click(named("Furnish existing shore"));
      assert.equal(useYachtArrivalPreview.getState().session,null);
      assert.equal(layout.getState().doc,doc);
      assert.equal(layout.getState().past.length,history);
      assert.deepEqual((await readWorldProject(projects.getState().activeProjectId)).document.authored_layout,doc);
    });

    await t.test("an existing freight pier accepts a second container ship, refuses a third, and supports undo", async () => {
      const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
      await createAPI();
      await click(named("Generate")); await click(tile("Marinas & Beaches"));
      await click(named("Working harbor")); await click(named("Container terminal")); await click(named("Create separate project"));
      const before = layout.getState().doc;
      await click(named("Generate")); await click(tile("Marinas & Beaches")); await click(named("Moor at a pier"));
      async function select(label, value) {
        const input = [...document.querySelectorAll("label select")].find(el => el.labels[0].textContent.startsWith(label));
        assert.ok(input && [...input.options].some(option => option.value === value), label + " offers " + value);
        await act(async () => {
          input.value = value;
          input.dispatchEvent(new dom.window.Event("change", {bubbles:true}));
        });
      }
      await select("Pier or quay", "harbor-pier-1");
      await select("Vessel", "harbor-liner");
      await click(named("Preview berth"));
      assert.match(document.querySelector('[role="alert"]').textContent, /straight pier/);
      assert.equal(layout.getState().doc, before);
      await select("Vessel", "stage-container-ship");
      await click(named("Preview berth"));
      assert.ok(useValleyPreview.getState().preview);
      assert.equal(layout.getState().doc, before);
      await click(named("Cancel berth"));
      assert.equal(useValleyPreview.getState().preview, null);
      assert.equal(layout.getState().doc, before);

      await click(named("Preview berth")); await click(named("Moor vessel"));
      const moored = layout.getState().doc;
      const added = moored.objects.find(o => o.id === layout.getState().selected);
      assert.equal(moored.objects.length, before.objects.length + 1);
      assert.equal(added.piece, "stage-container-ship");
      assert.ok(moored.groups.find(g => g.objectIds.includes("harbor-pier-1")).objectIds.includes(added.id));
      await click(named("Preview berth"));
      assert.match(document.querySelector('[role="alert"]').textContent, /obstructed/);
      assert.ok(!named("Moor vessel"));
      assert.equal(layout.getState().doc, moored);
      await click(named("Undo")); assert.deepEqual(layout.getState().doc, before);
    });

    await t.test("the area-wide shore preview preserves each beach owner and applies in one undo step", async () => {
      await createAPI();
      const initial = layout.getState().doc;
      const { terrainPatch } = await load("worldBuilder/document/terrainGrid.ts");
      const { colliderBox } = await load("worldBuilder/generation/excavation.ts");
      const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
      function parcel(id,x,z,surface) {
        return terrainPatch(id,id,[[[x,2,z],[x+80,2,z]],[[x,2,z+70],[x+80,2,z+70]]],
          "#bca578","terrain-grid",surface);
      }
      const park = parcel("coast-park",2000,0,"grass"), beach = parcel("coast-sand",2000,75,"sand");
      const inland = parcel("inland-lawn",1500,0,"grass"), outside = parcel("outside-beach",2000,150,"sand");
      const water = colliderBox("coast-water","excavated-water",[2100,-.05,110],[40,.05,240],"#56877c",0,false);
      const { landscapeRoad } = await load("worldBuilder/generation/lakeAster.ts");
      const access = landscapeRoad([[2006,2,0],[2006,2,70]],"shore-test",() => "Park access");
      const area = {id:"test-shore",name:"Shore park",kind:"district",parentId:null,objectIds:[park.id,water.id,inland.id]};
      const block = {id:"test-shore-block",name:"Beach",kind:"block",parentId:area.id,objectIds:[beach.id]};
      const base = {...initial, objects:[...initial.objects,park,beach,inland,outside,water,...access], groups:[...initial.groups,area,block]};
      await act(async () => layout.setState({doc:base}));
      await enter(area.id); await click(named("Generate")); await click(tile("Marinas & Beaches"));
      await click(named("Furnish existing shore")); await click(named("Preview all shores in this area"));
      const history = layout.getState().past.length;
      const preview = useValleyPreview.getState().preview;
      assert.equal(layout.getState().doc,base);
      assert.match(document.body.textContent,/new pieces on 2 of 2 shoreline patches/);
      for (const [site,owner] of [[park,area],[beach,block]]) {
        const pieces = preview.addedPieces.filter(item => item.id.startsWith(site.id+"-waterfront-slot-"));
        assert.ok(pieces.length > 0);
        assert.ok(pieces.every(piece => preview.doc.groups.find(group => group.id === owner.id).objectIds.includes(piece.id)));
      }
      assert.ok(preview.addedPieces.every(item => [park,beach].some(site => item.id.startsWith(site.id+"-waterfront-slot-"))));
      await click(named("Cancel furnishings preview"));
      assert.equal(useValleyPreview.getState().preview,null);
      assert.equal(layout.getState().doc,base); assert.equal(layout.getState().past.length,history);
      await click(named("Preview all shores in this area")); await click(named("Apply furnishings"));
      assert.deepEqual(layout.getState().doc,preview.doc); assert.equal(layout.getState().past.length,history+1);
      await click(named("Undo")); assert.deepEqual(layout.getState().doc,base);
      const toggle = named("Include visitor parking");
      assert.equal(toggle.getAttribute("aria-pressed"),"false");
      await act(async () => toggle.focus());
      await route("activate");
      assert.equal(toggle.getAttribute("aria-pressed"),"true");
      await click(named("Preview all shores in this area"));
      const combined = useValleyPreview.getState().preview;
      assert.match(document.body.textContent,/1 new visitor lot with \d+ bays/);
      const bays = combined.addedPieces.filter(piece => piece.piece === "parking-bay");
      assert.ok(bays.length > 0);
      assert.ok(bays.every(piece => combined.doc.groups.find(group => group.id === area.id).objectIds.includes(piece.id)));
      await click(named("Apply furnishings")); assert.deepEqual(layout.getState().doc,combined.doc);
      await click(named("Preview all shores in this area"));
      assert.equal(useValleyPreview.getState().preview,null);
      await click(named("Undo")); assert.deepEqual(layout.getState().doc,base);
      const { MAX_LAYOUT_OBJECTS, parseLayout } = await load("worldBuilder/document/layoutDocument.ts");
      const filler = colliderBox("park-marker","harbor-forecourt",[1400,1,0],[1,1,1],"#82705c");
      const extra = Array.from({length:MAX_LAYOUT_OBJECTS-base.objects.length}, (_,i) => ({...filler,id:"park-marker-"+i}));
      const full = parseLayout({...base,objects:[...base.objects,...extra]});
      await act(async () => layout.setState({doc:full}));
      assert.equal(named("Preview all shores in this area").getAttribute("aria-disabled"),"true");
      assert.match(document.body.textContent,/layout piece slots are in use/);
      assert.equal(useValleyPreview.getState().preview,null);
    });

    await t.test("Mini San Diego previews its waterfront furnishings within the open layout's remaining capacity", async () => {
      await reset();
      const map = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url),"utf8"));
      await act(async () => actions.createWorldProject({name:"Mini San Diego waterfront test",source:map,layout:map.authored_layout,template:"mini-san-diego"}));
      const base = layout.getState().doc;
      const { MAX_LAYOUT_OBJECTS } = await load("worldBuilder/document/layoutDocument.ts");
      const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
      await click(named("Generate")); await click(tile("Marinas & Beaches")); await click(named("Furnish existing shore"));
      await click(named("Marina cove")); await click(named("Preview all shores in this area"));
      const preview = useValleyPreview.getState().preview;
      assert.ok(preview);
      const counts = document.body.textContent.match(/(\d+) of (\d+) proposed pieces fit within the [\d,]+-shape limit/);
      assert.ok(counts, "the preview names the binding shape limit and compares admitted and proposed pieces");
      assert.equal(Number(counts[1]),preview.addedPieces.length);
      assert.ok(Number(counts[2]) > preview.addedPieces.length && preview.addedPieces.length > 0);
      assert.equal(layout.getState().doc,base);
      assert.ok(preview.doc.objects.length <= MAX_LAYOUT_OBJECTS);
      await click(named("Apply furnishings")); assert.deepEqual(layout.getState().doc,preview.doc);
      await click(named("Preview all shores in this area"));
      assert.match(document.body.textContent,/0 of \d+ proposed pieces fit within the [\d,]+-shape limit/);
      assert.equal(useValleyPreview.getState().preview,null);
      await click(named("Undo")); assert.deepEqual(layout.getState().doc,base);
    });

    await t.test("landscape preview, direction, undo and rail placement stay in the open Harbor project", async () => {
      const id = await createAPI();
      const before = layout.getState().doc;
      const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
      for (const name of ["Lake Aster","River Valley"]) {
        await click(named("Generate")); await click(tile(name));
        await click(named("Add to this map"));
        await click(named("East"));
        assert.equal(layout.getState().doc,before);
        assert.equal(useValleyPreview.getState().preview.base,before);
        await back();
        assert.equal(useValleyPreview.getState().preview,null);
        await click(named("Add to this map"));
        assert.match(document.body.textContent,/Curved/);
        assert.match(document.body.textContent,/Water crossing/);
        await click(named("Add "+name));
        assert.equal(projects.getState().activeProjectId,id);
        assert.equal(layout.getState().doc.title,before.title);
        assert.ok(layout.getState().doc.objects.length>before.objects.length);
        assert.equal(navigation.getState().scopeId,"land-1");
        assert.ok(layout.getState().doc.groups.some(g=>g.id==="link-1"));
        await click(named("Undo"));
        assert.deepEqual(layout.getState().doc,before);
      }
      for (const name of ["Duck Pond","Park Pond"]) {
        await click(named("Generate")); await click(tile("Park Ponds"));
        await click(named(name)); await click(named("Add to this map"));
        await click(named("Separate"));
        const preview = useValleyPreview.getState().preview;
        assert.equal(preview.base, before);
        assert.equal(layout.getState().doc, before);
        assert.equal(JSON.parse(document.querySelector('[aria-label="Reusable chunk plan"]').value).recipe.style, name==="Duck Pond" ? "duck" : "park");
        await click(named("Add "+name));
        assert.equal(projects.getState().activeProjectId,id);
        assert.ok(layout.getState().doc.objects.some(o=>o.piece==="excavated-water"));
        await click(named("Undo"));
        assert.deepEqual(layout.getState().doc,before);
      }
      await click(named("Connect")); await click(tile("Road Rails"));
      assert.ok(named("Install Road Fence Kit"));
      assert.equal(named("Rebuild Rails").getAttribute("aria-disabled"), "true");
      const legacy=structuredClone(before);
      const edge=legacy.objects.find(o=>o.id==="overlook-north-edge");
      Object.assign(edge,{piece:"overlook-parapet",color:"#99a6a8",size:[.4,.85,24]});
      await act(async()=>layout.setState({doc:legacy}));
      await click(named("Rebuild Rails"));
      assert.deepEqual(layout.getState().doc,before);
      assert.equal(layout.getState().past.at(-1),legacy);
      await click(named("Undo"));
      assert.deepEqual(layout.getState().doc,legacy);
      await click(named("Redo"));
      assert.deepEqual(layout.getState().doc,before);
      await click(tile("Outside bend")); await click(named("Place Here"));
      assert.equal(layout.getState().doc.objects.at(-1).piece,"rail-bend-a");
      await click(named("Undo"));
      assert.deepEqual(layout.getState().doc,before);
    });

    await t.test("Tunnel Pieces filters four kits, places each model and remembers the active kit", async () => {
      await createAPI("Tunnel lab");
      const { emptyLayout } = await load("worldBuilder/document/layoutDocument.ts");
      const before = emptyLayout(layout.getState().doc.map_id);
      await act(async () => layout.setState({doc:before,cursor:[0,0,0],past:[],future:[]}));
      await click(named("Shop")); await click(tile("All Pieces"));
      const resultIds = () => [...document.querySelectorAll('[aria-label="Piece search results"] .ww-tile')].map(tile => tile.getAttribute("aria-label"));
      const initialPieces = resultIds();
      assert.equal(initialPieces.length, 24);
      await click(named("Next pieces"));
      assert.equal(resultIds().length, 24);
      assert.notDeepEqual(resultIds(), initialPieces);
      await click(named("Previous pieces"));
      assert.deepEqual(resultIds(), initialPieces);
      await click(named("Next pieces"));
      await type(document.querySelector('[aria-label="Search world pieces"]'), "prefab-wb-highway-entrancec3");
      assert.deepEqual(resultIds(), ["Entrance C3"]);
      assert.ok(!named("Next pieces"));
      await click(named("Connect")); await click(tile("Tunnel Pieces"));
      await type(document.querySelector('[aria-label="Search world pieces"]'), "Entrance A");
      assert.ok(tile("Highway · Entrance A"));
      assert.ok(tile("Tunnel System · Entrance A"));
      await type(document.querySelector('[aria-label="Search world pieces"]'), "tunnel opening");
      await click(tile("Highway · Entrance C"));
      await click(document.querySelector(".ww-placement-controls summary"));
      const versionPicker = label => [...document.querySelectorAll(".ww-placement-controls label")]
        .find(element => element.querySelector("span")?.textContent === label).querySelector("select");
      const same = versionPicker("Same source art");
      assert.ok([...same.options].some(option => option.value === "prefab-wb-highway-entrancec3"));
      const alternative = versionPicker("Similar pieces with different art");
      await act(async () => {
        alternative.value = "prefab-wb-tunnelsystem-entrancea";
        alternative.dispatchEvent(new dom.window.Event("change", {bubbles: true}));
      });
      assert.equal(layout.getState().placing, "prefab-wb-tunnelsystem-entrancea");
      assert.deepEqual(layout.getState().doc, before);
      await click(named("Cancel placement"));
      await type(document.querySelector('[aria-label="Search world pieces"]'), "");

      await click(named("Tunnel model packs"));
      assert.match(document.body.textContent,/Avensky-Structures\.zip/);
      await click(named("Hide model packs"));
      await click(named("Drivable only"));
      for (const [family,label,id,count] of [
        ["BridgeSet","Road Tunnel Entrance","wb-bridgeset-roadtunnelentrance",9],
        ["Highway","Entrance A","wb-highway-entrancea",20],
        ["Tunnel System","Entrance A","wb-tunnelsystem-entrancea",15],
        ["Modular Segments","Underpass 1","wb-segments-underpass-1",3],
      ]) {
        await click(named(family));
        assert.equal(document.querySelectorAll(".ww-card-grid .ww-tile").length,count);
        await click(tile(label));
        assert.equal(layout.getState().placing,"prefab-" + id);
        await click(named("Place Here"));
        assert.equal(layout.getState().doc.objects.at(-1).model.asset,id);
        await click(named("Add Another"));
        assert.equal(named(family).getAttribute("aria-pressed"),"true");
        await type(document.querySelector('[aria-label="Search world pieces"]'),"No match");
        assert.ok(!tile(label));
      }
      await click(named("All families"));
      assert.equal(resultIds().length, 24);
      const firstPage = resultIds();
      await click(named("Next pieces"));
      const lastPage = resultIds();
      assert.equal(lastPage.length, 23);
      assert.equal(new Set([...firstPage, ...lastPage]).size, 47);
      for (let i = 0; i < 4; i++) await click(named("Undo"));
      assert.deepEqual(layout.getState().doc,before);
    });

    await t.test("Connect opens a scenic sweep directly and preview is reversible", async () => {
      await createAPI();
      const before = layout.getState().doc;
      const { useExcavationPreview } = await load("worldBuilder/state/excavationPreview.ts");
      await click(named("Connect")); await click(tile("Scenic Roads"));
      assert.equal(named("Sweep").getAttribute("aria-pressed"), "true");
      assert.equal(document.querySelector('[aria-label="Path length (m)"]').value, "120");
      await click(named("Preview collision cut"));
      assert.equal(useExcavationPreview.getState().preview.base, before);
      await click(named("Cancel preview"));
      assert.equal(useExcavationPreview.getState().preview, null);
      assert.equal(layout.getState().doc, before);
    });

    await t.test("Auto Trolley previews a track, cancels and undoes one complete edit", async () => {
      await createAPI();
      const { useValleyPreview: view } = await load("worldBuilder/state/excavationPreview.ts");
      const { emptyLayout } = await load("worldBuilder/document/layoutDocument.ts");
      const before = emptyLayout(layout.getState().doc.map_id);
      await act(async () => layout.setState({doc:before,cursor:[0,0,0],past:[],future:[]}));
      await click(named("Connect")); await click(tile("Auto Trolley"));
      await click(named("Preview trolley track"));
      assert.equal(view.getState().preview.base,before);
      await click(named("Cancel preview"));
      assert.equal(view.getState().preview,null);
      assert.equal(layout.getState().doc,before);
      await click(named("Preview trolley track")); await click(named("Add trolley track"));
      assert.ok(layout.getState().doc.objects.some(o=>o.piece==="trolley-track"));
      assert.equal(layout.getState().past.length,1);
      await act(async()=>layout.getState().undo());
      assert.deepEqual(layout.getState().doc,before);
    });

    await t.test("two-pin road and grass previews cancel, apply and undo independently", async () => {
      await createAPI();
      const { useValleyPreview: view } = await load("worldBuilder/state/excavationPreview.ts");
      const { emptyLayout } = await load("worldBuilder/document/layoutDocument.ts");
      const before = emptyLayout(layout.getState().doc.map_id);
      await act(async () => layout.setState({doc:before,cursor:[0,0,0],past:[],future:[]}));
      await click(named("Connect")); await click(tile("Auto Road"));
      await click(named("End · gold")); await click(named("Increase End X"));
      await click(named("Preview road"));
      assert.equal(view.getState().preview.base,before);
      assert.equal(view.getState().preview.points.at(-1)[0],4);
      await click(named("Cancel preview"));
      assert.equal(view.getState().preview,null);
      assert.equal(layout.getState().doc,before);
      await click(named("Preview road")); await click(named("Add road"));
      const built=layout.getState().doc;
      assert.ok(built.objects.some(o=>o.piece==="excavated-road"));
      assert.equal(layout.getState().past.length,1);
      await click(named("Generate")); await click(tile("Grass Creator"));
      await click(named("Dry grass")); await click(named("48 m"));
      await click(named("Preview grass"));
      assert.equal(view.getState().preview.base,built);
      await route("back");
      assert.equal(view.getState().preview,null);
      assert.equal(layout.getState().doc,built);
      await click(named("Preview grass")); await click(named("Add grass"));
      assert.equal(layout.getState().doc.objects.length,built.objects.length+1);
      assert.equal(layout.getState().doc.objects.at(-1).color,"#d4b265");
      await act(async()=>layout.getState().undo());
      assert.deepEqual(layout.getState().doc,built);
      await act(async()=>layout.getState().undo());
      assert.deepEqual(layout.getState().doc,before);
    });

    await t.test("City Parcels previews a seeded shopping district and saves a separate project",async()=>{
      const original=await createAPI(),previous=layout.getState().doc;
      await click(named("Generate"));
      await act(async()=>tile("City Parcels").focus());
      await route("activate");
      assert.equal(heading(),"City Parcels");
      const preview=()=>document.querySelector(".ww-route svg").innerHTML;
      const grid=preview();
      await click(named("Diagonal"));
      assert.notEqual(preview(),grid);
      await click(named("Grid"));
      assert.equal(preview(),grid);
      await click(named("Diagonal"));
      const furnished=preview();
      await click(named("Clear"));
      assert.notEqual(preview(),furnished);
      await click(named("Furnished"));
      assert.equal(preview(),furnished);
      await click(named("16 shops"));
      const first=preview();
      await click(named("Next mix"));
      assert.notEqual(preview(),first);
      await click(named("B1 + B2"));
      await click(named("Basement"));
      assert.equal(layout.getState().doc,previous);
      await click(named("Create separate project"));
      const fresh=await readWorldProject(projects.getState().activeProjectId);
      assert.equal(fresh.project.template,"parcels-42-4-2-garage-split-furnished-diagonal");
      const doc=fresh.document.authored_layout;
      assert.equal(doc.objects.filter(o=>o.piece==="parcel-shop").length,16);
      assert.equal(doc.objects.filter(o=>o.piece==="street-planter").length,52);
      assert.equal(doc.objects.filter(o=>o.piece==="parcel-infill").length,15);
      assert.equal(doc.objects.find(o=>o.id==="parcel-road-ns-1-1").yaw,-17);
      assert.ok(doc.objects.some(o=>o.id==="parcel-flatironnorth"));
      assert.equal(doc.spawns[0].position[1],-8);
      assert.deepEqual((await readWorldProject(original)).document.authored_layout,previous);
    });

    await t.test("A saved Regional Drive rebuilds in one edit and keeps the project and reserved bays",async()=>{
      await reset();
      const {regionalMap} = await load("worldBuilder/generation/regionalDrive.ts");
      const original = legacyRegional("airfield");
      const source = regionalMap(original);
      await act(async () => actions.createWorldProject({name:"Aster region", source, template:"regional-airfield"}));
      const id = projects.getState().activeProjectId, before = layout.getState().doc;
      await click(named("Generate"));
      await click(tile("Regional Drive"));
      await act(async () => {
        named("Rebuild this region").focus();
        routeMenuAction("activate");
        for (let attempt=0; layout.getState().doc === before && attempt<60; attempt++)
          await new Promise(resolve => setTimeout(resolve,50));
      });
      assert.notEqual(layout.getState().doc,before,"Regional rebuild committed");
      assert.equal(projects.getState().activeProjectId,id);
      assert.equal(layout.getState().past.length,1);
      const after = layout.getState().doc;
      const bayPoses = doc => doc.objects.filter(o => o.piece === "parking-bay").map(o => [o.id, o.position, o.yaw]);
      const oldBays = bayPoses(before), bays = new Map(bayPoses(after).map(pose => [pose[0], pose]));
      assert.equal(oldBays.length,64);
      assert.equal(bays.size,192);
      for (const [id,position,yaw] of oldBays) {
        const [,newPosition,newYaw] = bays.get(id);
        assert.ok(position.every((v,i) => Math.abs(v-newPosition[i]) < .00001));
        assert.equal(yaw,newYaw);
      }
      assert.equal(named("Rebuild this region"),undefined);
      await click(named("Undo"));
      assert.equal(layout.getState().doc,before);
      await click(named("Redo"));
      assert.equal(layout.getState().doc,after);
      await back();
      await act(async () => { assert.ok(await layout.getState().save()); });
      const saved=await readWorldProject(id);
      assert.equal(saved.project.template,"regional-airfield");
      assert.deepEqual(saved.document.authored_layout,after);
    });

    await t.test("Regional Drive keeps local model data out of the saved project",async()=>{
      const original=await createAPI(),previous=layout.getState().doc;
      await click(named("Generate"));
      await act(async()=>tile("Regional Drive").focus());
      await route("activate");
      assert.equal(heading(),"Regional Drive");
      assert.equal(named("Downtown").getAttribute("aria-pressed"),"true");
      await click(named("Airfield"));
      assert.equal(named("Airfield").getAttribute("aria-pressed"),"true");
      assert.equal(layout.getState().doc,previous);
      await click(named("Create separate project"));
      const fresh=await readWorldProject(projects.getState().activeProjectId);
      assert.equal(fresh.project.template,"regional-airfield");
      assert.ok(fresh.document.cell[0]>2100 && fresh.document.cell[1]>2000);
      assert.ok(fresh.document.authored_layout.objects.some(o=>o.id==="regional-block"));
      assert.ok(fresh.document.authored_layout.spawns[0].position[2]<-600);
      assert.deepEqual((await readWorldProject(original)).document.authored_layout,previous);
    });

    await t.test("Geographic District creates a separate compressed map and rejects stale or invalid street previews",async()=>{
      const original=await createAPI(),previous=layout.getState().doc;
      const {depotStreets}=await load("worldBuilder/generation/geoDistrict.ts");
      await click(named("Generate"));
      await act(async()=>tile("Geographic District").focus());
      await route("activate");
      assert.equal(heading(),"Geographic District");
      const summary=()=>document.querySelector(".ww-route-summary").textContent;
      assert.match(summary(),/4 blocks/);
      assert.match(document.querySelector(".ww-route").textContent,/20 km/);
      await click(named("45 km/h"));
      assert.match(document.querySelector(".ww-route").textContent,/30 km/);
      await click(named("65%"));await click(named("Valley"));
      await click(named("Streets only"));assert.match(summary(),/0 sites/);
      await click(named("Fill blocks"));await click(named("Next mix"));
      await click(named("Import GeoJSON"));
      const paste=async value=>act(async()=>{
        const input=document.querySelector('textarea[aria-label="Street GeoJSON"]');
        Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(input,value);
        input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
      await paste("{}");await click(named("Preview streets"));
      assert.match(document.querySelector(".ww-route-error").textContent,/FeatureCollection/);
      assert.ok(!named("Create separate project"));
      await paste(depotStreets);await click(named("Preview streets"));
      assert.match(summary(),/4 blocks/);
      await paste("replacing the draft");
      assert.ok(!named("Create separate project"));
      await click(named("Waterfront drive"));
      assert.match(summary(),/6 blocks/);
      assert.match(document.querySelector(".ww-route").textContent,/hospital/i);
      assert.ok(document.querySelector('svg title') && document.querySelector(".ww-route svg").textContent.includes("Big E"));
      await click(named("San Diego"));
      assert.match(summary(),/4 blocks/);
      assert.equal(layout.getState().doc,previous);
      await click(named("Create separate project"));
      const saved=await readWorldProject(projects.getState().activeProjectId);
      assert.match(saved.project.template,/65%.*Valley.*Mix 18/);
      assert.ok(saved.document.authored_layout.objects.some(o=>o.piece==="geo-depot"));
      assert.deepEqual((await readWorldProject(original)).document.authored_layout,previous);
    });

    await t.test("West Ridge previews against the open waterfront, preserves edits, and saves to the same project", async () => {
      const unrelated = await createAPI();
      const previous = layout.getState().doc;
      const square = "West Ridge Library Square";
      await click(named("Generate"));
      assert.equal(tile(square), undefined);
      await click(tile("Geographic District"));
      await click(named("Waterfront drive"));
      await click(named("Create separate project"));
      const id = projects.getState().activeProjectId;
      const original = layout.getState().doc;
      await click(named("Generate"));
      await click(tile(square));
      assert.ok(document.querySelector('svg[aria-label="West Ridge footprint and connections to the saved waterfront"]'));
      assert.match(document.querySelector(".ww-route").textContent, /Harbor Ridge Drive and Pacific Ridge Approach/);
      assert.equal(layout.getState().doc, original);
      await click(named("Cancel"));
      assert.equal(layout.getState().doc, original);

      const { previewWestRidge } = await load("worldBuilder/generation/westRidge.ts");
      const proposedLibrary = previewWestRidge(original).layout.objects.find(item => item.id === "west-ridge-library");
      const reservedLot = { ...proposedLibrary, id: "my-waterfront-project", name: "Workshop site" };
      await act(async () => layout.getState().commit({ ...original, objects: [...original.objects, reservedLot] }));
      const occupied = layout.getState().doc;
      await click(tile(square));
      assert.ok(document.querySelector(".ww-route [role=alert]")?.textContent);
      assert.equal(named("Add " + square), undefined, "the editor flags an occupied footprint");
      assert.equal(layout.getState().doc, occupied);
      await click(named("Back to Generate"));
      await click(named("Undo"));

      await click(tile(square));
      const edited = {
        ...original,
        objects: original.objects.map(item => item.id === "waterfront-library" ? { ...item, name: "Our Central Library" } : item),
      };
      await act(async () => layout.getState().commit(edited));
      assert.equal(named("Add " + square), undefined, "an earlier preview cannot overwrite a later edit");
      await click(named("Review updated layout"));
      const before = layout.getState().doc, undoCount = layout.getState().past.length;
      await act(async () => named("Add " + square).focus());
      await route("activate");
      assert.equal(navigation.getState().scopeId, "west-ridge");
      assert.equal(projects.getState().activeProjectId, id);
      assert.equal(layout.getState().past.length, undoCount + 1);
      const after = layout.getState().doc;
      assert.deepEqual(after.objects.slice(0, before.objects.length), before.objects);
      assert.deepEqual(after.groups.slice(0, before.groups.length), before.groups);
      assert.deepEqual(after.spawns, before.spawns);
      await click(named("Undo"));
      assert.equal(layout.getState().doc, before);
      await click(named("Redo"));
      assert.equal(layout.getState().doc, after);
      await click(named("Save"));
      assert.equal(layoutJSON((await readWorldProject(id)).document.authored_layout), layoutJSON(after));
      assert.deepEqual((await readWorldProject(unrelated)).document.authored_layout, previous);
      await act(async () => actions.returnToWorldProjects());
      await click(named("Archive"));
      await click(named("Open " + after.title));
      assert.equal(projects.getState().activeProjectId, id);
      assert.equal(layoutJSON(layout.getState().doc), layoutJSON(after));
      await click(named("Generate"));
      assert.equal(tile(square), undefined, "the saved addition can be installed only once");
    });

    await t.test("a local street file builds its own district without shipping its private properties",async()=>{
      await createAPI();await click(named("Generate"));await click(tile("Geographic District"));
      await click(named("Import GeoJSON"));
      const {depotStreets}=await load("worldBuilder/generation/geoDistrict.ts");
      const source=JSON.parse(depotStreets);
      source.features[0].properties={name:"Field Avenue",notes:"local metadata"};
      const picker=document.querySelector('.ww-route input[type="file"]');
      const chooseFile=async file=>act(async()=>{
        Object.defineProperty(picker,"files",{configurable:true,value:[file]});
        picker.dispatchEvent(new dom.window.Event("change",{bubbles:true}));
      });
      await chooseFile(new Blob([JSON.stringify(source)]));
      assert.ok(document.querySelector(".ww-route-summary"));
      await chooseFile({size:270000});
      assert.equal(document.querySelector(".ww-route textarea").value,"");
      assert.equal(document.querySelector(".ww-route-summary"),null);
      assert.match(document.querySelector(".ww-route-error").textContent,/256 KiB/);
      await chooseFile(new Blob([JSON.stringify(source)]));
      await click(named("Create separate project"));
      const saved=await readWorldProject(projects.getState().activeProjectId);
      assert.ok(saved.document.authored_layout.objects.some(o=>o.name==="Field Avenue"));
      assert.doesNotMatch(JSON.stringify(saved),/local metadata|geo-depot/);
    });

    await t.test("Water Crossings previews the profile and creates a separate deep lake project",async()=>{
      const original=await createAPI(), previous=layout.getState().doc;
      await click(named("Generate"));
      await act(async()=>tile("Water Crossings").focus());
      await route("activate");
      assert.equal(heading(),"Water Crossings");
      const preview=()=>document.querySelector(".ww-route svg").innerHTML;
      const before=preview();
      await click(named("Tunnel")); await click(named("60 m"));
      await click(named("72 m")); await click(named("6%"));
      assert.notEqual(preview(),before);
      assert.match(document.querySelector(".ww-route-summary").textContent,/64 m above water/);
      assert.equal(layout.getState().doc,previous);
      await click(named("Create separate project"));
      const fresh=await readWorldProject(projects.getState().activeProjectId);
      assert.equal(fresh.project.template,"crossings-72-60-6-Tunnel-Marina");
      assert.ok(fresh.document.authored_layout.groups.some(g=>g.id==="marina"));
      assert.equal(fresh.document.authored_layout.spawns[0].position[2],422.25);
      assert.deepEqual((await readWorldProject(original)).document.authored_layout,previous);
    });

    await t.test("an open crossing can preview, cancel, apply and undo its shoreline in place",async()=>{
      const {useValleyPreview}=await load("worldBuilder/state/excavationPreview.ts");
      await createAPI();
      await click(named("Generate"));await click(tile("Water Crossings"));
      const picture=()=>document.querySelector(".ww-route svg").innerHTML;
      const marina=picture();
      await click(named("Open"));
      assert.notEqual(picture(),marina);
      await click(named("72 m"));await click(named("Tunnel"));await click(named("Create separate project"));
      const id=projects.getState().activeProjectId,before=layout.getState().doc;
      await click(named("Generate"));await click(tile("Water Crossings"));
      await click(named("Wooded"));await click(named("Preview shoreline"));
      assert.equal(useValleyPreview.getState().preview.base,before);
      assert.equal(layout.getState().doc,before);
      await click(named("Cancel shoreline preview"));
      assert.equal(useValleyPreview.getState().preview,null);
      await click(named("Preview shoreline"));await click(named("Apply shoreline"));
      assert.equal(useValleyPreview.getState().preview,null);
      const after=layout.getState().doc;
      assert.equal(projects.getState().activeProjectId,id);
      assert.deepEqual(after.spawns,before.spawns);
      assert.ok(after.groups.some(g=>g.id==="headlands") && !after.groups.some(g=>g.id==="marina"));
      await act(async()=>layout.getState().undo());
      assert.deepEqual(layout.getState().doc,before);
    });

    await t.test("Downtown Circuit changes the neighborhood preview and saves a separate project",async()=>{
      const original=await createAPI(), previous=layout.getState().doc;
      await click(named("Generate"));
      await act(async()=>tile("Downtown Circuit").focus());
      await route("activate");
      assert.equal(heading(),"Downtown Circuit");
      assert.equal(named("Basement").getAttribute("aria-pressed"),"true");
      assert.equal(named("B1 + B2").getAttribute("aria-pressed"),"true");
      const preview=()=>document.querySelector(".ww-route svg").innerHTML;
      const first=preview();
      await click(named("Next mix"));
      assert.notEqual(preview(),first);
      await click(named("Previous mix"));
      assert.equal(preview(),first);
      await click(named("Starting grid")); await click(named("B1"));
      assert.equal(document.querySelector(".ww-route svg circle").getAttribute("cy"),"-122");
      assert.match(document.querySelector(".ww-route-summary").textContent,/64 spaces · Mix 41/);
      assert.equal(layout.getState().doc,previous);
      await click(named("Create separate project"));
      const fresh=await readWorldProject(projects.getState().activeProjectId);
      assert.equal(fresh.project.template,"downtown-41-1-grid");
      assert.equal(fresh.document.authored_layout.spawns[0].position[1],0);
      assert.ok(fresh.document.authored_layout.objects.some(o=>o.id==="downtown-start"));
      assert.deepEqual((await readWorldProject(original)).document.authored_layout,previous);
    });

    await t.test("Airfield Circuit previews the start and saves an independent Free Drive map", async () => {
      const original=await createAPI(), previous=layout.getState().doc;
      await click(named("Generate"));
      await act(async()=>tile("Airfield Circuit").focus());
      await route("activate");
      assert.equal(heading(),"Airfield Circuit");
      assert.equal(named("Rooftop").getAttribute("aria-pressed"),"true");
      assert.equal(named("5 levels").getAttribute("aria-pressed"),"true");
      const marker=()=>document.querySelector(".ww-route svg circle").getAttribute("cy");
      assert.equal(marker(),"-42");
      await click(named("Starting grid")); await click(named("3 levels"));
      assert.equal(marker(),"-122");
      assert.match(document.querySelector(".ww-route-summary").textContent,/96 spaces/);
      assert.equal(layout.getState().doc,previous);
      await click(named("Create separate project"));
      const fresh=await readWorldProject(projects.getState().activeProjectId);
      assert.equal(fresh.project.template,"airfield-3-grid");
      assert.equal(fresh.document.authored_layout.spawns[0].position[1],0);
      assert.ok(fresh.document.authored_layout.objects.some(o=>o.id==="airfield-start"));
      assert.deepEqual((await readWorldProject(original)).document.authored_layout,previous);
    });

    await t.test("airport and downtown parking preserve the source project and attach in one edit", async () => {
      const original=await createAPI();
      const previous=layout.getState().doc;
      await click(named("Generate")); await click(tile("Parking Structure"));
      assert.equal(heading(),"Parking Structure");
      await click(named("Airport"));
      assert.equal(named("5 above ground").getAttribute("aria-pressed"),"true");
      await click(named("Downtown"));
      assert.equal(named("B1 + B2").getAttribute("aria-pressed"),"true");
      await click(named("4 above ground"));
      await click(named("Create separate project"));
      const fresh=await readWorldProject(projects.getState().activeProjectId);
      assert.equal(fresh.project.template,"parking-4-2");
      assert.equal(fresh.document.authored_layout.objects.filter(o=>o.piece==="parking-bay").length,192);
      assert.deepEqual((await readWorldProject(original)).document.authored_layout,previous);

      await createAPI("Street test");
      const { colliderBox }=await load("worldBuilder/generation/excavation.ts");
      const { emptyLayout }=await load("worldBuilder/document/layoutDocument.ts");
      const { useValleyPreview: view }=await load("worldBuilder/state/excavationPreview.ts");
      const before={...emptyLayout(layout.getState().doc.map_id),repeat:false,
        objects:[colliderBox("access","road",[0,-.3,0],[10,.3,90])]};
      await act(async()=>layout.setState({doc:before,past:[],future:[]}));
      await click(named("Generate")); await click(tile("Parking Structure"));
      await click(named("Preview at road end")); await click(named("Next site"));
      assert.equal(view.getState().preview.index,1);
      await route("back");
      assert.equal(view.getState().preview,null);
      assert.equal(layout.getState().doc,before);
      await click(named("Preview at road end")); await click(named("Add garage"));
      assert.equal(heading(),"Spiral Plaza");
      assert.equal(layout.getState().past.length,1);
      await act(async()=>layout.getState().undo());
      assert.deepEqual(layout.getState().doc,before);
    });

    await t.test("grow and connect separately with independent undo steps", async () => {
      const project = await createAPI();
      await click(named("Generate")); await click(tile("City grid"));
      await click(named("Add to this map")); await click(named("Separate"));
      await click(named("Add City grid"));
      const separate = layout.getState().doc;
      await click(named("Connect")); await click(tile("Connect districts"));
      await click(named("From Harbor district")); await click(named("Preview road link"));
      assert.equal(layout.getState().doc,separate);
      await click(named("Add road link"));
      const joined = layout.getState().doc;
      assert.ok(joined.groups.some(g=>g.id==="link-1"));
      assert.equal(projects.getState().activeProjectId,project);
      await click(named("Undo")); assert.deepEqual(layout.getState().doc,separate);
      await click(named("Redo")); assert.deepEqual(layout.getState().doc,joined);
    });

    await t.test("river review, Back, one-step undo and save keep the original project intact", async () => {
      const original = await createAPI();
      const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
      const openValley = async () => { await click(named("Generate")); await click(tile("River Valley")); };
      await openValley();
      await click(named("Review valley"));
      assert.equal(layout.getState().doc.map_id,"harbor_loop");
      await click(named("Create River Valley"));
      const id = projects.getState().activeProjectId;
      assert.notEqual(id,original);
      const before = layout.getState().doc;
      assert.ok(before.valley);
      await openValley();
      await click(named("Increase River width"));
      await click(named("Pin"));
      await click(named("Upstream"));
      await click(named("Review valley"));
      assert.equal(layout.getState().doc,before);
      assert.equal(useValleyPreview.getState().preview.base,before);
      await back();
      assert.equal(useValleyPreview.getState().preview,null);
      assert.equal(layout.getState().doc,before);
      await click(named("Review valley"));
      await click(named("Apply changes"));
      const after = layout.getState().doc;
      assert.equal(after.valley.points[4].width,before.valley.points[4].width+2);
      assert.equal(after.valley.points[4].pinned,true);
      assert.equal(after.valley.crossing,2);
      assert.equal(useValleyPreview.getState().preview,null);
      await click(named("Undo"));
      assert.deepEqual(layout.getState().doc,before);
      await click(named("Redo"));
      assert.deepEqual(layout.getState().doc,after);
      await click(named("Save"));
      assert.deepEqual((await readWorldProject(id)).document.authored_layout,after);
      assert.equal((await readWorldProject(original)).document.map_id,"harbor_loop");
    });

    await t.test("placing a catalog piece in a building adds ownership and geometry in one undo step", async () => {
      await createAPI(); await enterWorkshop();
      const before = layout.getState().doc, history = layout.getState().past.length;
      await click(named("Add Object"));
      await click(tile("Wall panel"));
      assert.equal(layout.getState().placing, "wall");
      assert.equal(layout.getState().doc, before, "choosing a picture only starts placement");
      await click(named("Place Here"));
      const placed = layout.getState().doc, added = placed.objects.filter(object => !before.objects.some(old => old.id === object.id));
      assert.equal(added.length, 1);
      assert.equal(layout.getState().past.length, history + 1);
      assert.ok(scopeObjects(placed, "harbor-workshop").some(object => object.id === added[0].id));
      await click(named("Undo"));
      assert.deepEqual(layout.getState().doc, before, "one Undo removes both the object and its membership");
      assert.equal(layout.getState().past.length, history);
      await click(named("Redo"));
      assert.deepEqual(layout.getState().doc, placed);
    });

    await t.test("controller tab, directional focus, activation and Back each have one active owner", async () => {
      await createAPI();
      const before = layoutJSON(layout.getState().doc);
      for (const [action, tab] of [["next_tab", "Generate"], ["next_tab", "Connect"], ["previous_tab", "Generate"], ["back", "World"], ["previous_tab", "Test"], ["back", "World"]]) {
        await route(action); assert.equal(selectedTab(), tab);
      }
      const district = tile("Harbor district");
      await act(async () => district.focus());
      await route("right");
      assert.equal(document.activeElement.getAttribute("aria-label"), "Add district");
      assert.equal(navigation.getState().scopeId, null, "focus movement does not enter an area");
      await route("left"); await route("activate");
      assert.equal(navigation.getState().scopeId, "harbor-district");
      for (const id of ["workshop-block", "harbor-workshop"]) {
        const group = layout.getState().doc.groups.find(group => group.id === id);
        await act(async () => tile(group.name).focus());
        await route("activate"); assert.equal(navigation.getState().scopeId, id);
      }
      await route("next_tab");
      await route("back");
      assert.equal(selectedTab(), "World");
      assert.equal(navigation.getState().scopeId, "harbor-workshop", "Back exits the section before its geographic parent");
      await route("back");
      assert.equal(navigation.getState().scopeId, "workshop-block");
      assert.equal(layoutJSON(layout.getState().doc), before, "navigation does not edit the document");
    });

    await t.test("scrolling a picture tile cannot activate it and a following intentional tap enters once", async () => {
      await createAPI();
      const before = layout.getState().doc, card = tile("Harbor district"), picture = card.querySelector("canvas");
      assert.ok(picture, "the scope tile uses a real geometry picture");
      await act(async () => {
        pointer(picture, "pointerdown", 40, 60);
        pointer(picture, "pointermove", 40, 72);
        card.closest(".ww-panel-scroll").dispatchEvent(new dom.window.Event("scroll", { bubbles: true }));
        pointer(picture, "pointerup", 40, 72);
        pointer(picture, "click", 40, 72);
      });
      assert.equal(navigation.getState().scopeId, null);
      assert.equal(card.hasAttribute("data-pressing"), false);
      assert.equal(layout.getState().doc, before);
      let entries = 0;
      const unsubscribe = navigation.subscribe((next, previous) => { if (next.scopeId !== previous.scopeId) entries++; });
      try {
        await act(async () => {
          pointer(picture, "pointerdown", 40, 60);
          pointer(picture, "pointerup", 42, 61);
          pointer(picture, "click", 42, 61);
        });
        assert.equal(navigation.getState().scopeId, "harbor-district");
        assert.equal(entries, 1);
        assert.equal(layout.getState().doc, before);
      } finally { unsubscribe(); }
    });

    await t.test("cancelling area and object deletion retains membership, geometry and undo history", async () => {
      await createAPI(); await enterWorkshop();
      await act(async () => layout.getState().commit({ ...layout.getState().doc, title: "Deletion guard" }, "World renamed"));
      const before = layoutJSON(layout.getState().doc), history = layout.getState().past.length;
      await click(named("Manage Area"));
      await click(named("Remove Area", document.querySelector('[role="dialog"]')));
      assert.equal(document.querySelector('[role="dialog"] h2').textContent, "Remove Area");
      assert.equal(document.querySelector(".ww-panel-scroll").hasAttribute("inert"), true);
      for (const [key, code] of [["z", "KeyZ"], ["y", "KeyY"], ["s", "KeyS"]]) {
        await act(async () => named("Cancel", document.querySelector('[role="dialog"]')).dispatchEvent(
          new dom.window.KeyboardEvent("keydown", { key, code, ctrlKey: true, bubbles: true, cancelable: true })));
        assert.equal(layoutJSON(layout.getState().doc), before, "editor shortcuts cannot change a pending deletion target");
        assert.equal(layout.getState().past.length, history);
      }
      await click(named("Cancel", document.querySelector('[role="dialog"]')));
      assert.equal(document.querySelector('[role="dialog"]'), null);
      assert.equal(navigation.getState().scopeId, "harbor-workshop");
      await click(named("Workshop floor"));
      await click(named("Edit Object"));
      await click(named("Delete"));
      assert.equal(document.querySelector('[role="dialog"] h2').textContent, "Delete object?");
      await route("back");
      assert.equal(document.querySelector('[role="dialog"]'), null, "controller Back cancels the pending deletion");
      assert.equal(layout.getState().selected, "workshop-floor");
      assert.equal(layoutJSON(layout.getState().doc), before);
      assert.equal(layout.getState().past.length, history);
    });
    await t.test("the shared theme leaves the draft intact while garage placement, visibility and collision use the current inspector", async () => {
      await createAPI();
      const { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts");
      const { UI_THEMES } = await load("theme/catalog.ts");
      const { useEditorPreferences: editor } = await load("worldBuilder/state/editorPreferences.ts");
      const key = "avenlab-world-editor-preferences-v1";
      const saved = { inspector: "compact", detail: "low", chunkGuide: false };
      localStorage.setItem(key, JSON.stringify({ version: 0, state: { ...saved, libraryVisible: false } }));
      await act(async () => editor.persist.rehydrate());
      assert.equal(editor.getState().inspector, saved.inspector);
      assert.equal(editor.getState().detail, saved.detail);
      const before = layout.getState().doc;
      const workspace = document.querySelector('[aria-label="World layout editor"]');
      await act(async () => prefs.getState().update({ theme: "forest" }));
      assert.equal(workspace.style.getPropertyValue("--le-green"), UI_THEMES.forest.accent);
      assert.equal(JSON.parse(localStorage.getItem("avenlab-preferences-v1")).state.theme, "forest");
      assert.equal(layout.getState().doc, before);

      await click(named("Shop"));
      await click(tile("All Pieces"));
      await type(document.querySelector('[aria-label="Search world pieces"]'), "prefab-selection_garage");
      await click(tile("Selection-screen garage"));
      assert.equal(layout.getState().placing, "prefab-selection_garage");
      assert.equal(layout.getState().doc, before);
      await click(named("Place Here"));
      const id = layout.getState().selected;
      const garage = () => layout.getState().doc.objects.find(object => object.id === id);
      assert.equal(garage().model.asset, "selection_garage");
      assert.equal(layout.getState().doc.objects.length, before.objects.length + 1);
      await click(named("Details"));
      const field = label => document.querySelector(`#world-inspector [aria-label="${label}"]`);
      await click(field("Show garage roof"));
      assert.equal(garage().model.visible.roof, false);
      await click(named("Undo"));
      assert.equal(garage().model.visible.roof, true);
      await click(field("Garage walls collision"));
      assert.equal(garage().model.collision.walls, false);
      await click(field("Focus selected piece"));
      assert.equal(layout.getState().focus, "selected");
      await act(async () => layout.setState({ view: "plan" }));
      await click(named("snapping", document.querySelector("#world-inspector")));
      await click(field("Show chunk guide"));
      assert.deepEqual(JSON.parse(localStorage.getItem(key)).state, { ...saved, chunkGuide: true });
      assert.equal(document.querySelectorAll("svg.layout-plan text").length, 4);
    });
    assert.deepEqual(unexpectedRequests, [], "local navigation and edits never request a live-server operation or GLB");
  } finally {
    await act(async () => root?.unmount());
    await vite?.close();
    dom.window.close();
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
});
