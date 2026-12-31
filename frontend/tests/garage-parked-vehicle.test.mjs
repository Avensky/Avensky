import assert from "node:assert/strict";
import { test } from "node:test";
import { act, createElement, Suspense } from "react";
import { createRoot, extend } from "@react-three/fiber";
import * as THREE from "three";
import { createServer } from "vite";

test("a cold parked car stays hidden until the world's full source is ready and preserves its shared materials", async () => {
  let release;
  const assets = { sources: new Map(), requests: [], gate: new Promise(resolve => { release = resolve; }) };
  globalThis.__GARAGE_FULL_VEHICLE__ = assets;
  const vite = await createServer({ appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, plugins: [{
      name: "parked-full-asset", enforce: "pre",
      resolveId(id) { if (id.endsWith("/assets/useAssetGLTF")) return "\0virtual:parked-full-asset"; },
      load(id) { if (id === "\0virtual:parked-full-asset") return `
        export function useAssetGLTF(url) {
          const asset = globalThis.__GARAGE_FULL_VEHICLE__;
          asset.requests.push(url);
          const scene = asset.sources.get(url);
          if (!scene) throw asset.gate;
          return { scene };
        }
      `; },
    }],
  });
  extend(THREE);
  const renderer = createRoot(new EventTarget());
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const makeSource = (width, length) => {
    const scene = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, 1.2, length), new THREE.MeshStandardMaterial({ color: "#aabbcc" }));
    body.name = "full-authored-body"; body.material.name = "body"; body.position.y = .6;
    scene.add(body);
    return scene;
  };
  const brz = makeSource(2, 4.4), sierra = makeSource(2.4, 6);
  try {
    const { GarageParkedVehicle } = await vite.ssrLoadModule("/src/game/preview/GarageParkedVehicle.tsx");
    const { garageParkingVehicle, useGarageParkingVehicle } = await vite.ssrLoadModule("/src/game/preview/garageParkingVehicle.ts");
    const { vehicleModelUrl } = await vite.ssrLoadModule("/src/vehicles/assetCatalog.ts");
    const { useHeroLoadouts, FACTORY_APPEARANCE } = await vite.ssrLoadModule("/src/vehicles/cosmetics/heroLoadouts.ts");
    const loadouts = useHeroLoadouts.getState();
    await renderer.configure({ frameloop: "never", size: { width: 640, height: 360, top: 0, left: 0 },
      gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store, footprint;
    function Parked() {
      const { model } = useGarageParkingVehicle();
      return createElement(GarageParkedVehicle, { model, onFootprint: size => { footprint = size; } });
    }
    const factory = brz.children[0].material, original = factory.color.getHexString();
    loadouts.adopt("driver", "brz", { brz: { ...FACTORY_APPEARANCE, body: "#e40822", finish: "matte" } });
    await act(async () => { store = renderer.render(createElement(Suspense, { fallback: null },
      createElement(Parked))); });
    const car = () => store.getState().scene.getObjectByName("garage-parked-vehicle");
    assert.equal(car(), undefined, "a cold request never exposes the embedded fleet seed");
    assert.deepEqual([...new Set(assets.requests)], [vehicleModelUrl("brz")]);
    await act(async () => { assets.sources.set(vehicleModelUrl("brz"), brz); release(); });
    assert.equal(car().userData.tier, "full");
    assert.equal(car().userData.model, "brz");
    const exterior = car().children[0];
    const bounds = new THREE.Box3().setFromObject(exterior);
    assert.ok(Math.abs(bounds.min.y) < .001);
    assert.ok(Math.abs(bounds.max.x + bounds.min.x) < .001 && Math.abs(bounds.max.z + bounds.min.z) < .001);
    assert.ok(Math.abs(footprint.width - 2) < .001 && Math.abs(footprint.length - 4.4) < .001);
    assert.ok(Math.abs(footprint.height - bounds.max.y) < .001);
    const painted = exterior.getObjectByName("full-authored-body");
    assert.equal(painted.geometry, brz.children[0].geometry, "the garage retains the cached geometry used by the world");
    assert.notEqual(painted.material, factory);
    assert.equal(painted.material.color.getHexString(), "e40822");
    assert.equal(factory.color.getHexString(), original);
    // Shader decorators may append their own cache-key segment (carbon twill).
    assert.ok(painted.material.customProgramCacheKey().split("|").includes("garage-point-lights-room"),
      "the garage room lighting shader remains in the composed cache key");

    assets.sources.set(vehicleModelUrl("sierra"), sierra);
    await act(async () => loadouts.adopt("driver", "sierra"));
    assert.equal(car().userData.model, "sierra");
    assert.ok(footprint.length > 5.5 && footprint.width > 2.2);
    await act(async () => loadouts.adopt("driver", "louisiana"));
    assert.equal(car().userData.model, "brz");
    assert.equal(useHeroLoadouts.getState().defaultHero, "louisiana");
    for (const favorite of ["tank", "hawaii-rescue", "louisiana", "unknown"]) {
      const loan = garageParkingVehicle(favorite);
      assert.ok(loan.loaner);
      assert.equal(loan.model, "brz");
      assert.equal(loan.heroId, "brz");
    }
    assert.equal(garageParkingVehicle("sierra").loaner, false);
  } finally {
    release();
    await act(async () => renderer.unmount());
    await vite.close();
    for (const source of [brz, sierra]) for (const mesh of source.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
    delete globalThis.__GARAGE_FULL_VEHICLE__;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});

test("opening Vehicle keeps the parked object and skips the fleet tier and promotion timer", async t => {
  const { vehicleBrowserFixture } = await import("./helpers/vehicle-browser-fixture.mjs");
  // Hold the optional fleet module forever. The chooser must still be usable.
  const fixture = await vehicleBrowserFixture({ holdFleetModule: true });
  t.after(() => fixture.close());
  const { vehicleModelUrl } = await fixture.load("vehicles/assetCatalog.ts");
  const path = vehicleModelUrl("brz");
  await fixture.renderParked();
  await fixture.ready(() => fixture.full.entries.has(path));
  await fixture.settle(path);
  const scene = fixture.scene(), original = scene.getObjectByName("garage-parked-vehicle").children[0].children[0];
  assert.ok(original);
  const origin = node => node.getWorldPosition(new THREE.Vector3());
  const parked = origin(scene.getObjectByName("garage-parked-vehicle"));
  assert.equal(scene.getObjectByName("garage-parked-vehicle")?.userData.tier, "full");
  await fixture.render();
  assert.equal(fixture.scene(), scene);
  assert.ok(origin(scene.getObjectByName("browser-audit-turntable")).distanceTo(parked) < 1e-6,
    "the workshop spins about the parked vehicle's anchor");
  assert.equal(scene.getObjectByName("garage-parked-vehicle"), undefined);
  assert.equal(fixture.fleetModule.requests, 0);
  assert.ok(scene.getObjectByName("selection-vehicle-glb")?.children[0] === original, "the prepared bay object is reused");
  assert.equal(fixture.browse.getState().visibleVehicle, "brz");
  assert.equal(fixture.studio.getState().availableVehicle, null);
  assert.equal(scene.getObjectByName("loading:Summoning vehicle"), undefined);
  await fixture.customize();
  assert.equal(fixture.studio.getState().availableVehicle, "brz");
  assert.ok(origin(scene.getObjectByName("browser-audit-turntable")).distanceTo(parked) < 1e-6);
  const editable = fixture.renderedAsset();
  await fixture.back();
  assert.ok(fixture.renderedAsset() === editable);
  assert.deepEqual(fixture.trace, [{ kind: "full", url: path }]);
  assert.equal(fixture.loadouts.getState().defaultHero, "brz");
});
