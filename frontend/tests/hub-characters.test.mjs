import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import fullRookLoadout from "./fixtures/rook-layer-loadout.json" with { type: "json" };
import { createServer } from "vite";

const palette = { base: "#38261b", roots: "#110f15", highlights: "#b08c43", tips: "#a84c69", highlightStrength: .42, tipBlend: .77 };
const look = { id: "mara-vega", outfit: "dockwear", driver_id: "brz-female", prop: "shop-bag",
  appearance: { hair: "Flora_01", hair_color: "original", skin: "mahogany", headwear: "none", color: "#123456",
    brow_style: "tapered", brow_adjustments: { thickness: 1, height: -.6, spacing: -1, curvature: 0 },
    hair_palette: palette, hair_groom: { pieces: { crown: palette }, volume: .3, thickness: -.2, bangs: false, crown_braid: true },
    item_colors: { "dockwear:skirt": { color: "#654321" } }, animation_fit: "fitted" },
  garments: { shoes: "local-wave-wedges" }, wardrobeTrial: { set: "gothic-04", shirt: "none", waist: "over", cut: "original" },
  wardrobeEase: 1, removedClothing: ["hat"], bra: true };
const identities = (revision, rows = [{ id: "owner", character: look }], world = 7) => ({ type: "hub_characters", world_id: world, revision, characters: rows });
const motion = (tick, world = 7) => ({ type: "hub_actors", world_id: world, tick,
  actors: [{ id: "owner", feet: [tick / 10, 0, 2], yaw: 0, speed: 2.4, grounded: true }] });

