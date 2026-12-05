import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("radio range follows the local listener independently of the HUD and camera", async t => {
  const dom = new JSDOM("", { url: "http://localhost/", pretendToBeVisual: true });
  const saved = new Map();
  let server, uninstall, speaker;
  try {
    for (const [key, value] of Object.entries({
      window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
      navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement,
      Audio: class {
        constructor() { speaker = this; this.paused = true; }
        async play() { this.paused = false; this.onplay?.(); }
        pause() { this.paused = true; this.onpause?.(); }
      },
    })) {
      saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    server = await createServer({
      mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
    });
    const load = path => server.ssrLoadModule("/src/" + path);
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useGarageParking: garage } = await load("game/preview/garageParkingStore.ts");
    const { useHubStore: hub, receiveHubActors } = await load("game/hub/hubStore.ts");
    const { useNetworkStore: net } = await load("store/session/networkStore.ts");
    const { useRenderSettingsStore: display } = await load("store/presentation/renderSettingsStore.ts");
    const radio = await load("store/radio/radioStore.ts");
    const { installRadioRange } = await load("audio/radioRange.ts");
    const expectRange = (expected, reason) => assert.equal(radio.useRadioStore.getState().inRange, expected, reason);
    const car = { id: "owner", room_id: 7, kind: "vehicle", vehicle_id: "brz", position: [11, .4, -7],
      rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] };
    const other = { ...car, id: "visitor", position: [26, .4, -7] };
    let tick = 0;
    const snapshot = (...entities) => net.getState().setSnapshot({ tick: ++tick, entities });
    const walk = feet => receiveHubActors({ world_id: 7, tick: ++tick,
      actors: feet ? [{ id: car.id, feet, grounded: true, speed: 0, yaw: 0 }] : [] }, 7);
    uninstall = installRadioRange();

    await t.test("only an admitted local car can play in the world", () => {
      expectRange(false, "no source on startup");
      ui.setState({ screen: "sandbox", isModeLoading: false, overlay: null });
      net.setState({ connected: true, playerId: car.id, room_id: 7 });
      expectRange(false, "waiting for the car");
      snapshot(other);
      expectRange(false, "only another player's car");
      snapshot({ ...car, room_id: 9 });
      expectRange(false, "old room");
      snapshot({ ...car, kind: "drone", vehicle_id: "drone" });
      expectRange(false, "no car");
      snapshot({ ...car, vehicle_id: "louisiana" });
      expectRange(false, "marine vehicle");
      snapshot({ ...car, vehicle_id: null });
      expectRange(false, "unassigned vehicle");
      snapshot({ ...car, kind: "car" });
      expectRange(true, "legacy car snapshots");
      snapshot({ ...car, health: { defeated: true } });
      expectRange(false, "recovery");
      snapshot(car, other);
      assert.equal(hub.getState().world, null);
      expectRange(true, "driving in a room without walking");
      display.setState({ hud: false });
      ui.getState().openCockpit("radio");
      expectRange(true, "the radio page works with the HUD hidden");
      ui.setState({ overlay: "world_builder" });
      expectRange(false, "editor overlay");
      ui.setState({ overlay: null, isModeLoading: true });
      expectRange(false, "loading");
      ui.setState({ isModeLoading: false });
      expectRange(true, "world ready");
    });

    await t.test("walking checks both rotated doors, the vertical layer and the parked car's current position", async () => {
      const station = radio.radioStations[0];
      await radio.tuneRadioStation(station.id, station.tracks.find(track => !track.id.startsWith("review-")).id);
      assert.equal(speaker.paused, false);
      walk([11, 0, -4.65]);
      expectRange(true, "near the first door");
      walk([11, 0, -9.35]);
      expectRange(true, "near the opposite door");
      walk([11, 3, -9.35]);
      expectRange(false, "different floor");
      assert.equal(speaker.paused, true);
      walk([13.35, 0, -7]);
      expectRange(false, "same distance but past the nose of the rotated car");
      walk([26, 0, -5.5]);
      hub.setState({ nearby: { kind: "vehicle", id: other.id, label: "BRZ", reachable: true } });
      expectRange(false, "another car cannot relay the local playlist");
      snapshot({ ...car, position: [26, .4, -7] });
      expectRange(true, "car moved close while the listener stayed still");
      snapshot(car);
      expectRange(false, "car moved away");
      walk(null);
      expectRange(true, "re-entered the car");
      assert.equal(speaker.paused, false);
      net.getState().setPlayerId("replacement");
      expectRange(false, "the previous player's car is no longer ours");
      net.getState().setPlayerId(car.id);
      expectRange(true, "local car restored");
      net.getState().setConnected(false);
      expectRange(false, "disconnected");
    });

    await t.test("the garage permits driving and departure after boarding, never passive previews", () => {
      ui.setState({ screen: "main" });
      expectRange(false, "standing in the garage");
      garage.setState({ departurePhase: "boarding" });
      expectRange(false, "boarding has not completed");
      garage.getState().finishBoarding();
      expectRange(true, "rolling");
      garage.getState().reachApron();
      expectRange(true, "outside");
      garage.setState({ departurePhase: null });
      expectRange(false, "departure cancelled");
      garage.getState().start();
      expectRange(true, "manual garage driving");
      for (const screen of ["welcome", "heroes", "world_builder", "hero_select", "sandbox_setup"]) {
        ui.setState({ screen });
        expectRange(false, screen);
      }
      ui.setState({ screen: "main" });
      expectRange(true, "back in the garage car");
      assert.equal(speaker.paused, true, "logging out clears the previous session's resume request");
      garage.getState().park();
      expectRange(false, "parked and got out");
      garage.getState().start();
      expectRange(true, "driving again");
      uninstall();
      uninstall = undefined;
      expectRange(false, "listener disposed");
      assert.equal(speaker.paused, true);
      garage.getState().park();
      garage.getState().start();
      expectRange(false, "a disposed listener cannot resume playback");
    });
  } finally {
    uninstall?.();
    await server?.close();
    dom.window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
