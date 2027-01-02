import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { Children, act, createElement, isValidElement } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

const surface = "virtual:preview-lifecycle";
const surfaceId = "\0" + surface;

// Exercise the real App, menu routing, garage handoff and FullCanvas. Replace
// networking, controls, UI panels and the world renderer at their boundaries.
function testSurfaces() {
  // Keep the real async lease preparation. Localhost follows its non-staging
  // path; only the socket itself is mocked at this renderer-test boundary.
  const retained = new Set(["react", "../FullCanvas", "./net/stagingTab", "./store/menus/uiStore",
    "./game/welcome/GarageMenuBackdrop", "./game/preview/RosterGaragePreview",
    "./modes/WorldEntryScene", "./heroes/loadGarageWorkshop", "./game/preview/garageParkingStore", "./preview/garageParkingStore", "./preview/GarageMenuFurnishings", "./store/input/inputStore"]);
  const stubs = {
    addEffect: "() => () => {}",
    useSocialStore: "select => select({})",
    useVehicleStudioStore: "select => select({ activeTab: globalThis.__avenskyGarage?.editTab ?? null })",
    useGarageDrive: "select => select({ stage: 'idle', camera: globalThis.__avenskyGarage?.view ?? null })",
    installRadioRange: "() => () => {}",
    useBuilderStore: 'select => select({ workspace: "world" })',
    useRenderSettingsStore: "select => select({ hud: false })",
    Sandbox: "() => <span data-sandbox />",
    Cameras: "() => <span data-gameplay-camera />",
    GarageWorldReveal: "() => <span data-waiting-for-harbor-frame />",
  };
  return {
    name: "preview-lifecycle-test-surfaces", enforce: "pre",
    transform(source, id) {
      if (id.endsWith("/heroes/loadGarageWorkshop.ts")) {
        return source.replace('import("./HeroWorkshop")', `import("${surface}")`);
      }
      if (id.endsWith("/src/App.tsx") || id.endsWith("/game/GameUI.tsx") || id.endsWith("/modes/WorldContents.tsx")) {
        return source.replace(/import\("\.\.\/ui\/DrivingHUD"\)/g, `import("${surface}")`)
          .replace(/^import\s*\{([^}\n]+)\}\s*from\s*"([^"]+)";$/gm, (line, bindings, path) => {
            if (retained.has(path)) return line;
            if (path === "../store") return line.replace(path, "../store/menus/uiStore");
            if (path === "./preview") return line.replace(path, surface);
            return bindings.split(",").map(binding => {
              const name = binding.trim();
              return `const ${name} = ${stubs[name] ?? "() => null"};`;
            }).join("\n");
          });
      }
      if (id.endsWith("/FullCanvas.tsx")) {
        return source
          .replace('from "@react-three/fiber"', `from "${surface}"`)
          .replace('from "./performance/PerformanceProbe"', `from "${surface}"`)
          .replace('from "./game/stats/ScoreboardSceneCover"', `from "${surface}"`);
      }
    },
    resolveId(id) { if (id === surface) return surfaceId; },
    load(id) {
      if (id === surfaceId) return `
        import { createElement } from "react";
        export const Canvas = ({children, frameloop}) =>
          createElement("section", {"data-world-loop": frameloop}, children);
        export const useFrame = () => {}, useThree = () => {};
        export const HeroWorkshop = () => null, DrivingOverlay = () => null;
        export const ScoreboardSceneCover = () => null, PerformanceProbe = () => null;
        export const VehiclePreview = () => null;
      `;
    },
  };
}

function findElement(node, type) {
  if (!isValidElement(node)) return null;
  if (node.type === type) return node;
  for (const child of Children.toArray(node.props.children)) {
    const found = findElement(child, type);
    if (found) return found;
  }
  return null;
}

