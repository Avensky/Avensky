import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";

test("mobile world tools edit one transform at a time and preserve draft ownership", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  class OffscreenObserver { observe() {} unobserve() {} disconnect() {} }
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, IntersectionObserver: OffscreenObserver,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () { return this.closest("[hidden]") ? [] : [new dom.window.DOMRect(0, 0, 120, 60)]; };
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({ appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { WorldTransformControls } = await load("worldBuilder/components/WorldTransformControls.tsx");
    const { LayeredWorldEditor } = await load("worldBuilder/panels/LayeredWorldEditor.tsx");
    const { SectorStreetReview } = await load("worldBuilder/panels/SectorStreetReview.tsx");
    const { useLayoutStore: layout } = await load("worldBuilder/state/layoutStore.ts");
    const { useBuilderStore: builder } = await load("worldBuilder/state/builderStore.ts");
    const { activateWorldProject, persistWorldProject, readWorldProject,
      useWorldProjectStore: projects } = await load("worldBuilder/state/worldProjectStore.ts");
    const { makeWorldProject } = await load("worldBuilder/state/worldProjectStorage.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { worldFocusTarget, moveWorldFocus, visibleWorldControls } = await load("worldBuilder/state/worldMenuActions.ts");
    const { emptyLayout, addPiece, layoutJSON } = await load("worldBuilder/document/layoutDocument.ts");
    root = createRoot(document.getElementById("root"));
    const named = name => [...document.querySelectorAll('[role="button"],button')]
      .find(element => (element.getAttribute("aria-label") ?? element.textContent.replace(/\s+/g, " ").trim()) === name);
    const click = async name => {
      const control = typeof name === "string" ? named(name) : name;
      assert.ok(control, "expected control: " + name);
      await act(async () => control.click());
    };
    const route = action => act(async () => window.dispatchEvent(new dom.window.CustomEvent("avenlab:panel-action", { detail: action })));
    const reset = async placement => {
      await act(async () => root.render(null));
      const doc = addPiece(emptyLayout("mobile-tools"), "wall", [2, 0, 3], 0);
      await act(async () => {
        layout.setState({ doc, saved: doc, projectId: null, past: [], future: [], selected: placement ? null : doc.objects[0].id,
          selectedSpawn: null, placing: placement ? "wall" : null, cursor: [0, 0, 0], placementYaw: 0,
          snap: .5, angleSnap: 15, magnet: false, placementLevel: "ground", view: "3d", tool: "select" });
        root.render(h(WorldTransformControls, { placement }));
      });
      return doc;
    };

    await t.test("placement height, rotation and snapping change only the preview", async () => {
      const doc = await reset(true);
      assert.equal(document.querySelector('.ww-transform').dataset.mode, "move");
      assert.equal(named("Placement size"), undefined);
      await click("Increase placement Y");
      assert.deepEqual(layout.getState().cursor, [0, .5, 0]);
      await click("Placement rotate");
      assert.equal(named("Increase placement Y"), undefined, "only the selected transform is shown");
      await click("Rotate placement right");
      assert.equal(layout.getState().placementYaw, 15);
      await click("Adjust placement snap");
      const moveStep = document.querySelector('select[aria-label="Move step"]');
      await act(async () => moveStep.focus());
      await act(async () => moveWorldFocus(document.getElementById("root"), "left"));
      assert.equal(layout.getState().snap, .25, "controller can adjust the step without typing");
      const level = document.querySelector('select[aria-label="Placement construction level"]');
      await act(async () => { level.value = "floor2"; level.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
      assert.equal(layout.getState().cursor[1], 8);
      assert.equal(layout.getState().doc, doc);
      assert.equal(layout.getState().past.length, 0);
    });

    await t.test("object Move, Rotate and Size use independent undoable document edits", async () => {
      const before = await reset(false), id = layout.getState().selected;
      assert.equal(layout.getState().tool, "translate", "the initial Move layer owns the move gizmo");
      await click("Increase position X");
      assert.equal(layout.getState().doc.objects.find(object => object.id === id).position[0], 2.5);
      await click("Object rotate");
      assert.equal(layout.getState().tool, "rotate");
      assert.equal(named("Increase position X"), undefined);
      await click("Rotate object right");
      assert.equal(layout.getState().doc.objects.find(object => object.id === id).yaw, 15);
      await click("Object size");
      assert.equal(layout.getState().tool, "scale");
      assert.equal(named("Rotate object right"), undefined);
      await click("Increase size Z");
      assert.equal(layout.getState().doc.objects.find(object => object.id === id).size[2], before.objects[0].size[2] + .5);
      assert.equal(layout.getState().past.length, 3);
      await act(async () => { layout.getState().undo(); layout.getState().undo(); layout.getState().undo(); });
      assert.equal(layoutJSON(layout.getState().doc), layoutJSON(before));
    });

    await t.test("locked objects cannot be nudged, rotated or resized", async () => {
      const before = await reset(false);
      const doc = { ...before, objects: before.objects.map(object => ({ ...object, locked: true })) };
      await act(async () => layout.setState({ doc, saved: doc }));
      for (const [mode, action] of [["Object move", "Increase position X"], ["Object rotate", "Rotate object right"], ["Object size", "Increase size Z"]]) {
        await click(mode);
        assert.equal(named(action).getAttribute("aria-disabled"), "true");
        await click(action);
        assert.equal(layout.getState().doc, doc);
      }
      assert.equal(layout.getState().past.length, 0);
    });

    await t.test("directional focus follows visible tile geometry and adapts after rotation", () => {
      const controls = [0, 1, 2, 3].map(() => document.createElement("button"));
      let bounds = [[0, 0], [120, 0], [0, 100], [120, 100]];
      controls.forEach((control, index) => { control.getBoundingClientRect = () => new dom.window.DOMRect(...bounds[index], 100, 80); });
      assert.equal(worldFocusTarget(controls, controls[0], "right"), controls[1]);
      assert.equal(worldFocusTarget(controls, controls[0], "down"), controls[2]);
      assert.equal(worldFocusTarget(controls, controls[3], "left"), controls[2]);
      bounds = [[0, 0], [0, 100], [0, 200], [0, 300]];
      assert.equal(worldFocusTarget(controls, controls[0], "down"), controls[1]);
      assert.equal(worldFocusTarget(controls, undefined, "down"), controls[0]);
      assert.equal(worldFocusTarget([], undefined, "down"), undefined);
    });

    await t.test("Connect opens street kits inside the inspector and Back preserves the selected draft", async () => {
      const before = await reset(false);
      const selected = layout.getState().selected;
      await act(async () => {
        builder.setState({ doc: null, loadingMap: null });
        ui.setState({ screen: "main", overlay: "world_builder", isModeLoading: false });
        root.render(h(LayeredWorldEditor));
      });
      await click(document.getElementById("world-tab-connect"));
      await click("Street Kits");
      const picker = document.querySelector(".ww-scene-kit select");
      assert.equal(picker.value, "roundabout");
      assert.ok(picker.querySelector('option[value="street-access-2"]'));
      assert.deepEqual([...picker.querySelectorAll("optgroup")].map(g => g.label),
        ["Street junctions", "Street access and parking"]);
      await route("back");
      assert.ok(named("Street Kits"));
      assert.equal(layout.getState().doc, before);
      assert.equal(layout.getState().selected, selected);
      assert.equal(layout.getState().past.length, 0);
      await act(async () => layout.setState({ cursor: [100, 0, 100] }));
      await click("Street Kits");
      const street = document.querySelector(".ww-scene-kit select");
      await act(async () => {
        street.value = "street-access-2";
        street.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      });
      await click("Preview on plan");
      assert.ok(named("Place scene"), document.querySelector(".ww-route-error")?.textContent);
      assert.equal(layout.getState().doc, before);
      const frontage = document.querySelector("[data-connection-id]");
      const drivewayId = frontage.dataset.connectionId;
      assert.match(frontage.textContent, /Driveway mouth · 6.4 m wide/);
      assert.match(frontage.textContent, /outward 90°/);
      await click("Adjust placement");
      assert.equal(document.querySelector("[data-connection-id]"), null);
      assert.equal(layout.getState().past.length, 0);
      await click("Preview on plan");
      await click("Place scene");
      const placed = layout.getState().doc;
      assert.equal(layout.getState().past.length, 1);
      const { parseLayoutText } = await load("worldBuilder/document/layoutDocument.ts");
      assert.deepEqual(parseLayoutText(layoutJSON(placed)), placed);
      const reopened = parseLayoutText(layoutJSON(placed));
      const savedStreet = reopened.objects.find(item => item.piece === "section-street-2" &&
        reopened.groups.at(-1).objectIds.includes(item.id));
      assert.equal(drivewayId, savedStreet.id + ":driveway");
      await act(async () => layout.getState().undo());
      assert.deepEqual(layout.getState().doc, before);
    });

    await t.test("Connect and Review retain the reopened street driveway handoff without adding focus stops", async () => {
      const before = await reset(false);
      const { placeSceneKit } = await load("worldBuilder/generation/sceneKits.ts");
      const { layoutJSON, parseLayoutText } = await load("worldBuilder/document/layoutDocument.ts");
      const placed = placeSceneKit(before, "street-access-2", null, [100, 4, 200], 37);
      const reopened = parseLayoutText(layoutJSON(placed.layout));
      const group = reopened.groups.find(entry => entry.id === placed.groupId);
      const street = reopened.objects.find(item => group.objectIds.includes(item.id) &&
        item.piece === "section-street-2");
      const bytes = layoutJSON(reopened);
      await act(async () => {
        layout.setState({ doc: reopened, saved: reopened, selected: street.id,
          placing: null, past: [], future: [] });
        builder.setState({ doc: null, loadingMap: null });
        ui.setState({ screen: "main", overlay: "world_builder", isModeLoading: false });
        root.render(h(LayeredWorldEditor));
      });

      const entrance = () => document.querySelector('[aria-label="Driveway entrance"]');
      const assertReadOnlySocketTraversal = async () => {
        const socketList = document.querySelector('[aria-label="Other saved street connections"]');
        assert.ok(socketList);
        assert.equal(socketList.querySelector(
          'a[href],[role="button"],[role="tab"],button,input,select,textarea,[tabindex]',
        ), null, "saved sockets remain display-only for keyboard traversal");
        const controls = visibleWorldControls(document.getElementById("root"));
        assert.equal(controls.some(control => socketList.contains(control)), false,
          "saved sockets remain outside the shared keyboard and controller control list");
        controls[0].focus();
        const visited = [];
        for (let index = 0; index < controls.length; index += 1) {
          visited.push(document.activeElement);
          await act(async () => moveWorldFocus(document.getElementById("root"), "down"));
        }
        assert.equal(new Set(visited).size, controls.length,
          "controller traversal still reaches every actual control exactly once");
        assert.equal(visited.some(control => socketList.contains(control)), false);
      };
      await click(document.getElementById("world-tab-connect"));
      assert.equal(entrance().dataset.connectionId, street.id + ":driveway");
      assert.equal(document.querySelectorAll('[aria-label="Other saved street connections"] [data-connection-id]').length, 4);
      assert.match(entrance().textContent, /6\.4 m wide · Heading 127\.0°/);
      assert.match(entrance().textContent, /X 103\.16 · Y 4\.00 · Z 197\.62 m/);
      await assertReadOnlySocketTraversal();
      await click(document.getElementById("world-tab-review"));
      assert.equal(entrance().dataset.connectionId, street.id + ":driveway");
      assert.equal(document.querySelectorAll('[aria-label="Other saved street connections"] [data-connection-id]').length, 4);
      await assertReadOnlySocketTraversal();

      const aisle = reopened.objects.find(item => item.id === group.id + "-6");
      await act(async () => layout.setState({ selected: aisle.id }));
      assert.equal(entrance().dataset.connectionId, street.id + ":driveway",
        "selecting the saved parking aisle focuses the same entrance");
      const alley = reopened.objects.find(item => item.id === group.id + "-15");
      await act(async () => layout.setState({ selected: alley.id }));
      const alleyDetails = document.querySelector('[aria-label="Service alley connection"]');
      assert.equal(alleyDetails.dataset.connectionId, alley.id + ":alley:start");
      assert.equal(document.querySelectorAll('[aria-label="Other saved street connections"] [data-connection-id]').length, 4);
      await assertReadOnlySocketTraversal();
      assert.equal(layoutJSON(layout.getState().doc), bytes);
      assert.equal(layout.getState().selected, alley.id);
      assert.equal(layout.getState().placing, null);
      assert.equal(layout.getState().past.length, 0);
    });

    for (const [kit, approachCount] of [["street-access-2", 0], ["cul-de-sac", 1], ["roundabout", 3], ["circle-y", 3], ["circle-t", 3], ["circle-five", 5]]) {
      const label = approachCount ? "approach" : "entrance";
      await t.test(`saved ${kit} sector review follows manifest revisions, focus, undo and reopen`, async () => {
        await act(async () => root.render(null));
        const { emptyLayout } = await load("worldBuilder/document/layoutDocument.ts");
        const { placeSceneKit } = await load("worldBuilder/generation/sceneKits.ts");
        const { selectedRoadAccess } = await load("worldBuilder/generation/selectedRoadAccess.ts");
        const projectId = "review-" + kit;
        const placed = placeSceneKit(emptyLayout("binational_practice"), kit, null, [0, 4, 0], 0);
        const placedGroup = placed.layout.groups.find(entry => entry.id === placed.groupId);
        const turningStreet = kit === "cul-de-sac" || kit === "roundabout";
        const placedStreet = placed.layout.objects.find(item => placedGroup.objectIds.includes(item.id) &&
          (turningStreet ? item.terrain?.traffic === "street-approach"
            : item.piece.startsWith("section-street-") && item.position[0] <= 10));
        const westIds = placed.layout.objects.filter(item => item.position[0] <= 10).map(item => item.id);
        const eastIds = placed.layout.objects.filter(item => item.position[0] > 10).map(item => item.id);
        const hash = letter => letter.repeat(64);
        const manifest = { format:"avensky-regional-manifest", version:3, world_id:"sd_baja",
          map_id:placed.layout.map_id, source_hash:hash("f"), sectors:[
            {id:"u4-west",bounds:[-128,-128,10,128],object_ids:westIds,dependencies:[],source_hash:hash("1")},
            {id:"u4-east",bounds:[10,-128,128,128],object_ids:eastIds,dependencies:[placedStreet.id],source_hash:hash("2")},
          ], shared_features:[{object_id:placedStreet.id,owner_sector_id:"u4-west",sector_ids:["u4-west","u4-east"]}] };
        const source = { schema_version:2, map_id:placed.layout.map_id,
          coordinate_system:{units:"meters",up_axis:"y",forward_axis:"-z"}, cell:[512,512],
          surface:{road_y:4}, layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},
          visuals:[], roads:[], buildings:[], authored_layout:placed.layout, regional_manifest:manifest };
        const stored = await persistWorldProject(makeWorldProject({name:placed.layout.title,source,layout:placed.layout},
          {id:projectId}));
        const opened = stored.document.authored_layout;
        const group = opened.groups.find(entry => entry.id === placed.groupId);
        const street = opened.objects.find(item => item.id === placedStreet.id);
        const originalGroup = structuredClone(group);
        const sockets = selectedRoadAccess(opened, street.id);
        assert.equal(sockets && "approaches" in sockets ? sockets.approaches.length : sockets?.connections.length ?? 0,
          sockets && "approaches" in sockets ? approachCount : 5);
        await act(async () => {
          activateWorldProject(stored.project);
          layout.setState({ doc:opened, saved:opened, projectId, selected:street.id,
            placing:null, past:[], future:[] });
          root.render(h(SectorStreetReview,{doc:opened,source,streetId:street.id}));
        });
        await click(`Preview saved ${label}`);
        assert.ok(named(`Apply reviewed ${label}`));
        assert.equal(document.querySelector('[aria-label="Saved sector review"]').dataset.sectorId,"u4-west");

        const revisedSource = structuredClone(source);
        revisedSource.regional_manifest.source_hash = hash("e");
        await act(async () => root.render(h(SectorStreetReview,
          {doc:opened,source:revisedSource,streetId:street.id})));
        await act(async () => new Promise(resolve => requestAnimationFrame(resolve)));
        assert.equal(named(`Apply reviewed ${label}`),undefined,"manifest revision change cancels the open review");
        assert.match(document.querySelector('[role="alert"]').textContent,/Project or sector revision changed/);
        assert.equal(document.activeElement.getAttribute("aria-label"),"Reviewed street name");
        assert.equal(layout.getState().past.length,0);

        const renamed = document.querySelector('input[aria-label="Reviewed street name"]');
        await act(async () => {
          Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set
            .call(renamed,"Harbor approach");
          renamed.dispatchEvent(new dom.window.Event("input", { bubbles:true }));
        });
        await click(`Preview saved ${label}`);
        await click("Cancel review");
        await act(async () => new Promise(resolve => requestAnimationFrame(resolve)));
        assert.equal(document.activeElement.getAttribute("aria-label"),"Reviewed street name");
        assert.equal(layout.getState().past.length,0,"cancelling remains outside undo history");
        await click(`Preview saved ${label}`);
        named(`Apply reviewed ${label}`).focus();
        await click(`Apply reviewed ${label}`);
        await act(async () => new Promise(resolve => requestAnimationFrame(resolve)));
        assert.equal(document.activeElement.getAttribute("aria-label"), "Reviewed street name");
        assert.equal(layout.getState().doc.objects.find(item => item.id === street.id).name,"Harbor approach");
        assert.equal(layout.getState().past.length,1);
        assert.equal(layout.getState().selected,street.id);
        assert.deepEqual(layout.getState().doc.groups.find(entry => entry.id === group.id),originalGroup);
        assert.deepEqual(layout.getState().doc.objects.find(item => item.id === street.id), { ...street, name:"Harbor approach" });
        assert.equal(revisedSource.regional_manifest.source_hash,hash("e"),"review never revises the manifest");

        await act(async () => {
          builder.setState({doc:revisedSource,saved:revisedSource,projectId,loadingMap:null});
          root.render(h(LayeredWorldEditor));
        });
        await click("Undo");
        assert.equal(layout.getState().doc.objects.find(item => item.id === street.id).name,street.name);
        await click("Redo");
        assert.equal(layout.getState().doc.objects.find(item => item.id === street.id).name,"Harbor approach");
        await act(async () => {
          named("Save").click();
          await new Promise(resolve => setTimeout(resolve,20));
        });
        const reopened = await readWorldProject(projectId);
        const reopenedLayout = reopened.document.authored_layout;
        assert.equal(reopenedLayout.objects.find(item => item.id === street.id).name,"Harbor approach");
        assert.deepEqual(reopenedLayout.groups.find(entry => entry.id === group.id),originalGroup);
        assert.deepEqual(selectedRoadAccess(reopenedLayout, street.id), sockets);
        assert.deepEqual(reopened.document.regional_manifest, revisedSource.regional_manifest);

        await act(async () => {
          builder.setState({doc:reopened.document,saved:reopened.document,projectId,loadingMap:null});
          layout.setState({doc:reopenedLayout,saved:reopenedLayout,projectId,selected:street.id,
            placing:null,past:[],future:[]});
        });
        const socketId = street.id + ("approaches" in sockets ? ":road" : ":driveway");
        await click(document.getElementById("world-tab-connect"));
        assert.equal(document.querySelector("[data-connection-id]").dataset.connectionId, socketId);
        await click(document.getElementById("world-tab-review"));
        assert.equal(document.querySelector('[aria-label="Saved sector review"]').dataset.manifestRevision,hash("e"));
        assert.equal(document.querySelector("[data-connection-id]").dataset.connectionId, socketId);
        const locked = { ...reopenedLayout, objects:reopenedLayout.objects.map(item =>
          item.id === street.id ? { ...item, locked:true } : item) };
        await act(async () => layout.setState({doc:locked}));
        assert.equal(named(`Preview saved ${label}`), undefined);
        assert.equal(document.querySelector("[data-connection-id]").dataset.connectionId, socketId);
        assert.equal(layout.getState().selected,street.id);
        await act(async () => { activateWorldProject(null); projects.setState({projects:[]}); });
      });
    }

    await t.test("an unrelated sector revision keeps the second driveway review and its focus", async () => {
      await act(async () => root.render(null));
      const { placeSceneKit } = await load("worldBuilder/generation/sceneKits.ts");
      const { selectedStreetAccess } = await load("worldBuilder/generation/streetAccess.ts");
      const west = placeSceneKit(emptyLayout("binational_practice"), "street-access-2", null, [-100,4,0]);
      const east = placeSceneKit(west.layout, "street-access-2", null, [100,4,0]);
      const doc = east.layout;
      const sectors = [west, east].map(({groupId}, i) => ({
        id:i ? "east" : "west", bounds:i ? [40,-64,160,64] : [-160,-64,-40,64],
        object_ids:doc.groups.find(group => group.id === groupId).objectIds, dependencies:[],
        source_hash:(i ? "a" : "b").repeat(64),
      }));
      const streets = sectors.map(sector => doc.objects.find(o => sector.object_ids.includes(o.id) &&
        o.piece === "section-street-2"));
      const manifest = {format:"avensky-regional-manifest",version:3,world_id:"sd_baja",map_id:doc.map_id,
        source_hash:"c".repeat(64),sectors,shared_features:[]};
      const source = {schema_version:2,map_id:doc.map_id,coordinate_system:{units:"meters",up_axis:"y",forward_axis:"-z"},
        cell:[512,512],surface:{road_y:4},layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},
        visuals:[],roads:[],buildings:[],authored_layout:doc,regional_manifest:manifest};
      const stored = await persistWorldProject(makeWorldProject({name:doc.title,source,layout:doc},{id:"two-entrances"}));
      const panels = (layout, source) => streets.map(street =>
        h(SectorStreetReview,{key:street.id,doc:layout,source,streetId:street.id}));
      const panel = id => document.querySelector('[data-sector-id="'+id+'"]');
      const button = (id, label) => [...panel(id).querySelectorAll('button,[role="button"]')]
        .find(node => node.textContent.trim() === label);
      await act(async () => {
        activateWorldProject(stored.project);
        layout.setState({doc,saved:doc,projectId:"two-entrances",selected:streets[1].id,past:[],future:[]});
        root.render(panels(doc,source));
      });
      const eastName = panel("east").querySelector("input");
      await act(async () => {
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(eastName,"East garage access");
        eastName.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
      for (const id of ["west","east"]) await click(button(id,"Preview saved entrance"));
      const applyEast = button("east","Apply reviewed entrance");
      await act(async () => applyEast.focus());
      const revised = structuredClone(source);
      revised.regional_manifest.source_hash = "d".repeat(64);
      revised.regional_manifest.sectors[0].source_hash = "e".repeat(64);
      const current = revised.authored_layout;
      current.objects.find(o => o.id === streets[0].id).name = "Revised west road";
      await act(async () => {
        layout.setState({doc:current});
        root.render(panels(current,revised));
      });
      await act(async () => new Promise(resolve => requestAnimationFrame(resolve)));
      assert.ok(button("west","Preview saved entrance"),"west revision invalidates its own review");
      assert.equal(button("east","Apply reviewed entrance"),applyEast,"east review survives the unrelated edit");
      assert.equal(document.activeElement,applyEast,"invalidating west cannot take input focus from east");
      assert.equal(layout.getState().past.length,0);
      await click(applyEast);
      const applied = layout.getState().doc;
      assert.equal(applied.objects.find(o => o.id === streets[1].id).name,"East garage access");
      assert.equal(applied.objects.find(o => o.id === streets[0].id).name,"Revised west road");
      assert.deepEqual(selectedStreetAccess(applied,streets[1].id),selectedStreetAccess(doc,streets[1].id));
      assert.equal(layout.getState().past.length,1);
      await act(async () => { activateWorldProject(null); projects.setState({projects:[]}); });
    });

    await t.test("undo restores a removed parking aisle and its original driveway handoff", async () => {
      const before = await reset(false);
      const { placeSceneKit } = await load("worldBuilder/generation/sceneKits.ts");
      const { streetAccessConnections } = await load("worldBuilder/generation/streetAccess.ts");
      const { layoutJSON, parseLayoutText } = await load("worldBuilder/document/layoutDocument.ts");
      const placed = placeSceneKit(before, "street-access-2", null, [100, 4, 200], 37);
      const reopened = parseLayoutText(layoutJSON(placed.layout));
      const group = reopened.groups.find(entry => entry.id === placed.groupId);
      const members = reopened.objects.filter(item => group.objectIds.includes(item.id));
      const street = members.find(item => item.piece === "section-street-2");
      const aisle = members.find(item => item.name.endsWith("parking aisle"));
      const originalConnections = streetAccessConnections(members);
      const originalDriveway = originalConnections.find(connection => connection.kind === "driveway");
      const retainedConnectionIds = originalConnections
        .filter(connection => connection.kind !== "driveway")
        .map(connection => connection.id);
      await act(async () => {
        layout.setState({ doc: reopened, saved: reopened, selected: aisle.id,
          placing: null, past: [], future: [] });
        builder.setState({ doc: null, loadingMap: null });
        ui.setState({ screen: "main", overlay: "world_builder", isModeLoading: false });
        root.render(h(LayeredWorldEditor));
      });

      await click("Edit Object");
      await click("Delete");
      const deleteDialog = document.querySelector('[role="dialog"][aria-label="delete object"]');
      assert.ok(deleteDialog);
      await click(deleteDialog.querySelector(".ww-danger"));
      assert.equal(layout.getState().past.length, 1, "the editor records one removal transaction");
      assert.equal(layout.getState().doc.objects.some(item => item.id === aisle.id), false);
      assert.deepEqual(
        streetAccessConnections(layout.getState().doc.objects).map(connection => connection.id),
        retainedConnectionIds,
        "removal preserves the four road and alley endpoints",
      );
      const removedJSON = layoutJSON(layout.getState().doc);

      await act(async () => layout.getState().select(street.id));
      const entrance = () => document.querySelector('[aria-label="Driveway entrance"]');
      await click(document.getElementById("world-tab-connect"));
      assert.equal(entrance(), null, "Connect withdraws the incomplete driveway");
      await click(document.getElementById("world-tab-review"));
      assert.equal(entrance(), null, "Review withdraws the incomplete driveway");

      await click("Undo");
      assert.equal(layout.getState().doc.objects.some(item => item.id === aisle.id), true);
      assert.equal(layout.getState().selected, street.id);
      assert.equal(layout.getState().past.length, 0);
      assert.equal(layout.getState().future.length, 1);
      assert.deepEqual(
        streetAccessConnections(layout.getState().doc.objects).map(connection => connection.id),
        originalConnections.map(connection => connection.id),
      );
      assert.equal(entrance().dataset.connectionId, originalDriveway.id);
      assert.equal(originalDriveway.id, street.id + ":driveway");
      await click(document.getElementById("world-tab-connect"));
      assert.equal(entrance().dataset.connectionId, originalDriveway.id);
      assert.equal(layoutJSON(layout.getState().doc), layoutJSON(reopened));

      await click("Redo");
      assert.equal(layout.getState().doc.objects.some(item => item.id === aisle.id), false);
      assert.equal(layout.getState().selected, street.id);
      assert.equal(layout.getState().past.length, 1);
      assert.equal(layout.getState().future.length, 0);
      assert.deepEqual(
        streetAccessConnections(layout.getState().doc.objects).map(connection => connection.id),
        retainedConnectionIds,
        "redo preserves the same four road and alley endpoints",
      );
      assert.equal(entrance(), null, "Connect withdraws the redone driveway");
      await click(document.getElementById("world-tab-review"));
      assert.equal(entrance(), null, "Review withdraws the redone driveway");
      assert.equal(layout.getState().past.length, 1, "mode changes are not editor transactions");
      assert.equal(layoutJSON(layout.getState().doc), removedJSON);
    });

    await t.test("five canvas-led modes keep World context persistent and Inspect Items read-only", async () => {
      const before = await reset(false);
      const selected = layout.getState().selected;
      await act(async () => {
        builder.setState({ doc: null, loadingMap: null });
        ui.setState({ screen: "main", overlay: "world_builder", isModeLoading: false });
        root.render(h(LayeredWorldEditor));
      });
      assert.deepEqual([...document.querySelectorAll('[role="tab"]')].map(tab => tab.textContent),
        ["Land", "Connect", "Build", "Furnish", "Review"]);
      assert.equal(document.querySelector('[role="tab"][aria-selected="true"]'), null,
        "World remains the location context instead of becoming a sixth mode");
      assert.equal(document.querySelector(".ww-panel").getAttribute("aria-label"), "World context");
      await click(document.getElementById("world-tab-connect"));
      assert.ok(named("Street Kits"));
      assert.ok(named("Auto Road"));
      await click(document.getElementById("world-tab-review"));
      await click("Inspect Items");
      assert.equal(document.querySelector(".ww-panel-heading h2").textContent, "Inspect Items");
      assert.ok(document.querySelector('input[aria-label="Search inspect items"]'));
      const results = () => [...document.querySelectorAll('[aria-label="Piece search results"] .ww-tile')];
      const firstPage = results().map(tile => tile.getAttribute("aria-label"));
      assert.equal(firstPage.length, 24, "Review bounds the static metadata tiles admitted at once");
      assert.match(document.querySelector('[role="status"]').textContent, /^Showing 1–24 of \d+ pieces$/);
      await click("Next pieces");
      const nextPage = results().map(tile => tile.getAttribute("aria-label"));
      assert.ok(nextPage.length > 0 && nextPage.length <= 24);
      assert.notDeepEqual(nextPage, firstPage);
      assert.equal(document.activeElement, results()[0], "paging moves keyboard/controller focus into the new results");
      assert.equal(named("Place Here"), undefined, "inspection does not enter placement mode");
      assert.equal(layout.getState().doc, before);
      assert.equal(layout.getState().selected, selected);
      assert.equal(layout.getState().placing, null);
      assert.equal(layout.getState().past.length, 0);
    });

    await t.test("the upper-right map and camera adjustments open only when requested", async () => {
      await reset(false);
      await act(async () => {
        builder.setState({ doc: null, loadingMap: null });
        ui.setState({ screen: "main", overlay: "world_builder", isModeLoading: false });
        root.render(h(LayeredWorldEditor));
      });
      assert.equal(document.querySelector(".ww-panel-scroll .ww-minimap"), null, "the map no longer consumes every inspector page");
      assert.equal(named("Show area map").getAttribute("aria-expanded"), "false");
      assert.equal(named("Orbit camera left"), undefined);
      await click("Show area map");
      assert.ok(document.querySelector(".ww-map-dock #world-area-map"));
      await click("Back one world editing level");
      assert.equal(document.querySelector("#world-area-map"), null);
      await click("Adjust world camera");
      assert.ok(named("Orbit camera left"));
      await click("Back one world editing level");
      assert.equal(named("Orbit camera left"), undefined);
      assert.equal(ui.getState().overlay, "world_builder", "Back closes an expanded tool before leaving the editor");
    });

    await t.test("placing a pictured object opens its tools and Cancel leaves an unplaced preview out of the draft", async () => {
      const before = await reset(false);
      await act(async () => root.render(h(LayeredWorldEditor)));
      await click(document.getElementById("world-tab-build"));
      await click("Structure");
      await click("Wall panel");
      await click("Increase placement Y");
      await click("Placement rotate");
      await click("Rotate placement right");
      assert.equal(layout.getState().doc, before);
      await click("Place Here");
      const placed = layout.getState().doc;
      assert.equal(placed.objects.length, before.objects.length + 1);
      assert.equal(placed.objects.at(-1).position[1], .5);
      assert.equal(placed.objects.at(-1).yaw, 15);
      assert.equal(layout.getState().placing, null);
      assert.equal(document.querySelector(".ww-panel-heading h2").textContent, "Edit Object");
      assert.equal(document.querySelectorAll(".room-finishes .finish-grid button").length, 7);
      assert.ok(named("Object move"));
      await click("Object rotate");
      await click("Hide editing panel");
      assert.equal(document.querySelector(".ww-panel").hidden, true);
      assert.equal(visibleWorldControls(document.getElementById("root")).some(control => control.closest(".ww-panel")), false);
      assert.equal(document.activeElement.getAttribute("aria-label"), "Show editing panel");
      await click("Back one world editing level");
      assert.equal(document.querySelector(".ww-panel").hidden, false);
      assert.equal(document.querySelector(".ww-transform").dataset.mode, "rotate", "hiding the UI retains the active tool");
      await click("Done");
      await click("Structure");
      await click("Wall panel");
      await click("Increase placement X");
      await click("Cancel placement");
      assert.equal(layout.getState().doc, placed);
      assert.equal(layout.getState().placing, null);
      assert.equal(layout.getState().past.length, 1, "only the confirmed placement entered undo history");
      await click("Wall panel");
      await act(async () => layout.getState().place([7, 2, 6]));
      assert.equal(layout.getState().placing, null, "a world-canvas placement also finishes the preview");
      assert.equal(document.querySelector(".ww-panel-heading h2").textContent, "Edit Object");
      assert.equal(layout.getState().doc.objects.at(-1).position[1], 2);
    });

    await t.test("autosave stays out of the header and an unread error remains available in the inspector", async () => {
      const doc = await reset(false);
      await act(async () => {
        layout.setState({ status: "Project saved in this browser." });
        root.render(h(LayeredWorldEditor));
      });
      assert.equal(document.querySelector(".screen-notices"), null, "the editor does not publish a body-level notification over its tabs");
      assert.equal(named("Read editor update"), undefined, "the existing saved-draft heading is enough for routine autosave");
      const message = "Browser save unavailable. Export your layout JSON to keep it.";
      await act(async () => layout.setState({ status: message }));
      assert.equal(named("Read editor update").textContent, "Review");
      await act(async () => layout.setState({ status: "Project saved in this browser." }));
      await click("Read editor update");
      const dialog = document.querySelector('[role="dialog"][aria-label="Editor update"]');
      assert.ok(dialog);
      assert.match(dialog.textContent, /Browser save unavailable\. Export your layout JSON to keep it\./);
      assert.ok(dialog.contains(document.activeElement));
      await click("Dismiss Update");
      assert.equal(document.querySelector('[role="dialog"]'), null);
      assert.equal(named("Read editor update"), undefined);
      assert.equal(layout.getState().doc, doc, "dismissing feedback cannot alter or discard the draft");
    });

    await t.test("Back closes snap settings before its editor and removes gizmos at section boundaries", async () => {
      await reset(false);
      await act(async () => root.render(h(LayeredWorldEditor)));
      await click("Edit Object");
      await click("Adjust placement snap");
      await route("back");
      assert.equal(document.querySelector("#world-transform-settings"), null);
      assert.equal(document.querySelector(".ww-panel-heading h2").textContent, "Edit Object");
      assert.equal(layout.getState().tool, "translate");
      assert.equal(document.activeElement, named("Adjust placement snap"));
      await click("Object rotate");
      await route("back");
      assert.equal(document.querySelector(".ww-panel-heading h2").textContent, "World Overview");
      assert.equal(layout.getState().tool, "select", "Back removes the rotate gizmo along with its controls");
      await click("Edit Object");
      await click("Object size");
      await click(document.getElementById("world-tab-land"));
      assert.equal(layout.getState().tool, "select", "changing the primary section removes the size gizmo");
      await click(document.getElementById("world-tab-build"));
      await click("Structure");
      await click("Wall panel");
      await click("Adjust placement snap");
      await route("back");
      assert.equal(layout.getState().placing, "wall", "first Back only closes the snap layer");
      assert.equal(document.querySelector("#world-transform-settings"), null);
      await route("back");
      assert.equal(layout.getState().placing, null, "second Back cancels the unplaced ghost");
      assert.equal(layout.getState().tool, "select");
    });

    await t.test("an expanded map owns directional, activation and Tab focus until it closes", async () => {
      const doc = await reset(false);
      await act(async () => root.render(h(LayeredWorldEditor)));
      await click("Show area map");
      const dock = document.querySelector(".ww-map-dock");
      assert.equal(document.querySelector(".ww-panel").hasAttribute("inert"), true);
      assert.ok(visibleWorldControls(document.getElementById("root")).every(control => dock.contains(control)));
      await route("down");
      assert.equal(document.activeElement, named("Open floor plan or map"));
      await act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Tab", code: "Tab", bubbles: true, cancelable: true })));
      assert.equal(document.activeElement, named("Hide area map"), "Tab wraps inside the map instead of reaching covered inspector controls");
      await route("next_tab");
      assert.equal(document.querySelector('[role="tab"][aria-selected="true"]'), null,
        "the modal map leaves the persistent World context unchanged");
      await route("back");
      assert.equal(document.activeElement, named("Show area map"));
      assert.equal(document.querySelector(".ww-panel").hasAttribute("inert"), false);
      await click("Show area map");
      await route("down");
      await route("activate");
      assert.equal(layout.getState().view, "plan", "activation reaches the visible map action");
      assert.equal(document.activeElement, named("Show area map"));
      assert.equal(layout.getState().doc, doc);
    });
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
