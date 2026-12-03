import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement, useState } from "react";
import { createServer } from "vite";
import { emptyBuild } from "../../packages/dialogue-catalog/progression.mjs";

const lightSkins = ["alabaster", "pearl", "ivory", "light-rose", "light-peach"];
const naturalEyes = ["brown", "hazel", "green", "blue", "gray", "dark-walnut", "storm-blue",
  "obsidian", "espresso", "charcoal", "pine", "midnight", "plum"];
const authoredEyes = Array.from({ length: 18 }, (_, index) => `dorian-eye-${String(index + 1).padStart(2, "0")}`);

async function appearanceUI(run, release = null) {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLButtonElement",
    "Event", "CustomEvent", "localStorage", "sessionStorage"]) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value: key === "window" ? dom.window : dom.window[key] });
  }
  previous.set("IS_REACT_ACT_ENVIRONMENT", Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT"));
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
  let vite, root;
  try {
    vite = await createServer({
      root: fileURLToPath(new URL("..", import.meta.url)), mode: "development",
      define: { __ROOK_DORIAN_ENABLED__: "true", __STAGING_ASSET_RELEASE__: JSON.stringify(release) },
      optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error",
    });
    const { createRoot } = await import("react-dom/client");
    root = createRoot(document.getElementById("root"));
    const { CharacterCreator } = await vite.ssrLoadModule("/src/game/welcome/CharacterCreator.tsx");
    const { WardrobeBody } = await vite.ssrLoadModule("/src/game/characters/WardrobeBody.tsx");
    const { CHARACTER_STYLES, creatorChoice } = await vite.ssrLoadModule("/src/game/characters/characterStyles.ts");
    const { commitRookVisual } = await vite.ssrLoadModule("/src/game/characters/rookVisualState.ts");
    await act(async () => commitRookVisual(true));
    const render = async element => act(async () => root.render(element));
    const tap = async element => {
      assert.ok(element, "the requested appearance control is reachable");
      await act(async () => {
        const event = new window.MouseEvent("pointerup", { bubbles: true, cancelable: true, button: 0 });
        Object.defineProperty(event, "pointerType", { value: "touch" });
        element.dispatchEvent(event);
      });
    };
    const field = name => {
      const element = document.querySelector(`[data-color-field="${name}"]`);
      assert.ok(element, `${name} has an open appearance picker`);
      return element;
    };
    const option = (name, id) => field(name).querySelector(`[data-creator-option="${id}"]`);
    const snapshot = name => [...field(name).querySelectorAll(".creator-color-options [data-creator-option]")].map(tile => {
      const label = tile.getAttribute("aria-label");
      assert.ok(label && tile.textContent.includes(label), `${name}/${tile.dataset.creatorOption} has a visible label`);
      assert.ok(tile.querySelector("[data-body-preview]"), `${name}/${tile.dataset.creatorOption} shows its body feature`);
      const copy = tile.cloneNode(true);
      copy.querySelector(".creator-check")?.remove();
      return { id: tile.dataset.creatorOption, label, contents: copy.innerHTML };
    });
    function creator(seed, body, initialStep = "skin") {
      const state = { choice: seed, changes: [] };
      function Harness() {
        const [choice, setChoice] = useState(seed);
        const [step, setStep] = useState(initialStep);
        state.choice = choice;
        state.step = step;
        return createElement(CharacterCreator, {
          step, onStep: setStep, choice, facePreview: choice,
          onChoice: (next, patch) => { state.changes.push(patch); setChoice(next); },
          onBody: () => assert.fail("appearance choices must not switch the body"),
          style: CHARACTER_STYLES[0].id, onStyle() {}, onPreviewStyle() {},
          name: "Appearance parity", onName() {}, busy: false, canSubmit: true, submitLabel: "Create character",
          onBack() {}, onSubmit() {}, voiceBody: body, voice: body === "male" ? "grounded" : "clear",
          suggestedVoice: body === "male" ? "grounded" : "clear", onVoice() {}, voicePace: "natural", onVoicePace() {},
          build: emptyBuild(), onBuild() {},
        });
      }
      return { state, element: createElement(Harness) };
    }
    function wardrobe(seed) {
      const state = { choice: seed, changes: [], previews: [], discards: 0 };
      const navigation = { current: null };
      function Harness() {
        const [choice, setChoice] = useState(seed);
        state.choice = choice;
        return createElement(WardrobeBody, {
          choice, baseChoice: seed, disabled: false, tattoosAvailable: true, navigation, pendingHair: false,
          onChange: patch => {
            state.changes.push(patch);
            setChoice(current => ({ ...current, appearance: { ...current.appearance, ...patch } }));
          },
          onPreviewHair: next => state.previews.push(next), itemActions: { onDiscard: () => state.discards++ },
        });
      }
      return { state, navigation, element: createElement(Harness) };
    }
    await run({ render, tap, field, option, snapshot, creator, wardrobe, creatorChoice, style: CHARACTER_STYLES[0].id });
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

test("male and female creation share the wardrobe's labeled appearance previews, options and scoped changes", async () => {
  await appearanceUI(async ({ render, tap, option, snapshot, creator, wardrobe, creatorChoice, style }) => {
    for (const body of ["male", "female"]) {
      const seed = creatorChoice(style, body);
      const expected = { ...seed, appearance: { ...seed.appearance } };
      const create = creator(seed, body);
      await render(create.element);
      const steps = [...document.querySelectorAll('[aria-label="Character creation steps"] [role="tab"]')];
      const labels = steps.map(tab => tab.getAttribute("aria-label"));
      assert.deepEqual(labels.slice(labels.indexOf("Hair color"), labels.indexOf("Eyes") + 1),
        ["Hair color", "Eyebrow color", "Eyes"], `${body} exposes eyebrows between hair and eyes`);
      assert.ok(labels.includes("Makeup"), `${body} exposes makeup`);
      const jump = async label => {
        await tap(steps.find(tab => tab.getAttribute("aria-label") === label));
      };
      const selections = [
        ["Skin tone", "skin", "skin", "pearl"],
        ["Eyebrow color", "brows", "brow_color", "blond"],
        ["Eyes", "eyes", "eye_color", "dorian-eye-16"],
        ["Makeup", "makeup", "makeup", "berry"],
        ["Makeup", "makeup", "eyeshadow", "copper"],
        ["Makeup", "makeup", "eyeliner", "cat-eye"],
      ];
      const inventories = new Map();
      for (const [label, , channel, value] of selections) {
        await jump(label);
        if (channel === "eyeshadow" || channel === "eyeliner") {
          await tap(document.querySelector(`.creator-color-channels [data-creator-channel="${channel}"]`));
        }
        inventories.set(channel, snapshot(channel));
        if (channel === "skin") {
          for (const id of lightSkins) assert.ok(option(channel, id), `${body} creator offers ${id}`);
        }
        if (channel === "eye_color") {
          assert.deepEqual(new Set(inventories.get(channel).map(item => item.id)),
            new Set(["original", ...naturalEyes, ...authoredEyes]), `${body} offers natural and all 18 authored eyes`);
          assert.ok(option(channel, "original"), "the original character eyes stay available");
        }
        await tap(option(channel, value));
        expected.appearance[channel] = value;
        assert.deepEqual(create.state.choice, expected, `${body}/${channel} changes only its saved appearance field`);
        assert.equal(option(channel, value).getAttribute("aria-pressed"), "true");
      }
      await jump("Skin tone");
      assert.equal(option("skin", "pearl").getAttribute("aria-pressed"), "true", "returning to a step keeps the selected pale skin");
      await jump("Eyebrow color");
      assert.equal(option("brow_color", "blond").getAttribute("aria-pressed"), "true", "returning keeps an independent eyebrow tint");

      const dress = wardrobe(create.state.choice);
      await render(dress.element);
      for (const [, section, channel, value] of selections) {
        const before = dress.state.changes.length;
        await tap(document.querySelector(`[data-body-section="${section}"]`));
        if (section === "makeup") await tap(document.querySelector(`[data-creator-channel="${channel}"]`));
        assert.equal(dress.state.changes.length, before, "opening a wardrobe field never applies a new color");
        assert.deepEqual(snapshot(channel), inventories.get(channel), `${body}/${channel} uses the exact same tiles in both locations`);
        assert.equal(option(channel, value).getAttribute("aria-pressed"), "true", "the creator's choice is selected in the wardrobe");
        const replacement = channel === "skin" ? "alabaster" : channel === "brow_color" ? "ash"
          : channel === "eye_color" ? "original" : channel === "makeup" ? "red" : "none";
        await tap(option(channel, replacement));
        assert.deepEqual(dress.state.changes.at(-1), { [channel]: replacement }, "wardrobe sends only the edited field");
        expected.appearance[channel] = replacement;
        assert.deepEqual(dress.state.choice, expected, "wardrobe preserves clothing, props and other appearance choices");
        await act(async () => assert.equal(dress.navigation.current.back(), true));
        if (section === "makeup") {
          assert.equal(document.activeElement.dataset.creatorChannel, channel, "Back restores the originating makeup channel");
          await act(async () => assert.equal(dress.navigation.current.back(), true));
        }
        assert.equal(document.activeElement.dataset.bodySection, section, "Back restores the originating body feature");
        assert.equal(document.querySelector("[data-color-field]"), null);
      }
      assert.deepEqual(dress.state.previews, [], "body pigments do not start a hair or wardrobe item preview");
      assert.equal(dress.state.discards, 0, "returning from colors does not discard an item");
      await act(async () => assert.equal(dress.navigation.current.back(), false));
    }
  });
});

test("native Rook's old no-makeup value stays bare without rewriting the save, with an explicit Rose option", async () => {
  await appearanceUI(async ({ render, tap, option, creator, wardrobe, creatorChoice, style }) => {
    const seed = creatorChoice(style, "male");
    seed.appearance = { ...seed.appearance, makeup: "rose" };
    const create = creator(seed, "male", "makeup");
    await render(create.element);
    assert.equal(option("makeup", "none").getAttribute("aria-label"), "Bare");
    assert.equal(option("makeup", "none").getAttribute("aria-pressed"), "true");
    assert.equal(option("makeup", "rose"), null, "the legacy bare value is not offered as a pigment");
    assert.deepEqual(create.state.changes, [], "opening a legacy character does not silently rewrite its draft");
    assert.equal(create.state.choice.appearance.makeup, "rose");
    await tap(option("makeup", "soft-rose"));
    assert.equal(create.state.choice.appearance.makeup, "soft-rose");

    const dress = wardrobe(seed);
    await render(dress.element);
    await tap(document.querySelector('[data-body-section="makeup"]'));
    await tap(document.querySelector('[data-creator-channel="makeup"]'));
    assert.equal(option("makeup", "none").getAttribute("aria-pressed"), "true");
    assert.deepEqual(dress.state.changes, [], "opening old wardrobe makeup also leaves its save untouched");
    assert.equal(option("makeup", "soft-rose").getAttribute("aria-label"), "Rose");
    await tap(option("makeup", "soft-rose"));
    assert.deepEqual(dress.state.changes, [{ makeup: "soft-rose" }]);
  });
});

test("switching from male to female retains the selected Bare or Rose makeup in both appearance pickers", async () => {
  await appearanceUI(async ({ render, tap, option, snapshot, creator, wardrobe, creatorChoice, style }) => {
    for (const makeup of ["none", "soft-rose"]) {
      const male = creator(creatorChoice(style, "male"), "male", "makeup");
      await render(male.element);
      await tap(option("makeup", makeup));
      // This is the same wardrobe transition used by WelcomeScreen.chooseBody.
      const female = creatorChoice(style, "female", male.state.choice);
      assert.notEqual(female.id, male.state.choice.id);
      assert.equal(female.appearance.makeup, makeup, "changing the body preserves the explicit makeup choice");
      const create = creator(female, "female", "makeup");
      await render(create.element);
      assert.equal(option("makeup", makeup).getAttribute("aria-pressed"), "true", "a retained shade is visible and selected after changing bodies");
      assert.deepEqual(create.state.changes, [], "opening the retained shade does not rewrite the draft");
      assert.deepEqual(create.state.choice, female);
      const inventory = snapshot("makeup");

      const dress = wardrobe(female);
      await render(dress.element);
      await tap(document.querySelector('[data-body-section="makeup"]'));
      await tap(document.querySelector('[data-creator-channel="makeup"]'));
      assert.deepEqual(snapshot("makeup"), inventory, "Wardrobe shows the same retained shade as creation");
      assert.equal(option("makeup", makeup).getAttribute("aria-pressed"), "true");
      assert.deepEqual(dress.state.changes, [], "opening Wardrobe also preserves the retained save");
      await tap(option("makeup", "red"));
      assert.deepEqual(dress.state.changes, [{ makeup: "red" }]);
      assert.deepEqual(dress.state.choice, { ...female, appearance: { ...female.appearance, makeup: "red" } });
    }
  });
});

test("a missing staging eye manifest keeps every authored choice visible and the saved eye intact in both pickers", async () => {
  await appearanceUI(async ({ render, tap, option, snapshot, creator, wardrobe, creatorChoice, style }) => {
    for (const body of ["male", "female"]) {
      const seed = creatorChoice(style, body);
      seed.appearance = { ...seed.appearance, eye_color: "dorian-eye-16" };
      const create = creator(seed, body, "eyes");
      await render(create.element);
      const inventory = snapshot("eye_color");
      assert.deepEqual(new Set(inventory.map(item => item.id)), new Set(["original", ...naturalEyes, ...authoredEyes]));
      for (const id of authoredEyes) {
        const tile = option("eye_color", id);
        assert.ok(tile.matches(':disabled,[aria-disabled="true"]'), `${id} explains an unavailable release asset instead of disappearing`);
        assert.match(tile.textContent, /unavailable/i);
      }
      for (const id of ["original", ...naturalEyes]) {
        assert.ok(!option("eye_color", id).matches(':disabled,[aria-disabled="true"]'), `${id} is usable without an external texture`);
      }
      assert.equal(option("eye_color", "dorian-eye-16").getAttribute("aria-pressed"), "true");
      await tap(option("eye_color", "dorian-eye-01"));
      assert.equal(create.state.choice.appearance.eye_color, "dorian-eye-16");
      assert.deepEqual(create.state.changes, [], "an unavailable preview never replaces a saved eye choice");

      const dress = wardrobe(seed);
      await render(dress.element);
      await tap(document.querySelector('[data-body-section="eyes"]'));
      assert.deepEqual(snapshot("eye_color"), inventory, "staging availability has the same presentation in the wardrobe");
      assert.equal(option("eye_color", "dorian-eye-16").getAttribute("aria-pressed"), "true");
      await tap(option("eye_color", "dorian-eye-01"));
      assert.deepEqual(dress.state.changes, []);
      assert.equal(dress.state.choice.appearance.eye_color, "dorian-eye-16");
      await tap(option("eye_color", "original"));
      assert.deepEqual(dress.state.changes, [{ eye_color: "original" }], "the character's own eyes remain recoverable");
    }
  }, { id: "appearance-missing-eyes", paths: {} });
});
