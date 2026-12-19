import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h, Fragment, Suspense } from "react";
import { createRoot, extend, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { createServer } from "vite";

test("the garage reveals only a painted matching local vehicle, with bounded recovery", async t => {
  const vite = await createServer({ appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false } });
  extend(THREE);
  const renderer = createRoot(new EventTarget());
  const previous = new Map(["window", "requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout", "IS_REACT_ACT_ENVIRONMENT"]
    .map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const nativeTimeout = setTimeout, nativeClear = clearTimeout;
  const ticks = new Map(), timeouts = new Map();
  let sequence = 0, store, generation = 0, elapsed = 0;
  try {
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { GarageWorldReveal, GarageWorldReadinessDeadline } = await load("game/preview/GarageWorldReveal.tsx");
    const { VehiclePresentation } = await load("vehicles/VehicleReadiness.tsx");
    const { useGarageParking: parking } = await load("game/preview/garageParkingStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useWorldCatalog: catalog } = await load("store/selection/worldCatalog.ts");
    const { useAlphaStore: alpha } = await load("store/alpha/alphaStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    const { useHeroLoadouts: loadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
    const { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { recordAppliedPlayerCamera } = await load("game/modes/tools/worldEntryReadiness.ts");
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    globalThis.requestAnimationFrame = callback => { const id = ++sequence; ticks.set(id, callback); return id; };
    globalThis.cancelAnimationFrame = id => ticks.delete(id);
    globalThis.setTimeout = (callback, ms, ...args) => {
      if (ms !== 45000) return nativeTimeout(callback, ms, ...args);
      const id = ++sequence; timeouts.set(id, callback); return id;
    };
    globalThis.clearTimeout = id => { if (!timeouts.delete(id)) nativeClear(id); };
    await renderer.configure({ frameloop: "never", size: { width: 640, height: 360, top: 0, left: 0 },
      gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    const profile = { id: "account", active_character_id: "same-career" };
    social.setState({ view: { profile } });
    loadouts.getState().adopt(profile.id, "brz");
    catalog.setState({ maps: [{ id: "harbor_gate" }] });
    alpha.getState().chooseHero("brz");
    network.setState({ playerId: "local-driver", connected: true, room_id: 7 });
    world.setState({ map: { map_id: "harbor_gate" } });
    const animations = [];
    const surface = { current: { animate(frames, timing) {
      const animation = { frames, timing, onfinish: null, cancelled: false, cancel() { this.cancelled = true; } };
      animations.push(animation); return animation;
    } } };
    const begin = async (sky = "foggy_day") => {
      generation++;
      animations.length = 0;
      await act(async () => {
        network.setState({ playerId: "local-driver", connected: true, room_id: 7 });
        network.getState().setSnapshot({ tick: generation, entities: [{ id: "local-driver", vehicle_id: "brz",
          position: [-57, .43, -270], rotation: [0, 0, 0, 1] }] });
        game.setState({ camera: "FIRST_PERSON" });
        social.setState({ view: { profile } });
        world.setState({ map: { map_id: "harbor_gate", sky } });
        parking.setState({ driving: true, committingDeparture: true, departurePhase: null,
          departureTarget: { worldId: 7, map: "harbor_gate", playerId: "local-driver", vehicle: "brz", ownerId: profile.id, careerId: profile.active_character_id } });
        ui.setState({ screen: "sandbox", mainWorldError: "", isModeLoading: true });
      });
    };
    const blocker = () => {
      let release;
      const result = { pending: true, promise: new Promise(resolve => { release = resolve; }), release() { result.pending = false; release(); } };
      return result;
    };
    function AuthoredBody({ blocked }) {
      if (blocked?.pending) throw blocked.promise;
      return h("mesh", { name: "authored-body" }, h("boxGeometry", { args: [1, 1, 1] }), h("meshBasicMaterial"));
    }
    function WorldPending({ blocked }) { if (blocked?.pending) throw blocked.promise; return null; }
    function AppliedCamera({ enabled }) {
      useFrame(({ camera, clock }) => {
        if (!enabled || !network.getState().getMe()) return;
        camera.position.set(-57, 1.43, -270);
        recordAppliedPlayerCamera(camera, clock.elapsedTime, "local-driver", "brz", "FIRST_PERSON");
      }, -1);
      return null;
    }
    const render = async (entityId, vehicleId = "brz", state = "ready", blocked = {}) => act(async () => {
      store = renderer.render(h(Fragment, null,
        h(GarageWorldReadinessDeadline, { key: `deadline-${generation}` }),
        h(Suspense, { fallback: null, key: generation }, h(WorldPending, { blocked: blocked.world }),
          h(AppliedCamera, { enabled: blocked.camera !== true }),
          h(GarageWorldReveal, { surface }),
          h(Suspense, { fallback: h("group", { name: "fleet-exterior-proxy" }) },
            entityId ? h(VehiclePresentation, { entityId, vehicleId, state }, h(AuthoredBody, { blocked: blocked.model }))
              : h("group", { name: "fleet-exterior-proxy" })))));
    });
    const frame = () => act(async () => store.getState().advance(elapsed += .1, false));
    const paint = () => act(async () => { const callbacks = [...ticks.values()]; ticks.clear(); callbacks.forEach(callback => callback(elapsed)); });

    await t.test("the exit covers all three bays and manual camera angles without drawing a substitute street", async () => {
      const { GarageExitApron } = await load("game/preview/GarageExitApron.tsx");
      const { garageBayMotion } = await load("game/preview/garageBayMotion.ts");
      const { GARAGE_BAY_DOORS } = await load("game/preview/garageDoorLayout.ts");
      await act(async () => { store = renderer.render(h(GarageExitApron)); });
      await frame();
      const { scene, camera } = store.getState(), apron = scene.getObjectByName("garage-exit-apron");
      assert.equal(apron.visible, false);
      assert.equal(scene.getObjectByName("garage-departure-yard"), undefined);
      apron.geometry.computeBoundingBox();
      assert.equal(apron.geometry.boundingBox.min.z, GARAGE_BAY_DOORS[0].position[2]);
      for (const [i, { position: [x, , z] }] of GARAGE_BAY_DOORS.entries()) {
        garageBayMotion.setOpen(i, true, performance.now() - 2000);
        await frame();
        assert.equal(apron.visible, true);
        for (const slope of [-1, 0, 1]) {
          const origin = new THREE.Vector3(x, 1.2, z + 3);
          const sightline = new THREE.Vector3(slope, .08, 1).normalize();
          const hits = new THREE.Raycaster(origin, sightline).intersectObject(apron);
          assert.ok(hits[0]?.distance > 9, "outside light stays past the drivable pavement");
          const floor = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(apron);
          assert.ok(Math.abs(floor[0]?.point.y) < .02);
        }
        garageBayMotion.setOpen(i, false, performance.now() - 2000);
        await frame();
        assert.equal(apron.visible, false);
      }
      camera.position.z = 10;
      await frame();
      assert.equal(apron.visible, true, "the surface remains while the camera clears a closing shutter");
    });

    await t.test("a single cancellable dip reaches black, then only daylight gets a gentle warm lift", async () => {
      for (const sky of ["foggy_day", "starry_night"]) {
        await begin(sky); await render("local-driver"); await frame(); await paint();
        assert.equal(animations.length, 1);
        const [{ frames, timing }] = animations;
        assert.ok(timing.duration < 800);
        assert.equal(frames[0].opacity, 0);
        const dark = frames.filter(f => f.opacity === 1 && f.filter.startsWith("brightness(0)"));
        assert.equal(dark.length, 2);
        assert.ok((dark[1].offset - dark[0].offset) * timing.duration >= 50);
        assert.equal(frames.at(-2).filter, sky === "foggy_day" ? "brightness(1.12) sepia(0.1)" : "brightness(1) sepia(0)");
        assert.equal(frames.at(-1).filter, "none");
        assert.equal(frames.at(-1).opacity, 1);
        assert.equal(parking.getState().committingDeparture, true);
        await act(async () => animations[0].onfinish());
      }
    });

    await t.test("reduced motion skips the dip and sun lift but still waits for the painted frame", async () => {
      const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
      preferences.setState({ reducedMotion: true });
      try {
        await begin(); await render("local-driver"); await frame();
        assert.equal(parking.getState().committingDeparture, true);
        await paint();
        assert.equal(animations.length, 0);
        assert.equal(parking.getState().committingDeparture, false);
      } finally { preferences.setState({ reducedMotion: false }); }
    });

    await t.test("the map, a proxy, another player and the old vehicle cannot release the garage", async () => {
      await begin(); await render(); await frame(); await paint();
      assert.equal(animations.length, 0);
      assert.equal(parking.getState().committingDeparture, true);
      await render("other-driver"); await frame(); await paint();
      assert.equal(animations.length, 0);
      await render("local-driver", "sierra"); await frame(); await paint();
      assert.equal(animations.length, 0);
      await render("local-driver"); await frame();
      assert.equal(animations.length, 0, "the committed detail still needs a drawn frame");
      await paint();
      assert.equal(animations.length, 1);
      assert.equal(parking.getState().committingDeparture, true, "the retained shot lasts through the fade");
      await act(async () => animations[0].onfinish());
      assert.equal(parking.getState().committingDeparture, false);
      assert.equal(ui.getState().isModeLoading, false);
    });

    await t.test("a full local model cannot reveal the origin before its camera applies a pose", async () => {
      await begin(); await render("local-driver", "brz", "ready", { camera: true });
      await frame(); await paint();
      assert.equal(animations.length, 0);
      assert.equal(parking.getState().committingDeparture, true);
      await render("local-driver"); await frame(); await paint();
      assert.equal(animations.length, 1);
      await act(async () => animations[0].onfinish());
    });

    await t.test("a vehicle replaced before the paint callback cannot reveal stale detail", async () => {
      await begin(); await render("local-driver"); await frame();
      await render("local-driver", "sierra"); await paint();
      assert.equal(animations.length, 0);
      assert.equal(parking.getState().committingDeparture, true);
      await render("local-driver"); await frame(); await paint();
      assert.equal(animations.length, 1);
      await act(async () => animations[0].onfinish());
    });

    await t.test("a suspended full model cannot publish its marker before decoding completes", async () => {
      const model = blocker();
      await begin(); await render("local-driver", "SCION_FRS", "ready", { model }); await frame(); await paint();
      assert.equal(animations.length, 0);
      assert.equal(store.getState().scene.getObjectByName("vehicle-presentation-local-driver"), undefined);
      await act(async () => model.release()); await frame(); await paint();
      assert.equal(animations.length, 1, "the FR-S alias satisfies the pinned BRZ model after it actually appears");
      await act(async () => animations[0].onfinish());
    });

    await t.test("an earlier detail hidden by a later Suspense fallback cannot release the held frame", async () => {
      await begin(); await render("local-driver");
      const model = blocker();
      await render("local-driver", "brz", "ready", { model }); await frame(); await paint();
      const hidden = store.getState().scene.getObjectByName("vehicle-presentation-local-driver");
      assert.equal(hidden.visible, false, "React retains but hides the previously committed primary subtree");
      assert.equal(animations.length, 0);
      await act(async () => model.release()); await frame(); await paint();
      assert.equal(animations.length, 1);
      await act(async () => animations[0].onfinish());
    });

    await t.test("a full model suspended during the blend restores the garage and needs a fresh painted frame", async () => {
      await begin(); await render("local-driver"); await frame(); await paint();
      assert.equal(animations.length, 1);
      const abandoned = animations[0], model = blocker();
      await render("local-driver", "brz", "ready", { model }); await frame();
      assert.equal(abandoned.cancelled, true, "canceling the fill restores the handoff surface's hidden CSS state");
      assert.equal(abandoned.onfinish, null, "the abandoned blend cannot complete the departure");
      assert.equal(parking.getState().committingDeparture, true);
      assert.equal(ui.getState().isModeLoading, true);
      await paint();
      assert.equal(animations.length, 1, "the fallback cannot start a replacement blend");
      await act(async () => model.release()); await frame();
      assert.equal(animations.length, 1, "restored detail must draw again before blending");
      await paint();
      assert.equal(animations.length, 2);
      await act(async () => animations[1].onfinish());
      assert.equal(parking.getState().committingDeparture, false);
      assert.equal(ui.getState().isModeLoading, false);
    });

    await t.test("readiness lost at animation completion cancels its fill even before the next world frame", async () => {
      await begin(); await render("local-driver"); await frame(); await paint();
      const abandoned = animations[0];
      const vehicle = store.getState().scene.getObjectByName("vehicle-presentation-local-driver");
      vehicle.visible = false;
      await act(async () => abandoned.onfinish());
      assert.equal(abandoned.cancelled, true);
      assert.equal(abandoned.onfinish, null);
      assert.equal(parking.getState().committingDeparture, true);
      vehicle.visible = true;
      await frame(); await paint();
      assert.equal(animations.length, 2);
      await act(async () => animations[1].onfinish());
      assert.equal(parking.getState().committingDeparture, false);
    });

    for (const kind of ["player", "career", "room"]) await t.test(`a changed ${kind} cannot satisfy the previous departure`, async () => {
      await begin(); await render("local-driver"); await frame();
      await act(async () => {
        if (kind === "player") network.setState({ playerId: "replacement-driver" });
        else if (kind === "career") social.setState({ view: { profile: { ...profile, active_character_id: "replacement-career" } } });
        else network.setState({ room_id: 8 });
      });
      await paint();
      assert.equal(ui.getState().screen, "main");
      assert.match(ui.getState().mainWorldError, /session changed/);
      assert.equal(animations.length, 0);
    });

    await t.test("a failed full vehicle returns to Retry without exposing its proxy or replacing the career", async () => {
      await begin(); await render("local-driver", "brz", "failed"); await frame();
      assert.equal(animations.length, 0);
      assert.equal(ui.getState().screen, "main");
      assert.match(ui.getState().mainWorldError, /vehicle could not finish loading/);
      assert.equal(parking.getState().committingDeparture, false);
      assert.equal(social.getState().view.profile, profile);
      assert.equal(loadouts.getState().defaultHero, "brz");
    });

    await t.test("a stalled local model has a bounded failure and the next attempt can succeed", async () => {
      await begin(); await render();
      const expire = [...timeouts.values()].at(-1);
      assert.equal(typeof expire, "function");
      await act(async () => expire());
      assert.equal(ui.getState().screen, "main");
      assert.match(ui.getState().mainWorldError, /Try Enter World again/);
      assert.equal(animations.length, 0);
      await begin(); await render("local-driver"); await frame(); await paint();
      assert.equal(animations.length, 1);
      await act(async () => animations[0].onfinish());
      assert.equal(ui.getState().screen, "sandbox");
      assert.equal(parking.getState().committingDeparture, false);
    });

    await t.test("the deadline runs even while the entire world Suspense boundary is pending", async () => {
      const world = blocker();
      await begin(); await render("local-driver", "brz", "ready", { world });
      const expire = [...timeouts.values()].at(-1);
      assert.equal(typeof expire, "function");
      await act(async () => expire());
      assert.equal(ui.getState().screen, "main");
      assert.match(ui.getState().mainWorldError, /could not finish loading/);
      assert.equal(animations.length, 0);
      await act(async () => world.release());
      await frame(); await paint();
      assert.equal(animations.length, 0, "a late world cannot revive a timed-out handoff");
    });
  } finally {
    await act(async () => renderer.unmount());
    await vite.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
