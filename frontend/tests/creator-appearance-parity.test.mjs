import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement, useState } from "react";
import { createServer } from "vite";
import { emptyBuild } from "../../packages/dialogue-catalog/progression.mjs";

const section = field => document.querySelector(`[data-appearance-section="${field}"]`);
const activeField = () => document.querySelector(".creator-panel")?.dataset.appearanceField;
const lightSkins = ["alabaster", "pearl", "ivory", "light-rose", "light-peach"];
const naturalEyes = ["brown", "hazel", "green", "blue", "gray", "dark-walnut", "storm-blue",
  "obsidian", "espresso", "charcoal", "pine", "midnight", "plum"];
const authoredEyes = Array.from({ length: 18 }, (_, index) => `dorian-eye-${String(index + 1).padStart(2, "0")}`);

async function appearanceUI(run, release = null, fittedHairIds = null) {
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
      define: { __ROOK_DORIAN_ENABLED__: "true", __STAGING_ASSET_RELEASE__: JSON.stringify(release),
        ...(fittedHairIds ? { __FITTED_HAIR_IDS__: JSON.stringify(fittedHairIds) } : {}) },
      optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error",
    });
    const { createRoot } = await import("react-dom/client");
    root = createRoot(document.getElementById("root"));
    const { CharacterCreator } = await vite.ssrLoadModule("/src/game/welcome/CharacterCreator.tsx");
    const { WardrobeBody } = await vite.ssrLoadModule("/src/game/characters/WardrobeBody.tsx");
    const { CHARACTER_STYLES, creatorChoice } = await vite.ssrLoadModule("/src/game/characters/characterStyles.ts");
    const { commitRookVisual } = await vite.ssrLoadModule("/src/game/characters/rookVisualState.ts");
    const { eyeAppearancePatch, resolveEyeAppearance } = await vite.ssrLoadModule("/src/game/characters/eyeAppearance.ts");
    const { navigateFormRows } = await vite.ssrLoadModule("/src/game/social/formRows.ts");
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
    await run({ render, tap, field, option, snapshot, creator, wardrobe, creatorChoice, eyeAppearancePatch, resolveEyeAppearance, navigateFormRows,
      style: CHARACTER_STYLES[0].id });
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
  await appearanceUI(async ({ render, tap, option, snapshot, creator, wardrobe, creatorChoice, eyeAppearancePatch, style }) => {
    for (const body of ["male", "female"]) {
      const seed = creatorChoice(style, body);
      const expected = { ...seed, appearance: { ...seed.appearance } };
      const create = creator(seed, body);
      await render(create.element);
      const steps = [...document.querySelectorAll('[aria-label="Character creation steps"] [role="tab"]')];
      const labels = steps.map(tab => tab.getAttribute("aria-label"));
      assert.deepEqual(labels, ["Gender", "Looks", "Skin tone", "Hair", "Eyes", "Makeup", "Voice", "Personality"]);
      assert.ok(labels.includes("Makeup"), `${body} exposes makeup`);
      const jump = async label => {
        await tap(steps.find(tab => tab.getAttribute("aria-label") === label));
      };
      const selections = [
        ["Skin tone", "skin", "skin", "pearl"],
        ["Eyes", "brows", "brow_color", "blond"],
        ["Eyes", "eyes", "eye_type", "dorian-eye-16"],
        ["Makeup", "makeup", "makeup", "mocha"],
        ["Makeup", "makeup", "eyeshadow", "champagne"],
        ["Makeup", "makeup", "eyeliner", "azure"],
        ["Makeup", "makeup", "blush", "rose"],
      ];
      const inventories = new Map();
      for (const [label, , channel, value] of selections) {
        await jump(label);
        if (label === "Eyes") await tap(section(channel));
        if (label === "Makeup" && channel !== "makeup") {
          await tap(document.querySelector(`.creator-color-channels [data-creator-channel="${channel}"]`));
        }
        inventories.set(channel, snapshot(channel));
        if (channel === "skin") {
          for (const id of lightSkins) assert.ok(option(channel, id), `${body} creator offers ${id}`);
        }
        if (channel === "eye_type") {
          assert.deepEqual(new Set(inventories.get(channel).map(item => item.id)),
            new Set(["original", "rook-native", "vesper-native", ...authoredEyes]), `${body} offers both named native eyes and all 18 authored types`);
          assert.ok(option(channel, "original"), "the original character eyes stay available");
        }
        if (channel === "eyeliner") {
          const liner = id => option(channel, id).querySelector("[data-body-preview] path");
          assert.equal(liner("none"), null);
          assert.equal(new Set(["kohl", "flick", "azure"].map(id => liner(id).getAttribute("d"))).size, 3);
          assert.equal(liner("azure").getAttribute("fill"), "#205dbb");
        }
        if (channel === "blush") {
          assert.equal(option(channel, "none").getAttribute("aria-pressed"), "true", "old looks start bare");
          assert.equal(option(channel, "none").querySelector("ellipse"), null);
          for (const id of ["peach", "rose", "apricot", "berry", "terracotta", "mauve"]) {
            const tile = option(channel, id);
            assert.ok(tile.querySelector("[data-body-preview] ellipse") && tile.querySelector(".creator-appearance-color"));
          }
        }
        await tap(option(channel, value));
        if (channel === "eye_type") Object.assign(expected.appearance, eyeAppearancePatch(expected.appearance, channel, value));
        else expected.appearance[channel] = value;
        assert.deepEqual(create.state.choice, expected, `${body}/${channel} changes only its saved appearance field`);
        assert.equal(option(channel, value).getAttribute("aria-pressed"), "true");
      }
      await jump("Skin tone");
      assert.equal(option("skin", "pearl").getAttribute("aria-pressed"), "true", "returning to a step keeps the selected pale skin");
      await jump("Eyes");
      await tap(section("brow_color"));
      assert.equal(option("brow_color", "blond").getAttribute("aria-pressed"), "true", "returning keeps an independent eyebrow tint");

      const dress = wardrobe(create.state.choice);
      await render(dress.element);
      assert.match(document.querySelector('[data-body-section="makeup"]').getAttribute("aria-description"), /Blush Rose/);
      for (const [, section, channel, value] of selections) {
        const before = dress.state.changes.length;
        await tap(document.querySelector(`[data-body-section="${section}"]`));
        if (section === "makeup") await tap(document.querySelector(`[data-creator-channel="${channel}"]`));
        assert.equal(dress.state.changes.length, before, "opening a wardrobe field never applies a new color");
        assert.deepEqual(snapshot(channel), inventories.get(channel), `${body}/${channel} uses the exact same tiles in both locations`);
        assert.equal(option(channel, value).getAttribute("aria-pressed"), "true", "the creator's choice is selected in the wardrobe");
        const replacement = channel === "skin" ? "alabaster" : channel === "brow_color" ? "ash"
          : channel === "eye_type" ? "original" : channel === "makeup" ? "red" : "none";
        await tap(option(channel, replacement));
        const patch = channel === "eye_type" ? eyeAppearancePatch(expected.appearance, channel, replacement) : { [channel]: replacement };
        assert.deepEqual(dress.state.changes.at(-1), patch, "wardrobe preserves the independent eye color and unrelated appearance");
        Object.assign(expected.appearance, patch);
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

test("Eyes opens each field without editing the draft, and shape, brows and glow reset independently", async () => {
  await appearanceUI(async ({ render, tap, option, creator, creatorChoice, style }) => {
    const panelAction = async detail => act(async () => window.dispatchEvent(new CustomEvent("avenlab:panel-action", { detail })));
    for (const body of ["female", "male"]) {
      const seed = creatorChoice(style, body);
      seed.appearance = { ...seed.appearance, eye_type: "dorian-eye-16", eye_color: "blue", brow_color: "blond" };
      const create = creator(seed, body, "eyes");
      await render(create.element);
      assert.deepEqual([...document.querySelectorAll("[data-appearance-section]")].map(tile => tile.getAttribute("aria-label")),
        ["Eye shape", "Iris type", "Iris color", "Eyebrows", "Eyebrow color", "Eye effects"]);
      assert.equal(document.querySelector(".creator-preview-field"), null, "only the opened field mounts its choices");
      assert.deepEqual(create.state.changes, []);
      await panelAction("next_option");
      assert.equal(document.activeElement, section("eye_type"));
      await panelAction("activate");
      assert.equal(activeField(), "eye_type");
      await panelAction("back");
      assert.equal(document.activeElement, section("eye_type"));

      const cases = [["eye_shape", "hooded", "original"], ["brow_style", "arched", "original"], ["eye_effect", "soft-glow", "none"]];
      let expected = seed.appearance;
      for (const [field, value] of cases) {
        const edits = create.state.changes.length;
        await tap(section(field));
        assert.equal(create.state.changes.length, edits, "opening a field retains the entire draft");
        await tap(option(field, value));
        expected = { ...expected, [field]: value };
        assert.deepEqual(create.state.choice, { ...seed, appearance: expected });
        await panelAction("back");
        assert.equal(document.activeElement, section(field), "Back restores the opening tile");
      }
      for (const [field, value, reset] of cases) {
        await tap(section(field));
        assert.equal(option(field, value).getAttribute("aria-pressed"), "true");
        await tap(option(field, reset));
        expected = { ...expected, [field]: reset };
        assert.deepEqual(create.state.choice, { ...seed, appearance: expected });
        await tap(document.querySelector(".creator-header .garage-entry-brand"));
        assert.equal(document.activeElement, section(field), "the header Back uses the same return path");
      }
    }
  });
});

test("brow adjustments and nine styles are shared across creation and Wardrobe without changing pigment", async () => {
  await appearanceUI(async ({ render, tap, option, creator, wardrobe, creatorChoice, style }) => {
    const pick = id => tap(option("brow_style", id));
    const shapes = () => [...document.querySelectorAll(".creator-brow-grid [data-creator-option]")].map(tile => {
      assert.ok(tile.textContent.includes(tile.getAttribute("aria-label")));
      return tile.querySelector("svg path").getAttribute("d");
    });
    const panelAction = async detail => act(async () => window.dispatchEvent(new CustomEvent("avenlab:panel-action", { detail })));
    for (const body of ["female", "male"]) {
      const seed = creatorChoice(style, body);
      seed.appearance = { ...seed.appearance, brow_color: "copper", eye_shape: "hooded" };
      const create = creator(seed, body, "eyes");
      await render(create.element);
      await tap(section("brow_style"));
      const gallery = shapes();
      assert.equal(new Set(gallery).size, 9);
      await panelAction("right");
      assert.equal(document.activeElement, option("brow_style", "arched"));
      assert.deepEqual(create.state.changes, [], "browsing to the adjustment rows preserves the current shape");
      await panelAction("activate");
      assert.equal(create.state.choice.appearance.brow_style, "arched");
      for (const id of ["thickness-up", "height-down", "spacing-down", "curvature-up"]) await pick(id);
      await pick("rounded");
      const custom = { thickness: .1, height: -.1, spacing: -.1, curvature: .1 };
      assert.deepEqual(create.state.choice.appearance, { ...seed.appearance, brow_style: "rounded", brow_adjustments: custom });
      await panelAction("back");
      assert.equal(document.activeElement, section("brow_style"));

      const dress = wardrobe(create.state.choice);
      await render(dress.element);
      await tap(document.querySelector('[data-body-section="browStyle"]'));
      assert.deepEqual(shapes(), gallery);
      assert.equal(document.activeElement, option("brow_style", "rounded"));
      assert.deepEqual(dress.state.changes, []);
      await pick("lifted");
      for (let i = 0; i < 10; i++) await pick("height-down");
      assert.deepEqual(dress.state.choice.appearance.brow_adjustments, { ...custom, height: -1 });
      assert.equal(option("brow_style", "height-down").getAttribute("aria-disabled"), "true");
      await pick("reset-adjustments");
      const result = dress.state.choice.appearance;
      assert.equal(result.brow_adjustments, undefined);
      assert.equal(result.brow_style, "lifted");
      assert.equal(result.brow_color, "copper");
      assert.equal(result.eye_shape, "hooded");
      await act(async () => { dress.navigation.current.back(); });
      assert.equal(document.activeElement.dataset.bodySection, "browStyle");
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

test("creation and Wardrobe share independent eye type/color cards and keep old texture selections intact until edited", async () => {
  await appearanceUI(async ({ render, tap, field, option, snapshot, creator, wardrobe, creatorChoice, resolveEyeAppearance, navigateFormRows, style }) => {
    const channel = name => document.querySelector(`[data-creator-channel="${name}"]`);
    for (const body of ["male", "female"]) {
      const seed = creatorChoice(style, body);
      seed.appearance = { ...seed.appearance, eye_color: "dorian-eye-16" };
      const create = creator(seed, body, "eyes");
      await render(create.element);
      await tap(section("eye_type"));
      assert.equal(option("eye_type", "dorian-eye-16").getAttribute("aria-pressed"), "true");
      assert.deepEqual(create.state.changes, [], "opening a legacy eye selection does not rewrite it");
      await act(async () => window.dispatchEvent(new CustomEvent("avenlab:panel-action", { detail: "next_option" })));
      assert.equal(activeField(), "eye_color", "one controller event opens color exactly once");
      assert.deepEqual(create.state.changes, [], "secondary navigation does not change the character");
      for (const color of ["original", ...naturalEyes]) assert.ok(option("eye_color", color));
      for (const tile of field("eye_color").querySelectorAll("[data-creator-option]")) {
        assert.equal(tile.querySelector("[data-eye-texture]").dataset.eyeTexture, "dorian-eye-16", "color cards use the chosen eye type");
      }
      await tap(option("eye_color", "blue"));
      assert.deepEqual(create.state.changes.at(-1), { eye_type: "dorian-eye-16", eye_color: "blue" });
      await tap(document.querySelector(".appearance-back"));
      await tap(section("eye_type"));
      assert.equal(option("eye_type", "dorian-eye-16").getAttribute("aria-pressed"), "true");
      for (const nativeType of ["rook-native", "vesper-native"]) {
        await tap(option("eye_type", nativeType));
        assert.deepEqual(create.state.changes.at(-1), { eye_type: nativeType, eye_color: "blue" });
      }
      await tap(option("eye_type", "dorian-eye-17"));
      assert.deepEqual(create.state.changes.at(-1), { eye_type: "dorian-eye-17", eye_color: "blue" });
      assert.deepEqual(resolveEyeAppearance(create.state.choice.appearance), { type: "dorian-eye-17", color: "blue" });
      const typeCards = snapshot("eye_type");
      await tap(document.querySelector(".appearance-back"));
      await tap(section("eye_color"));
      assert.equal(option("eye_color", "blue").getAttribute("aria-pressed"), "true");
      const colorCards = snapshot("eye_color");

      const dress = wardrobe(create.state.choice);
      await render(dress.element);
      await tap(document.querySelector('[data-body-section="eyes"]'));
      assert.deepEqual(dress.state.changes, []);
      assert.deepEqual(snapshot("eye_type"), typeCards, "both locations show the same selected pattern and color previews");
      const inspector = document.querySelector('[aria-label="Body customization"]');
      // HeroWorkshop is the real row-navigation owner; exercise its row helper
      // without mounting the unrelated 3D workshop in this focused UI test.
      inspector.setAttribute("data-controller-rows", "");
      const tabs = channel("eye_type").closest('[role="tablist"]');
      assert.ok(tabs.hasAttribute("data-controller-row"), "Wardrobe eye channels participate in arrow navigation");
      assert.equal(tabs.querySelector(".menu-secondary-hint"), null, "Wardrobe triggers are reserved for switching toolbars");
      const remembered = new WeakMap();
      await act(async () => navigateFormRows(inspector, document.activeElement, "up", remembered));
      assert.equal(document.activeElement, channel("eye_type"), "Up from an eye choice reaches the channel row");
      await act(async () => navigateFormRows(inspector, document.activeElement, "right", remembered));
      assert.equal(document.activeElement, channel("eye_color"), "Right reaches the independent color channel");
      assert.deepEqual(dress.state.changes, [], "channel focus does not edit the saved eyes");
      await act(async () => document.activeElement.click());
      assert.equal(channel("eye_color").getAttribute("aria-selected"), "true", "controller activation opens eye color");
      assert.deepEqual(snapshot("eye_color"), colorCards);
      await tap(option("eye_color", "green"));
      assert.deepEqual(dress.state.changes.at(-1), { eye_type: "dorian-eye-17", eye_color: "green" });
      await tap(channel("eye_type"));
      await tap(option("eye_type", "original"));
      assert.deepEqual(dress.state.changes.at(-1), { eye_type: "original", eye_color: "green" }, "returning to native eyes retains the selected pigment");
      await tap(channel("eye_color"));
      await tap(option("eye_color", "original"));
      assert.deepEqual(dress.state.changes.at(-1), { eye_type: "original", eye_color: "original" }, "original type/color is always recoverable");
      const { eye_type, eye_color, ...rest } = dress.state.choice.appearance;
      const { eye_color: legacy, ...seedRest } = seed.appearance;
      assert.deepEqual(rest, seedRest, "eye edits preserve every unrelated appearance field");

      const confirm = creator(dress.state.choice, body, "eyes");
      await render(confirm.element);
      await tap(section("eye_type"));
      await act(async () => option("eye_type", "original").dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true })));
      assert.equal(confirm.state.step, "eyes");
      assert.equal(activeField(), "eye_color", "Enter confirms the type and opens color");
      await act(async () => window.dispatchEvent(new CustomEvent("avenlab:panel-action", { detail: "activate" })));
      assert.equal(activeField(), "brow_style", "A confirms color and advances one field");
      assert.deepEqual(confirm.state.changes, [], "confirming an existing selection does not rewrite it");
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
      await tap(section("eye_type"));
      const inventory = snapshot("eye_type");
      assert.deepEqual(new Set(inventory.map(item => item.id)), new Set(["original", "rook-native", "vesper-native", ...authoredEyes]));
      for (const id of ["rook-native", ...authoredEyes]) {
        const tile = option("eye_type", id);
        assert.ok(tile.matches(':disabled,[aria-disabled="true"]'), `${id} explains an unavailable release asset instead of disappearing`);
        assert.match(tile.textContent, /unavailable/i);
      }
      assert.ok(!option("eye_type", "original").matches(':disabled,[aria-disabled="true"]'), "native eyes are usable without an external texture");
      assert.equal(option("eye_type", "dorian-eye-16").getAttribute("aria-pressed"), "true");
      await tap(option("eye_type", "dorian-eye-01"));
      assert.equal(create.state.choice.appearance.eye_color, "dorian-eye-16");
      assert.deepEqual(create.state.changes, [], "an unavailable preview never replaces a saved eye choice");

      const dress = wardrobe(seed);
      await render(dress.element);
      await tap(document.querySelector('[data-body-section="eyes"]'));
      assert.deepEqual(snapshot("eye_type"), inventory, "staging availability has the same presentation in the wardrobe");
      assert.equal(option("eye_type", "dorian-eye-16").getAttribute("aria-pressed"), "true");
      await tap(option("eye_type", "dorian-eye-01"));
      assert.deepEqual(dress.state.changes, []);
      assert.equal(dress.state.choice.appearance.eye_color, "dorian-eye-16");
      await tap(document.querySelector('[data-creator-channel="eye_color"]'));
      for (const id of ["original", ...naturalEyes]) assert.ok(option("eye_color", id).matches('[aria-disabled="true"]'), "missing authored texture cannot masquerade as a working recolor");
      await tap(document.querySelector('[data-creator-channel="eye_type"]'));
      await tap(option("eye_type", "original"));
      assert.deepEqual(dress.state.changes, [{ eye_type: "original", eye_color: "original" }], "the character's own eyes remain recoverable");
      await tap(document.querySelector('[data-creator-channel="eye_color"]'));
      for (const id of ["original", ...naturalEyes]) assert.ok(!option("eye_color", id).matches('[aria-disabled="true"]'), "native color choices remain usable");
    }
  }, { id: "appearance-missing-eyes", paths: {} });
});

test("Rook uses his own samples and the shared cuts expose working dye zones on both actors", async () => {
  await appearanceUI(async ({ render, tap, option, creator, wardrobe, creatorChoice, style }) => {
    for (const [body, hair] of [["male", "RCut_01"], ["female", "VCut_01"], ["female", "RCut_08"]]) {
      const seed = creatorChoice(style, body);
      seed.appearance.hair = hair;
      const create = creator(seed, body, "hair");
      await render(create.element);
      await tap(section("hair_color"));
      const expected = ["base", "roots", "highlights", "tips", "presets"];
      const channels = () => [...document.querySelectorAll("[data-creator-channel]")].map(item => item.dataset.creatorChannel);
      assert.deepEqual(channels(), expected);
      const sheet = tile => tile.querySelector("svg image").getAttribute("href");
      const src = sheet(option("base", "black"));
      assert.match(src, body === "male" ? /body-rook\.webp/ : /body-hair\.webp/);
      await tap(option("base", "black"));
      assert.equal(create.state.choice.appearance.hair_color, "black");
      const dress = wardrobe(create.state.choice);
      await render(dress.element);
      if (body === "male") for (const id of ["hairstyle", "hair", "brows", "eyes", "skin", "makeup"]) {
        assert.match(sheet(document.querySelector(`[data-body-section="${id}"]`)), /body-rook-features\.webp/);
      }
      await tap(document.querySelector('[data-body-section="hair"]'));
      assert.deepEqual(channels(), expected);
      await tap(document.querySelector('[data-creator-channel="base"]'));
      assert.equal(option("base", "black").getAttribute("aria-pressed"), "true");
      assert.equal(sheet(option("base", "soft-black")), src);
      await tap(option("base", "Icy Blue"));
      let palette = dress.state.choice.appearance.hair_palette;
      assert.equal(palette.base, "#5987b3");
      assert.equal(palette.roots, palette.base);
      assert.equal(palette.tips, palette.base);
      await act(async () => { dress.navigation.current.back(); });
      await tap(document.querySelector('[data-creator-channel="roots"]'));
      await tap(option("roots", "black"));
      await act(async () => { dress.navigation.current.back(); });
      await tap(document.querySelector('[data-creator-channel="base"]'));
      await tap(option("base", "copper"));
      palette = dress.state.choice.appearance.hair_palette;
      assert.equal(palette.base, "#ae5837");
      assert.equal(palette.roots, "#000000", "explicit roots survive a base edit");
      await tap(option("base", "original"));
      assert.equal(dress.state.choice.appearance.hair_palette, undefined);
      assert.equal(dress.state.choice.appearance.hair_color, "original");
    }
  });
});

test("a standalone Vesper picker loads Rook’s reference only when its card is visible, and shows decoder failures", async t => {
  let intersect, requests = 0;
  const oldObserver = globalThis.IntersectionObserver, oldDecoder = globalThis.createImageBitmap;
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(tile) { if (tile.dataset.nativeEye) intersect = this.callback; }
    disconnect() {}
  };
  globalThis.createImageBitmap = async () => assert.fail("A failed range must not reach the decoder");
  t.mock.method(globalThis, "fetch", async () => { requests++; return new Response("", { status: 403 }); });
  t.after(() => {
    if (oldObserver) globalThis.IntersectionObserver = oldObserver; else delete globalThis.IntersectionObserver;
    if (oldDecoder) globalThis.createImageBitmap = oldDecoder; else delete globalThis.createImageBitmap;
  });
  await appearanceUI(async ({ render, creator, creatorChoice, style, option, tap }) => {
    const controller = creator(creatorChoice(style, "female"), "female", "eyes");
    await render(controller.element);
    await tap(section("eye_type"));
    const card = option("eye_type", "rook-native");
    assert.ok(card.querySelector('[data-eye-preview-state="reference"] svg'), "the unloaded card shows Rook's photograph");
    assert.equal(requests, 0);
    await act(async () => { intersect([{ isIntersecting: false }]); });
    assert.equal(requests, 0);
    await act(async () => { intersect([{ isIntersecting: true }]); });
    assert.equal(requests, 1);
    assert.ok(card.querySelector('[data-eye-preview-state="unavailable"][role="status"]'));
    assert.match(card.textContent, /eye texture unavailable/i);
    assert.deepEqual(controller.state.changes, [], "a preview failure does not mutate the saved type or pigment");
  });
});

test("selected creator hairstyles show the next color step without changing the approved detail navigation", async () => {
  await appearanceUI(async ({ render, tap, option, creator, creatorChoice, style }) => {
    const seed = creatorChoice(style, "female");
    seed.appearance.hair = "Village_Braid_01";
    seed.appearance.hair_color = "original";
    delete seed.appearance.hair_palette;
    const create = creator(seed, "female", "hair");
    await render(create.element);
    await tap(section("hairstyle"));
    const cut = id => document.querySelector(`[data-creator-option="${id}"]`);
    const guidance = () => document.querySelector(".hairstyle-detail .creator-preview-caption")?.textContent;
    await tap(cut("Village_Braid_01"));
    assert.equal(guidance(), "Includes the Village bonnet. Continue to Hair color.");
    assert.equal(document.querySelector('[aria-label="Hairstyle options"]'), null);
    await tap(document.querySelector("[data-creator-hair-back]"));
    assert.equal(document.activeElement, cut("Village_Braid_01"));
    await tap(cut("Space_Buns"));
    assert.equal(guidance(), "Continue to Hair color.");
    assert.equal(create.state.choice.appearance.hair, "Space_Buns");
    assert.equal(document.querySelector("[data-hairstyle-portrait]"), null);
    assert.equal(document.activeElement, document.querySelector("[data-creator-hair-back]"));
    await tap(document.querySelector("[data-creator-continue]"));
    assert.equal(activeField(), "hair_color");
    const previous = create.state.choice;
    await tap(option("base", "black"));
    assert.equal(create.state.choice.appearance.hair_color, "black");
    assert.deepEqual(create.state.choice, { ...previous, appearance: { ...previous.appearance, hair_color: "black" } });
    await tap(document.querySelector('[data-creator-option="appearance-back"]'));
    assert.equal(activeField(), undefined);
    assert.equal(document.activeElement, section("hair_color"));
    await tap(section("hairstyle"));
    assert.equal(cut("Space_Buns").getAttribute("aria-pressed"), "true");
    assert.equal(create.state.choice.appearance.hair_color, "black");
  }, null, ["Space_Buns"]);
});
