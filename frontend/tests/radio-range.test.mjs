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
      fetch: async url => {
        assert.match(url, /^\/__staging-assets\/[a-f0-9]{64}\/models\/radio\/[^/]+\.(mp3|m4a)\.bin$/);
        return new Response("recording");
      },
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
      localStorage.setItem("avenlab.radio.station.v1", "midnight-pass");
      snapshot({ ...car, kind: "car" });
      assert.equal(radio.useRadioStore.getState().stationId,"midnight-pass");
      assert.equal(radio.useRadioStore.getState().trackCount > 0,true);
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

    await t.test("the occupied water wreck keeps its song and clock until dry land", async () => {
      const station = radio.radioStations[0];
      await radio.tuneRadioStation(station.id, station.tracks.find(track => !track.id.startsWith("review-")).id);
      const song = speaker;
      const state = () => radio.useRadioStore.getState();
      const wreck = { ...car, health: { defeated: true, last_damage_kind: "water" } };
      song.currentTime = 47;
      snapshot(wreck);
      expectRange(true, "aboard the sinking road car");
      assert.equal(state().submerged, true);
      assert.equal(song.paused, false);
      assert.ok(song.volume > 0 && song.volume < state().volume);
      radio.toggleRadioMute();
      assert.equal(song.volume, 0);
      radio.toggleRadioMute();
      snapshot(car);
      assert.equal(state().submerged, false);
      assert.equal(song.volume, state().volume);
      assert.equal(speaker, song);
      assert.equal(song.currentTime, 47);
      assert.equal(song.paused, false);

      await radio.setRadioPower(false);
      snapshot(wreck);
      snapshot(car);
      assert.equal(song.paused, true);
      await radio.setRadioPower(true);
      snapshot(wreck);
      walk([11, 0, -4.65]);
      expectRange(false, "a walker cannot listen through a submerged wreck");
      snapshot(car);
      walk(null);
    });

    await t.test("wet and dry mixes reuse each media source and release retired decks", async () => {
      const shared = await load("audio/sharedAudio.ts");
      const { setRadioMediaLevel, releaseRadioMedia } = await load("audio/radioWaterMix.ts");
      const shelves = [], sources = [], gains = [];
      const node = properties => ({ connect(to) { return to; }, disconnect() { this.disconnected = true; }, ...properties });
      const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime() {},
        setTargetAtTime(target) { this.value = target; } });
      dom.window.AudioContext = class {
        state = "running"; currentTime = 0; destination = node();
        createGain() { const gain = node({ gain: param() }); gains.push(gain); return gain; }
        createDynamicsCompressor() { return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }); }
        createMediaElementSource(element) { const source = node({ element }); sources.push(source); return source; }
        createBiquadFilter() {
          const shelf = node({ context: this, frequency: param(), gain: param() });
          shelves.push(shelf);
          return shelf;
        }
        async close() { this.state = "closed"; }
      };
      try {
        const fixed = { get volume() { return 1; }, muted: false };
        setRadioMediaLevel(fixed, 0, false);
        assert.equal(fixed.muted, true, "mute still works before an audio context is available");
        setRadioMediaLevel(fixed, .4, false);
        assert.equal(fixed.muted, false);
        assert.ok(shared.unlockVehicleAudio());
        const song = dom.window.document.createElement("audio"), incoming = dom.window.document.createElement("audio");
        setRadioMediaLevel(song, .6, false);
        assert.equal(sources.length, 0);
        setRadioMediaLevel(song, .6, true);
        setRadioMediaLevel(incoming, .1, true);
        assert.ok(shelves.every(shelf => shelf.type === "highshelf" && shelf.gain.value < 0));
        setRadioMediaLevel(song, .6, false);
        setRadioMediaLevel(incoming, 0, false);
        assert.deepEqual(sources.map(source => source.element), [song, incoming]);
        assert.deepEqual(shelves.map(shelf => shelf.gain.value), [0, 0]);
        assert.equal(song.volume, .6);
        assert.equal(incoming.volume, 0);
        releaseRadioMedia(song);
        releaseRadioMedia(incoming);
        assert.ok([...sources, ...shelves].every(node => node.disconnected));
        setRadioMediaLevel(fixed, .45, false);
        const trim = gains.at(-1);
        assert.equal(trim.gain.value, .45, "fixed media volume uses its own gain");
        setRadioMediaLevel(fixed, 0, false);
        assert.equal(trim.gain.value, 0);
        setRadioMediaLevel(fixed, .7, true);
        assert.equal(trim.gain.value, .7 * .78);
        setRadioMediaLevel(fixed, 1, false);
        assert.equal(trim.gain.value, 1);
        assert.equal(sources.length, 3, "volume and water changes reuse the same media route");
        releaseRadioMedia(fixed);
        assert.ok(trim.disconnected);
      } finally {
        shared.disposeSharedVehicleAudio();
        delete dom.window.AudioContext;
      }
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
      assert.ok(radio.useRadioStore.getState().powered, "boarding preserves the saved power choice");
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
