import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, StrictMode } from "react";
import { AnimationMixer, Group, LoopOnce } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

test("paused Wardrobe playback survives replacement rigs without changing take, time or owner", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  let vite, renderer;
  try {
    const { createRoot } = await import("react-dom/client");
    const moduleId = "\0paused-fit-fiber";
    vite = await createServer({ plugins: [{ name: "paused-fit-frame", enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/GarageEmotePlayer.tsx")) return code
          .replaceAll('from "@react-three/fiber"', 'from "virtual:paused-fit-fiber"')
          .replace('from "./DriverBag"', 'from "virtual:paused-fit-fiber"')
          .replace('from "./InteractionChair"', 'from "virtual:paused-fit-fiber"');
      },
      resolveId(source) { if (source === "virtual:paused-fit-fiber") return moduleId; },
      load(id) { if (id === moduleId) return `import { useLayoutEffect } from 'react';
        export const frames = new Set(); export const DriverBag = () => null; export const InteractionChair = () => null;
        const invalidate = () => {}; export function useThree(select) { return select({ invalidate }); }
        export function useFrame(callback) { useLayoutEffect(() => { frames.add(callback); return () => frames.delete(callback); }, [callback]); }`; },
    }], server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { GarageEmotePlayer } = await load("game/characters/GarageEmotePlayer.tsx");
    const { frames } = await vite.ssrLoadModule("virtual:paused-fit-fiber");
    const { useCharacterPreviewStore: preview } = await load("game/characters/characterPreviewStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    preferences.setState({ reducedMotion: false });
    social.setState({ view: null, profileOwner: "paused-fit-account", cachedCharacterSlot: "paused-fit-career" });
    const error = console.error;
    t.mock.method(console, "error", (...args) => {
      if (/unrecognized|non-boolean attribute/.test(String(args[0]))) return;
      error(...args);
    });
    const actions = new Map(), clipAction = AnimationMixer.prototype.clipAction;
    t.mock.method(AnimationMixer.prototype, "clipAction", function (clip, ...args) {
      const action = clipAction.call(this, clip, ...args);
      const list = actions.get(this.getRoot()) ?? [];
      if (!list.includes(action)) list.push(action);
      actions.set(this.getRoot(), list);
      return action;
    });
    const actionFor = (rig, id) => actions.get(rig)?.findLast(action => action.loop === LoopOnce && action.getClip().name.startsWith(`${id} `));
    const pivot = new Group(); pivot.name = "fitting-character-pivot";
    const rigData = Object.fromEntries(await Promise.all(["female", "male"].map(async model =>
      [model, await readFile(`tests/fixtures/villager-${model}-rig.json`, "utf8")])));
    const rig = async (model = "female", fitted = false, owner = pivot) => {
      const { scene } = await new GLTFLoader().parseAsync(rigData[model], "");
      scene.name = `garage-villager-${model}`;
      scene.userData.fittedClothing = fitted;
      owner.add(scene);
      return scene;
    };
    renderer = createRoot(document.getElementById("root"));
    const render = (root, props = {}, strict = false) => act(async () => {
      const player = root ? h(GarageEmotePlayer, { root, previewPacks: true, ...props }) : null;
      renderer.render(strict && player ? h(StrictMode, null, player) : player);
    });
    const tick = seconds => {
      for (let n = 0; n < Math.round(seconds * 60); n++) for (const frame of frames) frame({}, 1 / 60);
    };
    const begin = async (request, model = "female", seconds = .8, props = {}, strict = false) => {
      await act(async () => preview.setState({ emote: null, playbackPaused: false, automaticEmotes: false,
        insideCar: false, loopEmote: true, camera: "Full body" }));
      await render(null);
      const root = await rig(model);
      await render(root, props, strict);
      await act(async () => {
        preview.setState({ emote: request }); tick(seconds);
        preview.setState({ playbackPaused: true });
      });
      assert(actionFor(root, request.id), "the selected clip has actually been bound and sampled");
      return root;
    };

    for (const [name, request, seconds, model] of [
      ["moving emote", { id: "walk-casual" }, .8, "female"],
      ["held pose", { id: "pose-greeting" }, 3, "female"],
      ["composed sequence", { id: "pose-sequence", sequence: { from: "pose-attentive", motion: "010", to: "pose-weight-shift" } }, 1.9, "female"],
      ["device-created emote", { id: "created-emote", created: { id: "test-take", name: "Fit test", frames: [
        { pose: "pose-greeting", hold: .8, hands: "Open", ease: "Gentle", facing: "Front" },
        { pose: "pose-attentive", hold: .7, hands: "Pose default", ease: "Gentle", facing: "Front" },
      ] } }, .65, "female"],
      ["male moving emote", { id: "walk-casual" }, .8, "male"],
    ]) {
      await t.test(`${name}: remount samples the revised fit at exactly the paused position`, async () => {
        const original = await begin(request, model, seconds);
        const before = actionFor(original, request.id);
        const time = before.time, weight = before.getEffectiveWeight(), clamped = before.paused;
        const head = original.getObjectByName("head").quaternion.clone();
        const arm = original.getObjectByName("upperarm_l").quaternion.clone();
        const position = original.position.clone();
        // useCommittedResource publishes null before its replacement model.
        // Exercise a real component unmount, not only a root-prop update.
        await render(null);
        assert.equal(frames.size, 0);
        original.removeFromParent();
        const replacement = await rig(model, true);
        await render(replacement);
        const after = actionFor(replacement, request.id);
        assert(after, "the paused request is rebuilt before an animation frame runs");
        assert.notEqual(after.getClip(), before.getClip(), "the new rig owns new UUID-bound tracks");
        assert.equal(after.time, time);
        assert.equal(after.getEffectiveWeight(), weight);
        assert.equal(after.paused, clamped, "a naturally completed pose stays clamped");
        assert(head.angleTo(replacement.getObjectByName("head").quaternion) < 1e-5, "head pose does not return to idle");
        assert(position.distanceTo(replacement.position) < 1e-6, "root motion is sampled at the same position");
        if (request.id === "walk-casual")
          assert(arm.angleTo(replacement.getObjectByName("upperarm_l").quaternion) > .005, "the new Hands fit actually changes the compiled arm pose");
        assert.equal(preview.getState().emote, request);
        assert.equal(preview.getState().playbackPaused, true);
        assert.equal(preview.getState().loopEmote, true);
        await act(async () => tick(.5));
        assert.equal(after.time, time, "frames while paused do not advance the replacement");
        await act(async () => { preview.setState({ playbackPaused: false }); tick(.15); });
        assert(clamped ? after.time === time : Math.abs(after.time - time - .15) < 1e-8,
          "resume retains a held pose or advances from the preserved time");
      });
    }

    await t.test("StrictMode effect replay retains the restored paused take on the same replacement rig", async () => {
      const request = { id: "walk-casual" };
      const original = await begin(request, "female", .8, {}, true);
      const time = actionFor(original, request.id).time;
      assert(time > .7);
      const head = original.getObjectByName("head").quaternion.clone();
      await render(null); original.removeFromParent();
      const replacement = await rig("female", true);
      await render(replacement, {}, true);
      const after = actionFor(replacement, request.id);
      assert(after?.isScheduled(), "effect cleanup/replay rebinds the restored clip instead of leaving an idle mixer");
      assert.equal(after.time, time);
      assert(head.angleTo(replacement.getObjectByName("head").quaternion) < 1e-5);
      assert.equal(preview.getState().playbackPaused, true);
      await act(async () => tick(.5));
      assert.equal(after.time, time);
      await act(async () => { preview.setState({ playbackPaused: false }); tick(.15); });
      assert(Math.abs(after.time - time - .15) < 1e-8, "StrictMode resume advances from the preserved sample");
    });

    await t.test("the replacement retains stowed and visible bag states while paused", async () => {
      for (const [id, visible] of [["walk-casual", false], ["010", true]]) {
        const request = { id }, original = await begin(request, "female", .8, { bag: true });
        assert.equal(document.querySelector("primitive").nextElementSibling.visible, visible);
        await render(null); original.removeFromParent();
        const replacement = await rig("female", true);
        await render(replacement, { bag: true });
        assert.equal(document.querySelector("primitive").nextElementSibling.visible, visible,
          "sampling the paused fit also reapplies the selected action's prop visibility");
      }
    });

    await t.test("a new request of the same ID starts fresh instead of adopting a retired pause", async () => {
      const original = await begin({ id: "walk-casual" });
      await render(null); original.removeFromParent();
      const request = { id: "walk-casual" };
      await act(async () => preview.setState({ emote: request, playbackPaused: false }));
      const replacement = await rig("female", true);
      await render(replacement);
      await act(async () => tick(1 / 60));
      assert(Math.abs(actionFor(replacement, request.id).time - 1 / 60) < 1e-9);
    });

    await t.test("another fitting surface cannot consume the paused actor's handoff", async () => {
      const request = { id: "walk-casual" }, original = await begin(request);
      const time = actionFor(original, request.id).time;
      await render(null); original.removeFromParent();
      const elsewhere = new Group(); elsewhere.name = "fitting-character-pivot";
      const other = await rig("female", true, elsewhere);
      await render(other);
      assert.equal(actionFor(other, request.id), undefined, "a different preview owner stays independent");
      await render(null); other.removeFromParent();
      const replacement = await rig("female", true);
      await render(replacement);
      assert.equal(actionFor(replacement, request.id)?.time, time, "the original fitting surface retains its own pause");
    });

    await t.test("changing the active career retires the previous actor's paused take", async () => {
      const request = { id: "walk-casual" }, original = await begin(request);
      await render(null); original.removeFromParent();
      social.setState({ cachedCharacterSlot: "different-career" });
      const replacement = await rig("female", true);
      await render(replacement);
      assert.equal(actionFor(replacement, request.id), undefined);
    });

    await t.test("leaving motion preview clears the pause before returning to the same request", async () => {
      const request = { id: "walk-casual" }, original = await begin(request);
      await render(null); original.removeFromParent();
      await act(async () => {
        preview.setState({ emote: null, playbackPaused: false });
        preview.setState({ emote: request, playbackPaused: true });
      });
      const replacement = await rig("female", true);
      await render(replacement);
      assert.equal(actionFor(replacement, request.id), undefined, "a retired mode cannot resurrect an old sampled time");
    });
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close(); dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
