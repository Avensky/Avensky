import assert from "node:assert/strict";
import test from "node:test";
import { Ray, Vector3 } from "three";
import { decodeHubQuest, newerQuest, canReachQuest, questAction, questObjective, questMatchesMap, INEZ_ANCHOR, SHIPMENT_ANCHOR } from "../src/game/hub/hubQuestModel.ts";
import { pickQuestTarget } from "../src/game/hub/hubQuestTargeting.ts";

const view = (extra = {}) => ({
  id: "borrowed_keys.q04", career_id: "career-a", stage: "available", cash: 0, reward: 500,
  world_id: 4, revision: "installed-harbor-r1", server_now: 100, sequence: 1,
  npc: { id: "inez", position: [0, 0, 0], yaw: 0, busy: false, owned: false, available_at: 0 },
  shipment: { position: [0, 0, 10], generation: 7, available_at: 0, available: true }, ...extra,
});

test("delivery views are scoped to the current room and saved career and reject malformed authority", () => {
  const valid = view();
  assert.equal(decodeHubQuest(valid, 4, "career-a"), valid);
  for (const bad of [view({ career_id: "career-b" }), view({ world_id: 5 }), view({ cash: -1 }), view({ stage: "won" }), view({ sequence: NaN }), view({ npc: { ...valid.npc, position: [0, Infinity, 0] } })]) {
    assert.equal(decodeHubQuest(bad, 4, "career-a"), null);
  }
  assert.equal(newerQuest(view({ sequence: 8 }), view({ sequence: 7 })), false);
  assert.equal(newerQuest(view({ sequence: 8 }), view({ sequence: 7, revision: "old-content" })), false);
  assert.equal(newerQuest(view({ sequence: 8 }), view({ sequence: 8, revision: "old-content" })), false);
  assert.equal(newerQuest(view({ sequence: 8 }), view({ sequence: 9 })), true);
});

test("a turn, an accepted job and a real available shipment are separate requirements", () => {
  const initial = view();
  assert.equal(questAction(initial, INEZ_ANCHOR).action, "quest_talk");
  assert.equal(questAction(initial, SHIPMENT_ANCHOR).action, null);
  assert.equal(questAction(view({ npc: { ...initial.npc, busy: true } }), INEZ_ANCHOR).action, null);
  assert.equal(questAction(view({ npc: { ...initial.npc, busy: true, owned: true } }), INEZ_ANCHOR).action, "quest_accept");
  const taken = view({ stage: "collect", shipment: { ...initial.shipment, available: false, available_at: 160 } });
  assert.equal(questAction(taken, SHIPMENT_ANCHOR).action, null);
  assert.match(questObjective(taken), /Wait for the next/);
  assert.match(questObjective({ ...taken, route_changed: true }), /replacement crate/);
  assert.equal(questAction({ ...taken, shipment: { ...taken.shipment, available: true, generation: 8 } }, SHIPMENT_ANCHOR).action, "quest_collect");
  assert.equal(questAction(view({ stage: "deliver", npc: { ...initial.npc, busy: true, owned: true } }), INEZ_ANCHOR).action, "quest_deliver");
});

test("public quest targeting selects stable authored IDs and rejects a different floor", () => {
  const state = view();
  assert.equal(canReachQuest([2.4, 0, 0], state.npc.position), true);
  assert.equal(canReachQuest([0, 3, 0], state.npc.position), false);
  const ray = new Ray(new Vector3(0, .65, -4), new Vector3(0, 0, 1));
  assert.equal(pickQuestTarget(ray, state, [0, 0, -1])?.target.id, INEZ_ANCHOR);
  assert.equal(pickQuestTarget(ray, state, [0, 3, -1])?.target.reachable, false);
  assert.equal(pickQuestTarget(ray, state, [0, 0, -1], 2), undefined);
  const nameplateRay = new Ray(new Vector3(.7, 2.12, -4), new Vector3(0, 0, 1));
  assert.equal(pickQuestTarget(nameplateRay, state, [0, 0, -1])?.target.id, INEZ_ANCHOR, "tapping Inez's visible nameplate selects her");
});

test("a revised Harbor cannot show or target an old quest anchor with the same ID", () => {
  const state = view();
  const map = { map_id: "harbor_gate", map_revision: state.revision, cell: [360, 360], layout: { kind: "fixed_grid", origin: [0, 0] }, authored_layout: { objects: [
    { id: INEZ_ANCHOR, position: state.npc.position, yaw: 0 }, { id: SHIPMENT_ANCHOR, position: state.shipment.position, yaw: 0 },
  ] } };
  assert.equal(questMatchesMap(state, map), true);
  assert.equal(questMatchesMap(state, { ...map, map_revision: "newly-installed-map" }), false);
  assert.equal(questMatchesMap(state, { ...map, map_revision: undefined }), false);
  assert.equal(questMatchesMap(state, { ...map, authored_layout: { objects: [{ ...map.authored_layout.objects[0], position: [7, 0, 0] }, map.authored_layout.objects[1]] } }), false);
  assert.equal(questMatchesMap(state, { ...map, authored_layout: { objects: [map.authored_layout.objects[0]] } }), false);
  const shifted = { ...state, npc: { ...state.npc, position: [360, 0, -720] }, shipment: { ...state.shipment, position: [360, 0, -710] } };
  assert.equal(questMatchesMap(shifted, { ...map, layout: { kind: "fixed_grid", origin: [1, -2] } }), true);
});

