import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

test("the garage editor layers navigation, placement and draft decisions", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost", pretendToBeVisual: true });
  const globals = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  let vite, root;
  try {
    vite = await createServer({ appType: "custom", logLevel: "error",
      server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { default: GarageEditor } = await load("worldBuilder/garage/GarageEditor.tsx");
    const { useGarageEditor: editor, openGarageRoom } = await load("worldBuilder/garage/garageEditorState.ts");
    const { usePersonalGarage: personal } = await load("store/social/personalGarage.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { DEFAULT_GARAGE_EFFECTS } = await load("store/preferences/garageEffects.ts");
    const { DEFAULT_GARAGE_LAYOUT: defaults, GARAGE_PROP_IDS } = await load("game/preview/garageServiceLayout.ts");
    const { routeMenuAction } = await load("controls/inputRouting.ts");
    root = createRoot(document.getElementById("root"));
    let serial = 0;
    const control = key => document.querySelector(`[data-garage-focus="${key}"]`);
    const heading = () => document.querySelector(".garage-edit-panel-heading h1")?.textContent;
    const focused = () => document.activeElement?.dataset.garageFocus;
    const route = action => act(async () => routeMenuAction(action));
    const click = async element => {
      assert.ok(element, "the requested control is present");
      await act(async () => element.click());
    };
    const reset = async () => act(async () => {
      serial++;
      ui.setState({ screen: "main", overlay: null, isModeLoading: false });
      personal.setState({ owner: `garage-ui-${serial}`, revision: 1, layout: defaults,
        savedLayout: defaults, status: "ready", error: "" });
      preferences.getState().update({ garageEffects: DEFAULT_GARAGE_EFFECTS });
      openGarageRoom();
      root.render(createElement(GarageEditor, { key: serial }));
    });
    const chooseToolbox = async () => {
      await click(control("tab-Objects"));
      await route("down");
      await route("right");
      assert.equal(focused(), "edit");
      await route("activate");
      assert.equal(heading(), "Edit Object");
      for (let i = 0; i < 3; i++) await route("right");
      assert.equal(focused(), "object-toolbox");
      await route("activate");
      assert.equal(editor.getState().selected, "toolbox");
    };
    const pointer = (target, type, x, y, extra = {}) => target.dispatchEvent(new dom.window.PointerEvent(type, {
      bubbles: true, cancelable: true, button: 0, pointerType: "touch", pointerId: 1, isPrimary: true,
      clientX: x, clientY: y, ...extra,
    }));

    await t.test("globe controls keep edits private and Back cancels region entry", async () => {
      await reset();
      const { orbit } = await load("worldBuilder/orbit/orbitState.ts");
      const original = personal.getState().layout;
      await act(async () => { editor.setState({ page: "projects" }); });
      await click(document.querySelector('[aria-label="Zoom in"]'));
      assert.ok(orbit.getState().view.zoom > 1);
      const zoom = orbit.getState().view.zoom;
      const old = dom.window.WebGL2RenderingContext;
      const motion = document.documentElement.dataset.reduceMotion;
      try {
        dom.window.WebGL2RenderingContext = class {};
        document.documentElement.dataset.reduceMotion = "false";
        await click(document.querySelector('[aria-label="World updates"]'));
        assert.notEqual(orbit.getState().entering, null);
        await route("back");
        assert.equal(orbit.getState().entering, null);
        assert.equal(orbit.getState().view.zoom, zoom);
        assert.equal(editor.getState().page, "projects");
        await click(document.querySelector('[aria-label="Edit garage"]'));
        assert.equal(editor.getState().page, "room");
        assert.deepEqual(personal.getState().layout, original);
      } finally {
        dom.window.WebGL2RenderingContext = old;
        if (motion === undefined) delete document.documentElement.dataset.reduceMotion;
        else document.documentElement.dataset.reduceMotion = motion;
      }
    });

    await t.test("Overview is unselected and section browsing never moves furniture", async () => {
      await reset();
      assert.equal(heading(), "Overview");
      assert.equal(editor.getState().selected, null);
      assert.equal(editor.getState().cameraProp, null);
      assert.equal(document.querySelector(".garage-edit-stage"), null);
      assert.equal(document.querySelector(".garage-edit-tools"), null);
      assert.equal(document.querySelector(".garage-floor-plan"), null);
      assert.equal(focused(), "add");
      for (const action of ["right", "down", "left", "up", "next_tab", "next_tab", "next_tab", "previous_tab"])
        await route(action);
      assert.deepEqual(personal.getState().layout, defaults);
      assert.equal(editor.getState().selected, null);
      await click(control("tab-Layout"));
      assert.ok(document.querySelector(".garage-floor-plan"));
      assert.equal(document.querySelector(".garage-edit-stage"), null, "the plan does not start placement automatically");
    });

    await t.test("Utilities drills into real lighting settings and Back restores the opening tile", async () => {
      await reset();
      await click(control("tab-Utilities"));
      assert.equal(heading(), "Utilities");
      await route("down");
      assert.equal(focused(), "lighting");
      await route("activate");
      assert.equal(heading(), "Lighting");
      assert.equal(focused(), "garage-rackBrightness-previous");
      const initial = preferences.getState().garageEffects.rackBrightness;
      await route("right");
      assert.notEqual(preferences.getState().garageEffects.rackBrightness, initial);
      assert.deepEqual(personal.getState().layout, defaults);
      await route("back");
      assert.equal(heading(), "Utilities");
      assert.equal(focused(), "lighting");
      await route("back");
      assert.equal(heading(), "Overview");
      assert.equal(focused(), "utilities");
    });

    await t.test("Add Object describes the six installed furnishings without duplicating them", async () => {
      await reset();
      await route("activate");
      assert.equal(heading(), "Add Object");
      const cards = [...document.querySelectorAll(".garage-edit-grid [data-garage-focus^=object-]")];
      assert.equal(cards.length, GARAGE_PROP_IDS.length);
      for (const card of cards) assert.match(card.textContent, /In garage · Edit placement/);
      assert.match(document.querySelector(".garage-edit-note").textContent, /already in your garage/);
      assert.deepEqual(personal.getState().layout, defaults);
      await route("back");
      assert.equal(focused(), "add");
      assert.equal(heading(), "Overview");
    });

    await t.test("adding, canceling, duplicating and removing a prop retain controller focus and history", async () => {
      await reset();
      await route("activate");
      assert.equal(focused(), "category-0");
      await route("activate");
      assert.equal(heading(), "Workshop");
      await click(control("add-1003"));
      assert.equal(editor.getState().selected, "shop-1003-1");
      assert.ok(document.querySelector('[data-prop="shop-1003-1"]'));
      await route("back");
      assert.deepEqual(personal.getState().layout, defaults);
      assert.equal(focused(), "add-1003");
      await route("activate");
      await route("left");
      await route("next_option");
      const placed = personal.getState().layout;
      assert.notEqual(placed.extras["shop-1003-1"].yaw, 0);
      await route("activate");
      assert.equal(focused(), "add-1003");
      await route("activate");
      assert.equal(editor.getState().selected, "shop-1003-2");
      await click(control("undo"));
      assert.equal(heading(), "Workshop");
      assert.equal(editor.getState().selected, null);
      assert.deepEqual(personal.getState().layout, placed);
      await click(control("redo"));
      await route("back");
      await route("back");
      await click(control("edit"));
      await click(control("object-shop-1003-2"));
      await route("next_tab");
      assert.equal(focused(), "stage-control");
      await route("left");
      await route("left");
      assert.equal(focused(), "tool-remove");
      await route("activate");
      assert.deepEqual(personal.getState().layout, placed);
      await click(control("undo"));
      assert.ok(control("object-shop-1003-2"));
      await click(control("redo"));
      assert.equal(control("object-shop-1003-2"), null);
    });

    await t.test("placement owns the D-pad and Confirm returns to the chooser with undo and redo", async () => {
      await reset();
      await chooseToolbox();
      assert.ok(document.querySelector(".garage-edit-stage"));
      assert.ok(document.querySelector(".garage-floor-plan"));
      assert.ok(document.querySelector('[aria-label="Furniture placement"]'));
      assert.equal(document.activeElement, document.querySelector(".garage-room-editor"));
      await route("left");
      const moved = personal.getState().layout;
      assert.equal(moved.toolbox.x, defaults.toolbox.x - .25);
      await route("next_option");
      assert.notEqual(personal.getState().layout.toolbox.yaw, defaults.toolbox.yaw);
      await click(control("undo"));
      assert.deepEqual(personal.getState().layout, moved);
      await click(control("redo"));
      assert.notEqual(personal.getState().layout.toolbox.yaw, defaults.toolbox.yaw);
      const accepted = personal.getState().layout;
      await click(document.querySelector('[aria-label="Confirm placement"]'));
      assert.equal(heading(), "Edit Object");
      assert.equal(focused(), "object-toolbox");
      assert.equal(editor.getState().selected, null);
      assert.equal(document.querySelector(".garage-edit-stage"), null);
      await route("left");
      assert.deepEqual(personal.getState().layout, accepted, "browsing the chooser cannot translate an object");
      await click(control("undo"));
      assert.deepEqual(personal.getState().layout, moved);
      await click(control("redo"));
      assert.deepEqual(personal.getState().layout, accepted);
    });

    await t.test("header keyboard stops and controller focus follow the same left-to-right order", async () => {
      await reset();
      await chooseToolbox();
      await route("left");
      await route("activate");
      const draft = personal.getState().layout;
      const stops = [...document.querySelectorAll(".garage-editor-header [tabindex]")]
        .filter(element => element.tabIndex >= 0 && element.getAttribute("aria-disabled") !== "true");
      assert.deepEqual(stops.map(element => element.dataset.garageFocus), [
        "back", "tab-Overview", "tab-Objects", "tab-Layout", "tab-Utilities", "undo", "save",
      ], "native Tab order must match the visible Back, sections, actions order");
      await act(async () => control("tab-Utilities").focus());
      for (const expected of ["undo", "save", "back"]) {
        await route("next_tab");
        assert.equal(focused(), expected);
      }
      await route("previous_tab");
      assert.equal(focused(), "save", "controller navigation wraps across the pinned header ends");
      assert.deepEqual(personal.getState().layout, draft, "focusing Undo or Save does not activate it");
      assert.deepEqual(personal.getState().savedLayout, defaults);
    });

    await t.test("keyboard-focused placement tools retain controller browsing and rotation", async () => {
      await reset();
      await chooseToolbox();
      // JSDOM has no native Tab default action. Focus the actual toolbar control
      // as Tab would, then exercise its real keyboard and controller handlers.
      await act(async () => control("tool-left").focus());
      assert.equal(focused(), "tool-left");
      await act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent("keydown", {
        bubbles: true, cancelable: true, key: "Enter", code: "Enter",
      })));
      const moved = personal.getState().layout;
      assert.equal(moved.toolbox.x, defaults.toolbox.x - .25, "Enter activates the focused move control once");
      await route("right");
      assert.equal(focused(), "tool-down");
      assert.deepEqual(personal.getState().layout, moved, "the D-pad browses focused tools without moving furniture");
      await route("previous_option");
      const rotated = personal.getState().layout;
      assert.notEqual(rotated.toolbox.yaw, moved.toolbox.yaw, "LT still rotates while a toolbar control has focus");
      assert.equal(rotated.toolbox.x, moved.toolbox.x);
      assert.equal(rotated.toolbox.z, moved.toolbox.z);
      assert.equal(focused(), "tool-down");
      await click(control("stage-control"));
      assert.equal(document.activeElement, document.querySelector(".garage-room-editor"));
      await route("left");
      assert.equal(personal.getState().layout.toolbox.x, rotated.toolbox.x - .25,
        "Move object returns directional ownership to the scene");
      const beforeHeader = personal.getState().layout;
      await act(async () => control("undo").focus());
      await route("next_option");
      assert.deepEqual(personal.getState().layout, beforeHeader, "header focus prevents a trigger from rotating the object");
      await route("down");
      assert.equal(document.activeElement, document.querySelector(".garage-room-editor"));
      await route("back");
      assert.equal(heading(), "Edit Object");
      assert.equal(focused(), "object-toolbox");
      assert.deepEqual(personal.getState().layout, defaults, "Cancel restores the baseline across mixed input methods");
    });

    await t.test("Cancel restores the placement baseline and keeps prior accepted work", async () => {
      await reset();
      await chooseToolbox();
      await route("left");
      await route("activate");
      const accepted = personal.getState().layout;
      assert.equal(heading(), "Edit Object");
      await route("activate");
      assert.equal(editor.getState().selected, "toolbox");
      await route("left");
      assert.notDeepEqual(personal.getState().layout, accepted);
      await click(document.querySelector('[aria-label="Cancel placement"]'));
      assert.deepEqual(personal.getState().layout, accepted);
      assert.equal(heading(), "Edit Object");
      assert.equal(focused(), "object-toolbox");
      await click(control("undo"));
      assert.deepEqual(personal.getState().layout, defaults, "cancelled changes do not remain in undo history");
      await click(control("redo"));
      assert.deepEqual(personal.getState().layout, accepted);
    });

    await t.test("a dirty exit keeps the draft until an explicit discard", async () => {
      await reset();
      await chooseToolbox();
      await route("left");
      await route("activate");
      const accepted = personal.getState().layout;
      await route("back");
      await route("back");
      assert.equal(heading(), "Overview");
      await route("back");
      assert.equal(heading(), "Leave editor?");
      assert.equal(focused(), "keep-editing");
      assert.equal(editor.getState().page, "room");
      assert.deepEqual(personal.getState().layout, accepted);
      await route("activate");
      assert.equal(heading(), "Overview");
      assert.deepEqual(personal.getState().layout, accepted);
      await route("back");
      await click(control("discard-leave"));
      assert.equal(editor.getState().page, "projects");
      assert.deepEqual(personal.getState().layout, defaults);
      assert.ok(document.querySelector('[aria-label="Edit garage"]'));
    });

    await t.test("Save and Leave exits after the header has already saved the draft", async () => {
      await reset();
      await chooseToolbox();
      await route("left");
      await route("activate");
      const accepted = personal.getState().layout;
      await route("back");
      await route("back");
      await route("back");
      assert.equal(heading(), "Leave editor?");
      const originalSave = personal.getState().save;
      let saves = 0;
      try {
        await act(async () => personal.setState({ save: async () => {
          saves++;
          const state = personal.getState();
          personal.setState({ savedLayout: state.layout, revision: state.revision + 1, status: "ready" });
        } }));
        await click(control("save"));
        assert.equal(saves, 1);
        assert.equal(heading(), "Leave editor?");
        assert.deepEqual(personal.getState().savedLayout, accepted);
        assert.equal(control("save").getAttribute("aria-disabled"), "true");
        assert.equal(control("save-leave").getAttribute("aria-disabled"), "false");
        await click(control("save-leave"));
        assert.equal(editor.getState().page, "projects", "an already clean draft can still leave through Save and Leave");
        assert.equal(saves, 1, "leaving a clean draft does not send a redundant save");
        assert.deepEqual(personal.getState().layout, accepted);
        assert.deepEqual(personal.getState().savedLayout, accepted);
      } finally {
        await act(async () => personal.setState({ save: originalSave }));
      }
    });

    await t.test("a short touch scroll keeps the object chooser open and a deliberate tap selects once", async () => {
      await reset();
      await click(control("edit"));
      assert.equal(heading(), "Edit Object");
      const card = control("object-toolbox");
      const picture = card.querySelector(".garage-tile-artwork");
      await act(async () => {
        pointer(picture, "pointerdown", 40, 60);
        pointer(picture, "pointermove", 40, 72);
        pointer(picture, "pointerup", 40, 72);
        pointer(picture, "click", 40, 72);
      });
      assert.equal(heading(), "Edit Object");
      assert.equal(editor.getState().selected, null);
      assert.equal(document.querySelector(".garage-edit-stage"), null);
      assert.deepEqual(personal.getState().layout, defaults);
      await act(async () => {
        pointer(picture, "pointerdown", 40, 60);
        pointer(picture, "pointerup", 42, 61);
        pointer(picture, "click", 42, 61);
      });
      assert.equal(editor.getState().selected, "toolbox");
      assert.equal(heading(), "Tool chest");
      await route("back");
      assert.equal(heading(), "Edit Object");
      assert.equal(focused(), "object-toolbox", "touch Back restores the tile that opened placement");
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