test("hub cosmetics validate atomically and survive the real transport lifecycle", async t => {
  const dom = new JSDOM("", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  class Socket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    send() {}
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    localStorage: dom.window.localStorage, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, WebSocket: Socket,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  let vite, transport;
  try {
    vite = await createServer({ mode: "staging", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
      server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const { useHubStore: hub, resetHub } = await vite.ssrLoadModule("/src/game/hub/hubStore.ts");
    const { decodeHubCharacters, MAX_HUB_CHARACTERS } = await vite.ssrLoadModule("/src/game/hub/hubCharacters.ts");
    const { useNetworkStore: network } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    transport = await vite.ssrLoadModule("/src/net/rustSocket.ts");
    const socket = transport.connectRustServer();
    network.setState({ room_id: 7, playerId: "owner", connected: true });
    const receive = value => socket.onmessage({ data: JSON.stringify(value) });

    await t.test("Rook layers round-trip through the device, named wardrobe and public hub with empty slots preserved", async () => {
      const { isSavedChoice, writeLocalCharacter, readLocalCharacter } = await vite.ssrLoadModule("/src/game/characters/deviceCharacter.ts");
      const { readLocalOutfits, writeLocalOutfit } = await vite.ssrLoadModule("/src/game/characters/localOutfits.ts");
      const legacy = { id: "jules-okafor", outfit: "night-run" };
      const layers = fullRookLoadout;
      assert.equal(Object.keys(layers.slots).length, 12);
      const payload = character => decodeHubCharacters(identities(1, [{ id: "rook", character }]), 7)?.characters.rook;
      for (const choice of [legacy, { ...legacy, rookWardrobe: layers }, { ...legacy, rookWardrobe: { ...layers, slots: {} } }]) {
        assert.equal(isSavedChoice(choice), true);
        writeLocalCharacter(choice);
        assert.deepEqual(readLocalCharacter(), choice);
        writeLocalOutfit("Rook layers", choice);
        assert.deepEqual(readLocalOutfits()["Rook layers"], choice);
        assert.deepEqual(payload(choice), choice);
      }
      for (const bad of [
        { id: "mara-vega", outfit: "dockwear", rookWardrobe: layers },
        ...[null, {}, { slots: {}, dyes: null }, { slots: [] }, { slots: { pants: "dorian-original-06:shirt" } },
          { slots: { top: "unknown" } }, { slots: { top: "dorian-original-06:shirt", leftArm: "rook-medieval:bracer-01" } },
          { slots: {}, dyes: { "rook-base:shirt": { unknown: "#123456" } } },
          { slots: {}, dyes: { "rook-base:shirt": { color: "red" } } },
          { slots: {}, dyes: { unknown: {} } }, { slots: {}, url: "/unexpected.glb" },
        ].map(rookWardrobe => ({ ...legacy, rookWardrobe })),
      ]) {
        assert.equal(isSavedChoice(bad), false);
        assert.equal(payload(bad), undefined);
      }
    });
    await t.test("both actors keep independent makeup through local saves, outfits and the hub", async () => {
      const { writeLocalCharacter, readLocalCharacter } = await vite.ssrLoadModule("/src/game/characters/deviceCharacter.ts");
      const { readLocalOutfits, writeLocalOutfit } = await vite.ssrLoadModule("/src/game/characters/localOutfits.ts");
      for (const [id, outfit] of [["mara-vega", "dockwear"], ["jules-okafor", "race-crew"]]) {
        const appearance = { hair: "natural", hair_color: "original", skin: "original", headwear: "none", color: "original",
          makeup: "mocha", eyeshadow: "champagne", eyeliner: "azure" };
        const packet = character => identities(1, [{ id: "owner", character }]);
        for (const look of [appearance, { ...appearance, blush: "terracotta" }, { ...appearance, blush: "none" }]) {
          const choice = { id, outfit, appearance: look };
          writeLocalCharacter(choice);
          assert.deepEqual(readLocalCharacter(), choice);
          writeLocalOutfit(id, choice);
          assert.deepEqual(readLocalOutfits()[id], choice);
          assert.deepEqual(decodeHubCharacters(packet(choice), 7)?.characters.owner, choice);
        }
        for (const blush of ["champagne", "#bb5566", {}, null]) {
          assert.equal(decodeHubCharacters(packet({ id, outfit, appearance: { ...appearance, blush } }), 7), null);
        }
      }
    });
    await t.test("only Tied Locs can use the same male export on Vesper", () => {
      const withCut = hair => identities(1, [{ id: "owner", character: { ...look,
        appearance: { ...look.appearance, hair, hair_groom: undefined } } }]);
      assert.ok(decodeHubCharacters(withCut("RCut_08"), 7));
      assert.equal(decodeHubCharacters(withCut("RCut_01"), 7), null);
    });
    await t.test("identity can precede motion and remains the same resource across 100 movement updates", () => {
      receive(identities(1));
      const confirmed = hub.getState().characters.owner;
      assert.deepEqual(confirmed, look, "fitted hair, garment IDs and dyes survive without installed assets");
      assert.equal(Object.getPrototypeOf(hub.getState().characters), null);
      for (let tick = 1; tick <= 100; tick++) {
        receive(motion(tick));
        assert.equal(hub.getState().characters.owner, confirmed);
      }
      assert.equal(hub.getState().actors.owner.feet[0], 10);
      assert.equal(hub.getState().characterRevision, 1);
      receive(identities(2, [{ id: "owner", character: structuredClone(look) }, { id: "other", character: { id: "jules-okafor", outfit: "race-crew" } }]));
      assert.equal(hub.getState().characters.owner, confirmed, "another walker joining does not remount an unchanged hero");
      assert.equal(hub.getState().characters.other.id, "jules-okafor");
    });
    await t.test("bad nested data, duplicate IDs, excessive records and prototype keys preserve the last complete table", () => {
      const baseline = hub.getState().characters;
      const invalid = [];
      for (const mutate of [
        choice => { choice.appearance.brow_adjustments.spacing = 1.01; },
        choice => { choice.appearance.brow_adjustments.curvature = NaN; },
        choice => { delete choice.appearance.brow_adjustments.height; },
        choice => { choice.appearance.brow_adjustments.unknown = 0; },
        choice => { choice.appearance.hair_palette.tipBlend = 4; },
        choice => { choice.appearance.hair_groom.volume = -1; },
        choice => { choice.appearance.hair_groom.pieces.extra = palette; },
        choice => { choice.appearance.item_colors = Object.fromEntries(Array.from({ length: 129 }, (_, i) => [`invalid-${i}:skirt`, { color: "#123456" }])); },
        choice => { choice.garments.shoes = "not-a-garment"; },
        choice => { choice.removedClothing = Array.from({ length: 18 }, () => "hat"); },
        choice => { choice.appearance.skin = "unknown-skin"; },
        choice => { choice.identity = "female"; },
        choice => { choice.appearance.personality = "friendly"; },
        choice => { choice.profile = { balance: 500 }; },
        choice => { choice.modelUrl = "https://untrusted.invalid/mesh.glb"; },
      ]) {
        const choice = structuredClone(look); mutate(choice);
        invalid.push(identities(3, [{ id: "owner", character: { id: "mara-vega", outfit: "shop-crew" } }, { id: "bad", character: choice }]));
      }
      for (const id of ["__proto__", "constructor", "prototype", "x".repeat(65)]) invalid.push(identities(3, [{ id, character: look }]));
      invalid.push(identities(3, [{ id: "owner", character: look }, { id: "owner", character: look }]));
      invalid.push(identities(3, Array.from({ length: MAX_HUB_CHARACTERS + 1 }, (_, i) => ({ id: `actor-${i}`, character: look }))));
      invalid.push({ ...identities(3), revision: NaN }, { ...identities(3), revision: -1 });
      for (const packet of invalid) {
        assert.equal(decodeHubCharacters(packet, 7), null);
        receive(packet);
        assert.equal(hub.getState().characters, baseline);
        assert.equal(hub.getState().characterRevision, 2);
      }
      assert.equal({}.outfit, undefined);
    });
    await t.test("equips replace once, stale/wrong-world frames cannot undo them, and the empty table removes departed actors", () => {
      const changed = { ...look, outfit: "shop-crew" };
      receive(identities(3, [{ id: "owner", character: changed }]));
      const confirmed = hub.getState().characters.owner;
      assert.equal(confirmed.outfit, "shop-crew");
      for (const packet of [identities(2), identities(3), identities(99, [], 8)]) receive(packet);
      assert.equal(hub.getState().characters.owner, confirmed);
      assert.equal(hub.getState().characters.other, undefined);
      receive(identities(4, []));
      assert.deepEqual(Object.keys(hub.getState().characters), []);
      receive(identities(3));
      assert.deepEqual(Object.keys(hub.getState().characters), []);
    });
    await t.test("taxi pickup follows the walker in the current room and clears on arrival", () => {
      const frame = (tick, taxi, world = 7) => {
        const packet = motion(tick, world);
        packet.actors[0].taxi = taxi;
        return packet;
      };
      const ride = { stage: "ready", cab: [2.6, .12, -3.7], yaw: 0 };
      receive(frame(201, ride));
      assert.deepEqual(hub.getState().actors.owner.taxi, ride);
      receive(frame(202, { ...ride, stage: "riding" }, 8));
      assert.equal(hub.getState().actors.owner.taxi.stage, "ready");
      receive(frame(202, { ...ride, stage: "riding" }));
      assert.equal(hub.getState().actors.owner.taxi.stage, "riding");
      receive(frame(203, undefined));
      assert.equal(hub.getState().actors.owner.taxi, undefined);
      receive(frame(204, { ...ride, cab: [null, 0, 0] }));
      assert.equal(hub.getState().actors.owner.taxi, undefined);
      assert.ok(hub.getState().actors.owner.grounded);
    });
    await t.test("world changes and disconnects clear cosmetics; a restored connection accepts its new baseline", () => {
      receive(identities(5));
      receive({ type: "world_changed", world: { id: 8, name: "Another world", map: "road_precision", team: "blue" } });
      assert.equal(network.getState().room_id, 8);
      assert.deepEqual(Object.keys(hub.getState().characters), []);
      receive(identities(6));
      assert.deepEqual(Object.keys(hub.getState().characters), []);
      receive(identities(1, [{ id: "restored", character: look }], 8));
      assert.equal(hub.getState().characters.restored.outfit, "dockwear");
      receive(motion(1, 8));
      assert.equal(hub.getState().characters.restored.outfit, "dockwear");
      transport.disconnectRustServer();
      assert.deepEqual(Object.keys(hub.getState().characters), []);
      assert.equal(hub.getState().world, null);
      resetHub();
    });
  } finally {
    transport?.disconnectRustServer();
    await vite?.close(); dom.window.close();
    for (const [key, value] of previous) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