test("quest projection preserves GPS, baselines restored rewards and ignores stale room results", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { receiveHubQuest, resetHubQuest, useHubQuestStore, projectHubQuestMission } = await vite.ssrLoadModule("/src/game/hub/hubQuestStore.ts");
    const { useNavigationStore } = await vite.ssrLoadModule("/src/store/world/navigationStore.ts");
    const { useMissionRadioStore } = await vite.ssrLoadModule("/src/store/missions/missionRadioStore.ts");
    const nav = useNavigationStore.getState(), radio = useMissionRadioStore.getState();
    nav.setDestination({ x: 90, y: 6, z: 80 });
    receiveHubQuest(view({ stage: "complete", cash: 500 }), 4, "career-a");
    assert.equal(useMissionRadioStore.getState().history.length, 0, "restoring an already paid delivery is not a new reward event");
    resetHubQuest();
    receiveHubQuest(view({ stage: "deliver", sequence: 9 }), 4, "career-a");
    projectHubQuestMission(useHubQuestStore.getState().view);
    assert.equal(useNavigationStore.getState().mission.title, "First Delivery");
    receiveHubQuest(view({ stage: "complete", cash: 500, sequence: 10 }), 4, "career-a");
    receiveHubQuest(view({ stage: "complete", cash: 500, sequence: 10 }), 4, "career-a");
    receiveHubQuest(view({ stage: "collect", sequence: 8 }), 4, "career-a");
    assert.equal(useHubQuestStore.getState().view.stage, "complete");
    assert.equal(useMissionRadioStore.getState().history.length, 1);
    assert.match(useMissionRadioStore.getState().history[0].message, /500 AVB/);
    assert.doesNotMatch(useMissionRadioStore.getState().history[0].message, /\$|\bCash\b/i);
    receiveHubQuest(view({ cash: 9000, sequence: 11 }), 9, "career-a");
    receiveHubQuest(view({ cash: 9000, sequence: 11 }), 4, "career-b");
    assert.equal(useHubQuestStore.getState().view.cash, 500);
    assert.deepEqual(useNavigationStore.getState().destination, { x: 90, y: 6, z: 80 });
    radio.publish({ id: "other", source: "ctf", kind: "update", title: "Match", message: "Retain other sources" });
    resetHubQuest();
    assert.equal(useNavigationStore.getState().mission, null);
    assert.deepEqual(useMissionRadioStore.getState().history.map(item => item.id), ["other"]);
    assert.deepEqual(useNavigationStore.getState().destination, { x: 90, y: 6, z: 80 });
  } finally { await vite.close(); }
});

test("opening and reprise resolve to the same equipped singer even with old vocal takes installed", async () => {
  const { createServer } = await import("vite");
  const solo = {
    "song-ren-tide.mp3": "/ren-song.mp3",
    "ren-idle.story.hum.mp3": "/solo-hum.mp3",
    "mateo-idle.story.hum.mp3": "/mateo-hum.mp3",
    "family-mateo-garage.origin.shop.mp3": "/mateo-intro.mp3",
    "ren-garage.origin.shop.mp3": "/solo-arrival.mp3",
  };
  const vite = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, ws: false },
    define: { __GARAGE_STORY_TAKES__: JSON.stringify(solo) }, optimizeDeps: { noDiscovery: true }, logLevel: "error",
  });
  try {
    const { recordedVoiceUrl } = await vite.ssrLoadModule("/src/game/dialogue/voiceAudition.ts");
    for (const entry of ["garage.origin.song", "idle.story.song"]) {
      assert.equal(recordedVoiceUrl("ren", entry), "/ren-song.mp3");
      assert.equal(recordedVoiceUrl("mateo", entry), undefined, "no substitute hum or spoken introduction");
    }
  } finally { await vite.close(); }
});