test("Heroes, Main and Play hand off one startup garage; the live world owns a separate canvas", async () => {
  const dom = new JSDOM('<div id="startup-screen"><div data-live-garage data-garage-mounted="startup"><canvas></canvas></div></div><div id="root"></div>',
    { url: "http://localhost", pretendToBeVisual: true });
  const globals = { window: dom.window, document: dom.window.document,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(globals).map(key =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });

  let vite, root;
  try {
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error", plugins: [testSurfaces()] });
    const { default: App } = await vite.ssrLoadModule("/src/App.tsx");
    await vite.ssrLoadModule("/src/game/GameUI.tsx");
    await vite.ssrLoadModule("/src/game/modes/WorldContents.tsx");
    const { useUIStore } = await vite.ssrLoadModule("/src/store/menus/uiStore.ts");
    const { VehiclePreview } = await vite.ssrLoadModule(surface);
    const { GarageRoom } = await vite.ssrLoadModule("/src/game/preview/GarageMenuFurnishings.tsx");
    const runtime = globalThis.__avenskyGarage;
    runtime.owner = "startup"; // The standalone entry has already mounted its renderer.
    const room = document.querySelector("[data-live-garage]"), canvas = room.querySelector("canvas");
    const gameplay = () => document.querySelector("[data-world-loop]");
    const screen = next => act(async () => useUIStore.getState().setScreen(next));
    useUIStore.getState().setScreen("main");
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(createElement(App)));
    const home = document.querySelector(".garage-menu-backdrop");
    const inRoom = (parent, visible) => {
      assert.equal(document.querySelector("[data-live-garage]"), room);
      assert.equal(room.parentElement, parent);
      assert.equal(room.querySelector("canvas"), canvas);
      assert.equal(home.hidden, !visible);
    };
    const main = () => {
      inRoom(home, true);
      assert.equal(gameplay(), null);
      assert.equal(runtime.preview.demand, true);
      assert.equal(findElement(runtime.preview.room, GarageRoom)?.props.mode, "parked");
    };
    const preview = (id, stationary = false, demand = stationary) => {
      const slot = document.querySelector(".garage-preview-slot");
      assert.ok(slot);
      inRoom(slot, true);
      assert.equal(gameplay(), null);
      assert.equal(findElement(runtime.preview.contents, VehiclePreview)?.props.previewScreen, id);
      assert.equal(runtime.preview.demand, demand, "idle browsing and edits render on demand");
      if (id === "heroes") assert.equal(findElement(runtime.preview.contents, VehiclePreview).props.stationary, stationary);
    };

    main();
    for (const station of ["wardrobe", "vehicle"]) {
      await act(async () => useUIStore.getState().setScreen("heroes", station));
      preview("heroes", station === "vehicle");
      assert.equal(findElement(runtime.preview.room, GarageRoom)?.props.mode, station === "vehicle" ? "workshop" : undefined);
      assert.equal(findElement(runtime.preview.contents, VehiclePreview).props.characterOnly, station === "wardrobe");
      await screen("main"); main();
    }
    for (const [tab, view, demand] of [
      ["paint", "Showroom", true], ["performance", "Showroom", true],
      ["paint", "Cockpit", false], [null, "Cockpit", true],
    ]) {
      runtime.editTab = tab;
      runtime.view = view;
      await act(async () => useUIStore.getState().setScreen("heroes", "vehicle"));
      preview("heroes", true, demand);
      await screen("main"); main();
    }
    delete runtime.editTab;
    delete runtime.view;
    await screen("heroes"); preview("heroes", true);
    await screen("main"); main();
    await screen("mode_select"); preview("mode_select");
    await screen("queue");
    inRoom(home, true);
    assert.equal(runtime.preview, null);
    assert.equal(gameplay(), null);

    await act(async () => useUIStore.getState().startModeLoading("sandbox"));
    inRoom(home, true);
    const world = gameplay();
    assert.equal(world.dataset.worldLoop, "always");
    assert.equal(world.parentElement.style.visibility, "hidden");
    await act(async () => useUIStore.getState().finishModeLoading());
    inRoom(home, false);
    assert.equal(gameplay(), world);
    assert.equal(world.parentElement.style.visibility, "");
    assert.ok(world.querySelector("[data-sandbox]"));
    assert.ok(world.querySelector("[data-gameplay-camera]"));
    await screen("main"); main();
    const { useGarageParking } = await vite.ssrLoadModule("/src/game/preview/garageParkingStore.ts");
    await act(async () => {
      useGarageParking.setState({ departurePhase: "arriving", committingDeparture: true });
      useUIStore.getState().setScreen("sandbox");
    });
    inRoom(home, true);
    assert.equal(runtime.holdFrame, true, "the final garage frame is held while the game renderer starts");
    assert.ok(document.querySelector(".garage-handoff-progress [role=status]"), "slow loads can report progress outside the inert world");
    assert.ok(gameplay()?.querySelector("[data-waiting-for-harbor-frame]"));
    assert.ok(document.querySelector(".game-wrapper[data-garage-handoff][inert]"));
    // The real paint signal owns this reset. Other modes never wait on the cinematic.
    await act(async () => useGarageParking.setState({ departurePhase: null, committingDeparture: false }));
    inRoom(home, false);
    assert.equal(runtime.holdFrame, false);
    assert.equal(document.querySelector(".garage-handoff-progress"), null);
    assert.equal(document.querySelector("[data-garage-handoff]"), null);
    assert.ok(gameplay()?.querySelector("[data-sandbox]"));
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