test("native and English social readings keep the exact voice, and accepted room lines are scoped and deduplicated", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ mode: "staging", server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error" });
  try {
    const { CHARACTER_VOICES } = await vite.ssrLoadModule("/src/game/dialogue/characterVoices.ts");
    const { auditionModes, characterAuditionSamples, voiceAuditionUrl, socialVoiceUrl, inezVoiceUrl, sisterMessageUrl, recordedVoiceUrl } = await vite.ssrLoadModule("/src/game/dialogue/voiceAudition.ts");
    const { nativeLanguage } = await vite.ssrLoadModule("/src/game/dialogue/socialSpeech.ts");
    const { useHubStore: hub, nearbyListenerIds, resetHub, receiveNearbySpeech } = await vite.ssrLoadModule("/src/game/hub/hubStore.ts");
    const { questDialogue, inezLineId } = await vite.ssrLoadModule("/src/game/hub/hubQuestModel.ts");
    for (const { id } of CHARACTER_VOICES) {
      const native = nativeLanguage(id);
      const song = recordedVoiceUrl(id, "garage.origin.song");
      assert.ok(song?.includes("/song-" + id + "-tide-"), "missing recorded song for " + id);
      assert.equal(recordedVoiceUrl(id, "idle.story.song"), song);
      const garage = characterAuditionSamples(id);
      assert.equal(garage.find(sample => sample.entryId === "garage.origin.song")?.text, "♪ Sun goes down. The tide rolls in. ♪");
      assert.ok(!garage.some(sample => sample.entryId === "idle.story.hum" || sample.entryId === "garage.origin.shop"));
      assert.equal(garage.find(sample => sample.entryId === "wardrobe.item.002")?.text, "Maybe in a different color.");
      const modes = auditionModes(id).filter(mode => mode !== "garage");
      assert.deepEqual(modes, native === "en" ? ["en"] : [native, "en"]);
      for (const language of modes) {
        const lines = characterAuditionSamples(id, language);
        assert.equal(lines.length, 8, id + " " + language);
        for (const line of lines) {
          assert.ok(voiceAuditionUrl(id, line).includes(`/social-${id}-${language}.${line.intent}-`));
        }
      }
      if (native !== "ja") assert.equal(socialVoiceUrl(id, "ja", "hello"), undefined);
    }
    for (const key of ["uri", "available", "collect", "waiting", "deliver", "complete"]) {
      for (const language of ["en", "es"]) assert.ok(inezVoiceUrl(language, key).includes(`/inez-${language}.${key}-`));
    }
    for (const language of ["en", "es", "ja"]) assert.ok(sisterMessageUrl(language).includes("/sister-" + language + ".message-"));
    const { hasSisterMessage, setStoryMark } = await vite.ssrLoadModule("/src/game/dialogue/garageStory.ts");
    const midnight = Date.UTC(2026, 11, 3);
    assert.equal(hasSisterMessage("new career", midnight), false);
    setStoryMark("returning career", "firstDay", String(Math.floor(midnight / 86400000) - 1));
    assert.equal(hasSisterMessage("returning career", midnight - 1), false);
    assert.equal(hasSisterMessage("returning career", midnight), true);
    assert.equal(hasSisterMessage("new career", midnight), false);
    const waiting = { stage: "collect", shipment: { available: false } };
    assert.equal(inezLineId(waiting), "waiting");
    assert.match(questDialogue(waiting, true), /Uri is lending/);
    const actor = (id, feet) => ({ id, feet, grounded: true });
    const actors = { a: actor("a", [0,0,0]), b: actor("b", [1,0,0]), far: actor("far", [4,0,0]), upper: actor("upper", [0,3,0]) };
    hub.setState({ world: 7, actors });
    assert.deepEqual(nearbyListenerIds(actors, "a"), ["b"]);
    const packet = { id: 2, world_id: 7, speaker: "b", name: "Driver", voice: "mio", intent: "thanks", language: "en" };
    receiveNearbySpeech(packet, 7, "a");
    const accepted = hub.getState().speech;
    assert.equal(accepted.voice, "mio");
    assert.equal(accepted.language, "en");
    for (const override of [{ id: 1 }, { id: 3, language: "es" }, { id: 3, world_id: 8 }, { id: 3, voice: "unknown" }, { id: 3, intent: "arbitrary" }]) {
      receiveNearbySpeech({ ...packet, ...override }, 7, "a");
      assert.equal(hub.getState().speech, accepted);
    }
    resetHub();
    assert.equal(hub.getState().speech, null);
  } finally {
    await vite.close();
  }
});

test("delivery objective uses confirmed pallet weight and clears after handoff", () => {
  const loaded = view({ stage: "deliver", pallet_kg: 600 });
  assert.match(questObjective(decodeHubQuest(loaded, 4, "career-a")), /Sierra.*600 kg/);
  assert.equal(decodeHubQuest({ ...loaded, pallet_kg: -1 }, 4, "career-a"), null);
  assert.doesNotMatch(questObjective(view({ stage: "complete" })), /kg/);
  assert.doesNotMatch(questObjective(view({ stage: "deliver" })), /kg/);
});
