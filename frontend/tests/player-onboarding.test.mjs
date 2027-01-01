import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

async function mountWelcomeFixture({ staging = false } = {}) {
  const dom = new JSDOM('<div id="root"></div>', {
    url: staging ? "https://staging.avensky.com/" : "http://localhost/", pretendToBeVisual:true, runScripts:"outside-only",
  });
  const previous = new Map();
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "FormData", "Event", "CustomEvent", "localStorage", "sessionStorage"]) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{ configurable:true, value:key === "window" ? dom.window : dom.window[key] });
  }
  previous.set("IS_REACT_ACT_ENVIRONMENT",Object.getOwnPropertyDescriptor(globalThis,"IS_REACT_ACT_ENVIRONMENT"));
  Object.defineProperty(globalThis,"IS_REACT_ACT_ENVIRONMENT",{ configurable:true, value:true });
  const vite=await createServer({mode:process.env.VITE_DEPLOY_ENV || "development",
    define:{__FITTED_HAIR_IDS__: JSON.stringify(["Space_Buns", "Flora_01", "hair-01", "Curly_01"]),
      ...(staging && {
        "import.meta.env.MODE": JSON.stringify("staging"),
        "import.meta.env.VITE_DEPLOY_ENV": JSON.stringify("staging"),
        "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("wss://staging.avensky.com/ws/"),
      }),
    },
    // This fixture loads through SSR; a background browser dependency scan is unused.
    optimizeDeps:{noDiscovery:true},
    server:{middlewareMode:true,hmr:false,ws:false},appType:"custom",logLevel:"error"});
  const { createRoot }=await import("react-dom/client");
  const root=createRoot(document.getElementById("root"));
  async function dispose() {
    await act(async()=>root.unmount());
    await vite.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
  return { dom, vite, root, dispose };
}

test("the creator preserves appearance, eyebrow color and makeup through registration, name retry and roster selection", async t => {
  const { dom, vite, root, dispose } = await mountWelcomeFixture();
  try {
    const { WelcomeScreen } = await vite.ssrLoadModule("/src/game/welcome/WelcomeScreen.tsx");
    const { useUIStore: ui } = await vite.ssrLoadModule("/src/store/menus/uiStore.ts");
    const { useSelectionStore: vehicles } = await vite.ssrLoadModule("/src/store/selection/selectionStore.ts");
    const { useSocialStore: social, selectEquippedCharacter } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
    const { CHARACTER_STYLES, styleLook } = await vite.ssrLoadModule("/src/game/characters/characterStyles.ts");
    const { CHARACTER_VOICES, voicesForBody, voiceLocale, suggestCharacterVoice } = await vite.ssrLoadModule("/src/game/dialogue/characterVoices.ts");
    const { characterAuditionSamples, garageIdleVoiceSamples, recordedVoiceUrl, voiceAuditionSamples, voiceAuditionUrl, workshopVoiceSamples } = await vite.ssrLoadModule("/src/game/dialogue/voiceAudition.ts");
    assert.equal(voiceAuditionSamples.length, 4);
    assert.deepEqual(voicesForBody("male").map(item => item.id), ["spark","echo","fable","grounded","dry","quick","steady","ren","sora","daichi","mateo","gael","pablo"]);
    assert.deepEqual(voicesForBody("male").filter(item => "selected" in item && item.selected).map(item => item.id), ["spark","echo","fable"]);
    assert.deepEqual(voicesForBody("female").map(item => item.id), ["clear","bright","velvet","poised","hana","yui","mio","luz","alma","irene"]);
    const suggested = suggestCharacterVoice("female", "stoic", {});
    assert.equal(suggested, "velvet");
    for (const profile of CHARACTER_VOICES) {
      for (const line of [...voiceAuditionSamples, ...garageIdleVoiceSamples, ...workshopVoiceSamples]) {
        assert.match(voiceAuditionUrl(profile.id, line), new RegExp(`${profile.id}-.*\\.mp3`));
      }
    }
    const translations = (await vite.ssrLoadModule("/@fs/" + new URL("../../packages/dialogue-catalog/garage-ja.v1.json", import.meta.url).pathname)).default;
    const spanish = JSON.parse(await readFile(new URL("../../packages/dialogue-catalog/garage-es.v1.json", import.meta.url), "utf8"));
    assert.deepEqual(Object.keys(spanish.lines).sort(), Object.keys(translations).sort());
    const locales = {
      hana: "ja-JP", yui: "ja-JP", mio: "ja-JP", ren: "ja-JP", sora: "ja-JP", daichi: "ja-JP",
      mateo: "es-MX", gael: "es-419", luz: "es-419", alma: "es-AR", irene: "es-ES", pablo: "es-ES",
    };
    for (const id of Object.keys(translations)) {
      for (const voice of CHARACTER_VOICES) {
        const retired = (id === "garage.origin.shop" || id === "idle.story.hum") && ["spark","echo","fable"].includes(voice.id);
        const eligible = !retired && (id !== "idle.story.brother" || Object.hasOwn(locales, voice.id));
        assert.equal(Boolean(recordedVoiceUrl(voice.id, id)), eligible, voice.id + " " + id);
      }
    }
    const brother = sample => sample.entryId === "idle.story.brother";
    for (const voice of CHARACTER_VOICES) {
      assert.equal(voiceLocale(voice.id), locales[voice.id] ?? "en");
      assert.equal(characterAuditionSamples(voice.id).some(brother), Object.hasOwn(locales, voice.id));
    }
    const { isEquippableOutfit, installedHairStyles } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { commitRookVisual } = await vite.ssrLoadModule("/src/game/characters/rookVisualState.ts");
    const { listenForMenuInput, reportMenuDevice }=await vite.ssrLoadModule("/src/controls/activeMenuDevice.ts");
    const { useTextKeyboardStore: keyboard }=await vite.ssrLoadModule("/src/store/text/keyboardStore.ts");
    const client=await vite.ssrLoadModule("/src/net/socialClient.ts");
    const sent=[];
    const token="a".repeat(64);
    const socket={ url:"wss://api-staging.avensky.test/ws/", readyState:WebSocket.OPEN, send:body=>sent.push(JSON.parse(body)) };
    const view={profile:{id:"registered-player",name:"Lightfoot",active_character_id:null,characters:[],
      progression:{character:null,cosmetics_revision:0}},
      limits:{max_active_worlds:2},players:[],teammates:[],requests:[],groups:[],worlds:[],world_invites:[],maps:[],current_world_id:null};
    const reply=(request,data,ok=true,message)=>client.receiveSocialResult({request_id:request.request_id,ok,data,message});
    const button=label=>[...document.querySelectorAll("button,[role=button]")].find(button=>(button.getAttribute("aria-label") ?? button.textContent.trim()) === label);
    const disabled=control=>control.matches(":disabled,[aria-disabled=true]");
    const panelAction=detail=>window.dispatchEvent(new CustomEvent("avenlab:panel-action",{detail}));
    const pressKey = (key, code) => act(async () => document.activeElement.dispatchEvent(
      new window.KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true })
    ));
    const submit=()=>document.querySelector("form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));
    const typeName=name=>{
      const input=document.querySelector('[name="characterName"]');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(input,name);
      input.dispatchEvent(new Event("input",{bubbles:true}));
    };

    for (const style of CHARACTER_STYLES)
      for (const body of ["female","male"]) assert.ok(isEquippableOutfit(styleLook(style,body)),style.name);
    const beforeVehicle=vehicles.getState().getSelectedVehicle().id;
    const previews = [];
    const onGarageCharacter = selection => previews.push(selection);
    await act(async()=>{
      client.setSocialConnection(socket);
      client.beginSocialSession("onboarding-test",undefined,true);
      ui.setState({screen:"welcome"});
      root.render(createElement(WelcomeScreen, { onGarageCharacter }));
    });
    const header=document.querySelector(".garage-entry-header");
    assert.ok(header);
    const signInBrand = header.querySelector(".garage-entry-brand").innerHTML;
    assert.equal(header.querySelector(".garage-entry-brand img").getAttribute("src"),"/images/logo.svg");
    assert.equal(document.querySelector("video,canvas"),null);
    assert.ok(button("Sign in"));
    assert.equal(button("Play as guest"),undefined);
    assert.equal(button("Profile"), undefined);
    assert.equal(document.querySelector(".garage-entry-header nav"),null);
    assert.equal(button("Log out"),undefined);
    await act(async () => social.setState({ profileStatus: "restoring" }));
    assert.equal(button("Sign in"), undefined);
    assert.equal(button("Sign up"), undefined);
    assert.match(document.querySelector('.garage-notices [role="status"]').textContent, /Loading your characters/);
    assert.equal(document.querySelector(".garage-entry-card"), null, "pending character data needs no empty menu panel");
    assert.equal(document.querySelector(".garage-entry-brand"), null, "a profile handoff does not show a second login badge");
    assert.equal(button("Reconnect"), undefined, "a normal handoff has no recovery action");
    await act(async () => social.setState({ entryIssue: { kind: "other-tab" } }));
    assert.match(document.querySelector(".garage-notices").textContent, /another tab/);
    assert.equal(document.activeElement, button("Reconnect"), "controller can retry without leaving the garage");
    await act(async () => social.setState({ entryIssue: null }));
    await act(async () => social.setState({ profileStatus: "idle" }));
    assert.ok(document.querySelector(".garage-entry-brand img"), "returning to sign-in restores the login badge");
    await act(async()=>button("Sign up").click());
    assert.equal(document.querySelector("select"),null);
    const creatorBrand = document.querySelector(".creator-header .garage-entry-brand");
    assert.equal(creatorBrand.getAttribute("aria-label"), "Back to character selection");
    const creatorIdentity = [...creatorBrand.querySelectorAll(":scope > img, :scope > span")];
    assert.equal(creatorIdentity.map(node => node.outerHTML).join(""), signInBrand, "creator Back uses the full shared wordmark");
    const steps = () => [...document.querySelectorAll('[aria-label="Character creation steps"] [role="tab"]')];
    const stepName = tab => (tab.getAttribute("aria-label") ?? tab.textContent).trim();
    const activeStep = () => stepName(steps().find(tab => tab.getAttribute("aria-selected") === "true"));
    const assertCreatorHeading = name => {
      const headings = [...document.querySelectorAll(".creator-controls [role=tabpanel] h1")];
      assert.equal(headings.length, 1);
      assert(headings[0].classList.contains("creator-panel-title"));
      assert.equal(headings[0].textContent, name);
    };
    const jumpTo = async name => {
      const tab = steps().find(item => stepName(item) === name);
      assert.ok(tab, name);
      await act(async () => tab.click());
      assert.equal(activeStep(), name);
      assertCreatorHeading(name === "Personality" ? "Character build" : name);
    };
    const next = () => document.querySelector("[data-creator-continue]");
    const secondaryTabs = () => [...document.querySelectorAll(".creator-color-channels [role=tab]")];
    const activeChannel = () => secondaryTabs().find(tab => tab.getAttribute("aria-selected") === "true")?.textContent;
    const assertPreviewCaption = label => {
      const group = document.querySelector(".creator-panel .creator-options");
      for (const tile of group.querySelectorAll("[data-creator-option]")) {
        assert.ok(tile.getAttribute("aria-label"), "each image retains its accessible name");
        if (document.querySelector('.creator-panel[data-appearance-field="hairstyle"]')) {
          assert.ok(!tile.textContent.includes(tile.getAttribute("aria-label")), "hairstyle names stay in the preview caption");
        } else {
          assert.ok(tile.textContent.includes(tile.getAttribute("aria-label")), "shared body tiles display each option's name");
        }
        assert.equal(tile.title, "", "hovering an unpreviewed tile cannot show its name");
      }
      if (document.querySelector('.creator-panel[data-appearance-field="hairstyle"]')) {
        assert.equal(group.nextElementSibling, null, "the name stays outside the scrolling hairstyle list");
        assertHairstyleCaption(label);
      } else {
        assert.equal(group.nextElementSibling?.textContent, label, "the preview name is under the options");
      }
    };
    const assertHairstyleCaption = label => {
      const caption = document.querySelector(".creator-footer--hairstyle .creator-hairstyle-caption");
      assert.equal(caption.textContent.trim(), label);
      assert.ok(caption.firstElementChild.matches(".creator-panel-title"), "the preview name uses the themed creator title");
      assert.equal(caption.nextElementSibling, next(), "the name sits directly above Continue");
      if (document.querySelector(".creator-hairstyle-browser")) {
        assert.equal(document.querySelector(".creator-panel").textContent.includes(label), false, "the gallery name stays outside the scrolling options");
      } else assertCreatorHeading(label);
    };
    const select = async name => {
      const item = ["Continue", "Create character"].includes(name) ? next() : button(name) ?? secondaryTabs().find(tab => tab.textContent === name);
      assert.ok(item, name);
      await act(async () => {
        const tap = new window.MouseEvent("pointerup", { bubbles: true, cancelable: true, button: 0 });
        Object.defineProperty(tap, "pointerType", { value: "touch" });
        item.dispatchEvent(tap);
      });
    };
    assert.deepEqual(steps().map(stepName), ["Gender", "Looks", "Skin tone", "Hair", "Eyes", "Makeup", "Voice", "Personality"]);
    assert.equal(activeStep(), "Gender");
    assert.equal(previews.at(-1).choice.appearance.hair, "Village_Braid_01");
    assert.equal(previews.at(-1).creatorFrame, "body");
    assert.equal(previews.at(-1).creatorEmotes, "basic");
    await jumpTo("Hair");
    await select("Hairstyle");
    assertPreviewCaption("Classic Braid");
    const featuredHair = () => document.querySelector("[data-hairstyle-portrait]");
    assert.equal(featuredHair(), null, "creation uses its live actor instead of a duplicate hairstyle portrait");
    assert.equal(button("Natural"), undefined, "Vesper offers the finished bonneted braid instead of Natural");
    assert.equal(button("Close crop"), undefined, "the retired cap is never offered as a new cut");
    assert.equal(button("Side-swept short"), undefined);
    assert.ok(!button("Loose Curl Mane"), "retired Curly fits stay out of the picker");
    await select("Space Buns & Loose Waves");
    assertHairstyleCaption("Space Buns & Loose Waves");
    assert.equal(featuredHair(), null);
    assert.equal(previews.at(-1).choice.appearance.hair, "Space_Buns");
    assert.equal(document.querySelector('[aria-label="Hairstyle options"]'), null);
    assert.equal(document.activeElement, button("Back to hairstyle gallery"));
    await pressKey("Escape", "Escape");
    assertPreviewCaption("Space Buns & Loose Waves");
    assert.equal(document.activeElement, button("Space Buns & Loose Waves"));

    const flora = installedHairStyles("mara-vega").find(style => style.id === "Flora_01");
    const fetchOther = globalThis.fetch;
    const probe = t.mock.method(globalThis, "fetch", (url, init) =>
      init?.method === "HEAD" && String(url).includes("crown-braid-cascading-waves.glb")
        ? Promise.resolve(new Response(null, { headers: {
          "content-length": String(flora.size), "content-type": "model/gltf-binary",
        } }))
        : fetchOther(url, init));
    await act(async () => button(flora.label).focus());
    assert.equal(activeStep(), "Hair");
    assert.ok(document.querySelector('[aria-label="Hairstyles"]'), "focus previews a cut without opening details");
    await act(async () => panelAction("activate"));
    assertHairstyleCaption(flora.label);
    assert.equal(featuredHair(), null);
    await act(async () => panelAction("right"));
    assert.equal(document.activeElement, button("Crown braid"));
    await act(async () => panelAction("activate"));
    assert.equal(previews.at(-1).choice.appearance.hair_groom.crown_braid, false);
    assert.equal(button("Crown braid").getAttribute("aria-pressed"), "false");
    assert.equal(featuredHair(), null, "grooming edits remain visible on the single live actor");
    await act(async () => panelAction("activate"));
    assert.equal(button("Crown braid").getAttribute("aria-pressed"), "true");
    assert.equal(previews.at(-1).choice.appearance.hair_groom.crown_braid, true, "the same toggle puts the braid back on");
    await act(async () => panelAction("activate"));
    await act(async () => panelAction("right"));
    assert.equal(document.activeElement, next());
    await act(async () => panelAction("activate"));
    assertCreatorHeading("Hair color");
    assert.equal(previews.at(-1).choice.appearance.hair_groom.crown_braid, false);
    probe.mock.restore();
    await jumpTo("Hair");
    await select("Hairstyle");
    await select("Space Buns & Loose Waves");
    await jumpTo("Hair");
    await select("Hair color");
    assert.equal(activeChannel(), "Base");
    await jumpTo("Hair");
    await select("Hairstyle");
    assert.equal(button("Space Buns & Loose Waves").getAttribute("aria-pressed"), "true");
    await select("Classic Braid");
    await jumpTo("Gender");
    const focusedGender = document.activeElement;
    assert.equal(focusedGender, button("Female"), "switching sections focuses the current choice rather than the previous Back control");
    for (const direction of ["up", "down"]) {
      await act(async () => panelAction(direction));
      assert.ok(document.activeElement.matches("[data-creator-option]"));
      assert.equal(activeStep(), "Gender");
    }
    assert.equal(document.activeElement, focusedGender);
    await act(async () => panelAction("right"));
    assert.equal(button("Male").getAttribute("aria-pressed"), "true", "left/right changes just the rig");
    await act(async () => panelAction("left"));
    assert.equal(button("Female").getAttribute("aria-pressed"), "true");
    await select("Male");
    await act(async () => panelAction("left"));
    assert.equal(button("Female").getAttribute("aria-pressed"), "true", "keyboard navigation continues from the touched tile");
    await act(async () => panelAction("right"));
    assert.equal(activeStep(), "Gender");
    await act(async () => commitRookVisual(true));
    await select("Continue");
    assert.equal(activeStep(), "Looks");
    assert.equal(previews.at(-1).creatorFrame, "looks");
    assert.ok(button("Look 1"));
    assert.ok(button("Look 2"));
    assert.ok(button("Look 3"));
    await select("Look 3");
    assert.equal(previews.at(-1).choice.appearance.face_shape, "rook-defined-contour");
    await jumpTo("Looks");
    assert.equal(button("Look 3").getAttribute("aria-pressed"), "true", "a real male face selection survives revisiting Looks");
    assert.doesNotMatch(document.querySelector('[role="tabpanel"]').textContent, /Mara Vega|Rook Okafor/);
    await jumpTo("Skin tone");
    await act(async () => commitRookVisual(false));
    for (const id of ["alabaster", "pearl", "ivory", "light-rose", "light-peach"]) {
      assert.ok(document.querySelector(`[data-color-field="skin"] [data-creator-option="${id}"]`), `${id} is available during male creation`);
    }
    await select("Pearl");
    assert.ok(button("Ebony"));
    await select("Continue");
    assert.equal(activeStep(), "Hair");
    await select("Hairstyle");
    assert.ok(button("Natural"));
    assert.equal(secondaryTabs().length, 0);
    assert.ok(document.querySelector('[aria-label="Hairstyles"] [data-creator-option]'));
    await select("Continue");
    assertCreatorHeading("Hair color");
    const appearanceBeforeChannels = previews.at(-1).choice.appearance;
    await act(async () => panelAction("next_option"));
    assert.equal(activeChannel(), "Roots");
    assert.deepEqual(previews.at(-1).choice.appearance, appearanceBeforeChannels, "opening a color channel keeps the draft");
    assertCreatorHeading("Hair color");
    await act(async () => panelAction("previous_option"));
    assert.equal(activeChannel(), "Base");
    await select("Copper");
    const appearanceBeforePresets = previews.at(-1).choice.appearance;
    await act(async () => panelAction("previous_option"));
    assert.equal(activeChannel(), "Presets");
    assert.deepEqual(previews.at(-1).choice.appearance, appearanceBeforePresets);
    await select("Highlights");
    await select("Icy Blue");
    const hair = previews.at(-1).choice.appearance;
    assert.equal(hair.hair, "natural");
    assert.equal(hair.hair_color, "copper");
    assert.ok(hair.hair_palette.highlights, "a separately selected highlight is part of the draft");
    assert.equal(previews.at(-1).creatorFrame, "face");
    assert.equal(previews.at(-1).creatorEmotes, "basic");
    await select("Continue");
    assert.equal(activeStep(), "Eyes");
    assert.equal(previews.at(-1).creatorFrame, "eyes");
    assert.deepEqual([...document.querySelectorAll("[data-appearance-section]")].map(item => item.textContent),
      ["Eye shape", "Iris type", "Iris color", "Eyebrows", "Eyebrow color", "Eye effects"]);
    await select("Eyebrow color"); await select("Blond");
    assert.equal(previews.at(-1).choice.appearance.brow_color, "blond");
    await pressKey("Escape", "Escape");
    assert.equal(document.activeElement, button("Eyebrow color"));
    await select("Iris type");
    assert.equal(document.querySelectorAll("[data-eye-texture]").length, 18);
    assert.ok(document.querySelector("[data-creator-option=original]"), "original eyes stay available");
    await select("Natural amber");
    assert.equal(previews.at(-1).choice.appearance.eye_type, "dorian-eye-16");
    assert.equal(previews.at(-1).choice.appearance.eye_color, "original");
    await act(async () => panelAction("next_option")); assertCreatorHeading("Iris color");
    await select("Blue");
    assert.equal(previews.at(-1).choice.appearance.eye_type, "dorian-eye-16");
    assert.equal(previews.at(-1).choice.appearance.eye_color, "blue");
    await act(async () => panelAction("previous_option")); assertCreatorHeading("Iris type");
    assert.equal(button("Natural amber").getAttribute("aria-pressed"), "true");
    await pressKey("Escape", "Escape");
    await select("Continue");
    assert.equal(activeStep(), "Makeup");
    assert.equal(previews.at(-1).creatorFrame, "makeup");
    await act(async () => panelAction("previous_option"));
    assert.equal(activeChannel(), "Blush");
    assert.equal(button("Bare").getAttribute("aria-pressed"), "true");
    await select("Apricot");
    assert.equal(previews.at(-1).choice.appearance.blush, "apricot");
    await act(async () => panelAction("next_option"));
    assert.equal(activeChannel(), "Lipstick");
    assert.equal(button("Bare").getAttribute("aria-pressed"), "true");
    assert.ok(button("Rose"), "male lipstick has an explicit pigment separate from its old no-makeup value");
    await select("Red");
    await select("Black");
    await select("Eyeshadow");
    await select("Smoke");
    await select("Eyeliner");
    assertPreviewCaption("Bare");
    await act(async () => panelAction("right"));
    assertPreviewCaption("Classic");
    await select("Cat eye");
    assertPreviewCaption("Cat eye");
    await select("Continue");
    assert.equal(activeStep(), "Voice");
    assertCreatorHeading("Voice");
    assert.equal(previews.at(-1).creatorFrame, "face");
    assert.equal(document.querySelectorAll('[aria-label="Voice profiles"] [data-creator-option]').length, voicesForBody("male").length);
    await act(async () => document.querySelector('[data-creator-option="voice-next-line"]').focus());
    await act(async () => panelAction("down"));
    assert.equal(document.activeElement, next(), "the standalone Voice tab exposes Continue to controller navigation");
    await act(async () => panelAction("activate"));
    assert.equal(activeStep(), "Personality");
    assert.deepEqual([...document.querySelectorAll("[data-build-tile]")].map(tile=>tile.getAttribute("data-build-tile")), ["attributes","traits","specialties","style","talents","voice"]);
    assert.equal(button("Neutral"), undefined, "style choices are hidden on the landing layer");
    await select("Attributes");
    assert.equal(document.querySelector("[data-build-tile]"), null, "only one child is visible");
    assert.ok(button("Increase Intellect"));
    await select("Increase Intellect");
    assert.equal(button("Preview Intellect, rank 2 of 10")?.getAttribute("aria-label"), "Preview Intellect, rank 2 of 10");
    await act(async()=>panelAction("back"));
    assert.equal(document.activeElement, button("Attributes"), "Back restores originating tile focus");
    await select("Style");
    assert.equal(button("Neutral").getAttribute("aria-pressed"), "true");
    assert.equal(button("Rival"), undefined);
    assert.ok(button("Racer"));
    await select("Mechanic");
    assert.equal(previews.at(-1).choice.appearance.personality, "mechanic");
    await select("Stoic");
    assert.equal(previews.at(-1).creatorFrame, "outfit");
    assert.equal(previews.at(-1).creatorEmotes, "personality");
    assert.equal(previews.at(-1).choice.appearance.personality, "stoic");
    await act(async () => panelAction("back"));
    await select("Voice");
    assertCreatorHeading("Voice");
    const voiceOption = id => document.querySelector(`[data-creator-option="voice-${id}"]`);
    assert.equal(voiceOption("grounded").getAttribute("aria-pressed"), "true", "Stoic suggests a low, steady voice");
    const availableVoices = [...document.querySelectorAll('[aria-label="Voice profiles"] [data-creator-option]')];
    assert.equal(availableVoices.length, voicesForBody("male").length);
    await act(async () => voiceOption("ren").click());
    assert.equal(voiceOption("ren").getAttribute("aria-pressed"), "true");
    assert.equal(voiceOption("bright"), null, "the female voices are hidden on the male rig");
    await act(async () => voiceOption("quick").click());
    assert.equal(voiceOption("quick").getAttribute("aria-pressed"), "true", "the male list retains a high voice");
    await select("Voice pace, Natural");
    assert.ok(button("Voice pace, Relaxed"));
    await act(async () => panelAction("back"));
    assert.equal(document.activeElement, button("Voice"));
    await select("Style");
    await select("Mechanic");
    await act(async () => panelAction("back"));
    await select("Voice");
    assert.equal(voiceOption("quick").getAttribute("aria-pressed"), "true", "style changes preserve the explicit voice");
    await act(async () => panelAction("back"));
    await select("Style");
    await select("Stoic");
    await jumpTo("Voice");
    assert.equal(voiceOption("quick").getAttribute("aria-pressed"), "true", "the primary Voice tab shares the personality voice selection");
    assert.ok(button("Voice pace, Relaxed"), "voice pace is shared across both entry points");
    await select("Continue");
    assert.equal(activeStep(), "Personality");
    assert.doesNotMatch(document.querySelector('[role="tabpanel"]').textContent, /Starter hair|First wardrobe/);
    assert.equal(previews.at(-1).choice.appearance.hair, hair.hair);
    assert.deepEqual(previews.at(-1).choice.appearance.hair_palette, hair.hair_palette);
    await jumpTo("Skin tone");
    assert.equal(button("Pearl").getAttribute("aria-pressed"), "true");
    assert.equal(previews.at(-1).creatorEmotes, "basic", "revisiting skin keeps the saved personality and previews basic gestures");
    assert.equal(previews.at(-1).choice.appearance.personality, "stoic");
    await jumpTo("Personality");
    assert.equal(disabled(next()),true,"the final action requires a character name");
    const nameField = () => document.querySelector('[name="characterName"]');
    const nameTarget = () => document.querySelector("[data-creator-name-nav]");
    await act(async () => nameTarget().focus());
    await act(async () => panelAction("activate"));
    assert.ok(keyboard.getState().session);
    await act(async () => panelAction("next_tab"));
    assert.equal(activeStep(), "Personality", "shoulders cannot take focus from the name editor");
    assert.ok(keyboard.getState().session);
    await act(async () => { keyboard.getState().edit("Track"); keyboard.getState().close(true); });
    assert.equal(nameField().value, "Track", "controller B keeps the typed name");
    assert.equal(document.activeElement, nameTarget(), "exiting returns navigation to the name row");
    await act(async () => panelAction("activate"));
    assert.ok(keyboard.getState().session, "controller can re-enter the name");
    await act(async () => { keyboard.getState().edit("Track Fox"); keyboard.getState().close(); });
    await act(async () => { nameField().focus(); typeName("Track Fox II"); });
    await pressKey("q", "KeyQ");
    await pressKey("e", "KeyE");
    assert.equal(document.activeElement, nameField(), "Q/E remain typing keys inside the native name field");
    await act(async () => nameField().dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    assert.equal(nameField().value, "Track Fox II", "Escape exits typing without undoing edits");
    assert.equal(document.activeElement, nameTarget());
    await act(async () => { nameField().focus(); typeName("Track Fox"); });
    await select("Exit name editing");
    assert.equal(nameField().value, "Track Fox", "the touch Exit action keeps typed text");
    assert.equal(document.activeElement, nameTarget());
    assert.equal(disabled(next()),false);
    await select("Continue");
    assert.equal(sent.length,0,"draft stays local until the player registers");
    assert.equal(button("Play as guest"),undefined);
    assert.ok(document.querySelector(".garage-entry-brand img"), "registration is part of account entry");
    const form=document.querySelector("form");
    form.elements.login.value="lightfoot@example.net";
    form.elements.password.value="a staging passphrase for test";
    await act(async()=>submit());
    const register=sent.at(-1);
    assert.equal(register.action,"account_register");
    assert.equal(register.login,"lightfoot@example.net");
    assert.equal(ui.getState().screen,"welcome");
    await act(async()=>{
      reply(register,{profile_id:"registered-player",name:"Lightfoot",token,account:true});
      client.receiveSocialState(view);
    });
    const create=sent.at(-1);
    assert.equal(create.action,"character_create_styled");
    const fox=create.character;
    assert.equal(fox.appearance.skin,"pearl");
    assert.equal(fox.appearance.eye_type,"dorian-eye-16");
    assert.equal(fox.appearance.eye_color,"blue");
    assert.equal(fox.appearance.face_shape,"rook-defined-contour");
    assert.equal(fox.appearance.brow_color,"blond");
    assert.equal(fox.appearance.hair_color,"copper");
    assert.deepEqual(fox.appearance.hair_palette, hair.hair_palette, "the chosen palette survives registration and creation");
    assert.equal(fox.appearance.personality,"stoic");
    assert.equal(fox.appearance.makeup, "black");
    assert.equal(fox.appearance.eyeshadow, "smoke");
    assert.equal(fox.appearance.eyeliner, "cat-eye");
    assert.equal(fox.appearance.blush, "apricot");
    assert.equal(create.name,"Track Fox");
    assert.equal(create.style,"night-shift");
    assert.equal(create.body,"male");
    assert.equal(create.voice_profile,"quick");
    assert.equal(create.voice_pace,"relaxed");
    assert.equal(create.vehicle,undefined);
    assert.equal(ui.getState().screen,"welcome");
    await act(async()=>reply(create,{},false,"That character name is already in use on this server."));
    const nameInput = document.querySelector('[name="characterName"]');
    assert.equal(nameInput.getAttribute("aria-invalid"), "true");
    assert.match(document.getElementById(nameInput.getAttribute("aria-describedby")).textContent, /already in use/);
    assert.equal(ui.getState().screen,"welcome");
    assert.equal(document.querySelector('[name="characterName"]').value,"Track Fox");
    await act(async()=>typeName("Track Fox II"));
    await select("Create character");
    assert.deepEqual(sent.at(-1).character, fox, "retry preserves the whole draft");
    assert.equal(sent.at(-1).name,"Track Fox II");
    assert.equal(sent.at(-1).voice_profile,"quick");
    assert.equal(sent.at(-1).voice_pace,"relaxed");
    assert.equal(sent.filter(request=>request.action==="account_register").length,1);
    const saved={...view.profile,name:"Track Fox II",active_character_id:"registered-player",
      characters:[{id:"registered-player",name:"Track Fox II",style:"night-shift",level:1,appearance:fox,voice_profile:"quick",voice_pace:"relaxed"}],
      progression:{character:fox,cosmetics_revision:1}};
    await act(async()=>reply(sent.at(-1),{profile:saved}));
    assert.equal(ui.getState().screen,"welcome","creating a character returns to the roster for explicit entry");
    assert.equal(document.querySelector("[data-character-id][aria-pressed=true]").dataset.characterId,"registered-player");
    assert.equal(sent.filter(request=>request.action==="character_select").length,0);
    assert.equal(vehicles.getState().getSelectedVehicle().id,beforeVehicle);
    assert.deepEqual(selectEquippedCharacter(social.getState()),fox);
    assert.equal(JSON.parse(localStorage.getItem("avenlab-social-profile-v1:onboarding-test")).token,token);
    assert.doesNotMatch(JSON.stringify(localStorage),/passphrase/);

    await act(async()=>{
      ui.setState({screen:"welcome"});
      social.setState({view:null,profileStatus:"idle"});
      root.render(createElement(WelcomeScreen,{key:"returning"}));
    });
    // The local browser uses this same standalone helper from /images.
    dom.window.eval(await readFile(new URL("../public/images/sign-in-navigation.js", import.meta.url), "utf8"));
    const destinations = [];
    window.addEventListener("avensky:entry-view", event => destinations.push(event.detail));
    const loginForm=document.querySelector("form");
    loginForm.elements.login.value="lightfoot@example.net";
    loginForm.elements.password.value="a staging passphrase for test";
    await act(async()=>submit());
    const rejected = sent.at(-1);
    assert.equal(rejected.action, "account_login");
    assert.equal(loginForm.isConnected, true, "the real form stays mounted during authentication");
    await act(async () => reply(rejected, {}, false, "That email or password is incorrect."));
    assert.match(document.querySelector('.screen-notices [role="alert"]').textContent, /incorrect/);
    assert.equal(loginForm.elements.login.value, "lightfoot@example.net");
    assert.equal(loginForm.elements.password.value, "a staging passphrase for test");
    assert.equal(document.querySelector("#garage-entry-handoff"), null);
    assert.deepEqual(destinations, [], "a rejected login never announces a destination");

    await act(async()=>submit());
    const login=sent.at(-1);
    assert.equal(login.action,"account_login");
    await act(async()=>reply(login,{profile_id:"registered-player",name:"Track Fox II",token,account:true}));
    assert.equal(loginForm.isConnected, true, "confirmation alone has no destination to show");
    assert.equal(document.querySelector("#garage-entry-handoff"), null);
    await act(async()=>{
      const hub = {
        id:7, name:"Shared world", map:"road_precision", owner_id:null, listed:true, locked:false,
        walkable:true, active:true, players:0, max_players:6, invite_code:null, members:[],
      };
      client.receiveSocialState({...view, main_world_id:hub.id, worlds:[hub], profile:{...saved,characters:[
        {...saved.characters[0],id:"second",name:"Nova"},
        saved.characters[0],
      ]}});
    });
    const outgoing = document.getElementById("garage-entry-handoff");
    assert(outgoing?.inert && outgoing.getAttribute("aria-hidden") === "true");
    assert.equal(outgoing.querySelector("input,button,form,[name]"), null, "the outgoing face contains no credential controls");
    assert.doesNotMatch(outgoing.innerHTML, /lightfoot@example|staging passphrase/);
    assert.equal(loginForm.isConnected, false);
    assert.equal(destinations.length, 1, "one ready event transfers ownership to the local roster");
    assert(["ready", "roster"].includes(destinations[0]));
    window.dispatchEvent(new Event("avensky:roster-framing"));
    await act(async () => {
      await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    });
    outgoing.dispatchEvent(new Event("animationend"));
    assert.equal(document.querySelector("#garage-entry-handoff"), null);
    const { currentOpenWorld } = await vite.ssrLoadModule("/src/game/social/openWorld.ts");
    assert.equal(currentOpenWorld(social.getState().view)?.id, 7);
    assert.equal(document.querySelector('[name="characterName"]'),null);
    assert.match(document.querySelector('[data-character-id][aria-pressed=true]').textContent,/Track Fox/);
    assert.equal(document.querySelector("h1"), null, "saved character selection has no redundant heading");
    assert.ok(document.querySelector(".welcome-character-details"), "profile details accompany a larger portrait");
    assert.ok(button("Log out"));
    assert.ok(button("Create character"));
    const requestsBeforeBack = sent.length;
    const controllerAction = action => act(async () => panelAction(action));
    for (const [previousTab, nextTab, confirm] of [
      [() => pressKey("q", "KeyQ"), () => pressKey("e", "KeyE"), () => pressKey("Enter", "Enter")],
      [() => controllerAction("previous_tab"), () => controllerAction("next_tab"), () => controllerAction("activate")],
    ]) {
      await act(async () => button("Create character").click());
      assert.equal(activeStep(), "Gender");
      const backTab = button("Back to character selection");
      await previousTab();
      assert.equal(document.activeElement, backTab);
      assert.equal(activeStep(), "Gender", "highlighting Avensky keeps the current editor open");
      await nextTab();
      assert.equal(activeStep(), "Gender");
      const selectedGender = document.querySelector('[data-creator-option][aria-pressed="true"]');
      assert.equal(document.activeElement, selectedGender, "returning to Gender restores the selected option");
      await previousTab();
      await controllerAction("down");
      assert.equal(document.activeElement, selectedGender, "D-pad leaves the brand without changing the preview");
      await previousTab();
      await jumpTo("Gender");
      assert.equal(document.activeElement, selectedGender, "tapping the current step returns focus to the panel");
      await previousTab();
      await previousTab();
      assert.equal(activeStep(), "Personality", "the header order wraps through Avensky in both directions");
      await nextTab();
      assert.equal(document.activeElement, backTab);
      assert.equal(activeStep(), "Personality");
      await confirm();
      assert.ok(document.querySelector(".character-roster"), "confirming Avensky returns to the roster");
      assert.equal(sent.length, requestsBeforeBack, "header navigation and Back keep the account and its characters intact");
    }
    const stopInput=listenForMenuInput();
    try {
      await act(async()=>reportMenuDevice("controller"));
      assert.equal(button("Enter world"), undefined);
      assert.ok(document.querySelector('[data-character-id][aria-pressed=true] [data-controller-key="A"]'));
      assert.ok(document.querySelector('.roster-rotate [data-controller-key="RS"]'));
      const touch=new Event("pointerdown",{bubbles:true});
      Object.defineProperty(touch,"pointerType",{value:"touch"});
      await act(async()=>document.body.dispatchEvent(touch));
      assert.equal(document.querySelector('.roster-tile [data-controller-key="A"]'),null);
      assert.equal(document.querySelector(".character-roster").dataset.inputDevice,"touch");
      assert.equal(document.querySelector(".roster-preview-tools"), null);
      await act(async()=>window.dispatchEvent(new window.KeyboardEvent("keydown",{key:"ArrowRight"})));
      assert.equal(document.querySelector(".character-roster").dataset.inputDevice,"keyboard");
      assert.equal(document.querySelector(".roster-preview-tools"), null);
    } finally { stopInput(); }
    const previewRequests=sent.length;
    const tap = (target, pointerType) => {
      for (const type of ["pointerdown", "pointerup", "click"]) {
        const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, detail: 1 });
        Object.defineProperties(event, { pointerType: { value: pointerType }, isPrimary: { value: true } });
        target.dispatchEvent(event);
      }
    };
    await act(async()=>tap(button("Nova"), "touch"));
    assert.equal(button("Nova").getAttribute("aria-pressed"),"true");
    assert.equal(document.activeElement,button("Nova"));
    assert.equal(sent.length,previewRequests,"touching another slot previews it locally");
    await act(async()=>tap(button("Nova"), "touch"));
    const touched = sent.at(-1);
    assert.equal(touched.action, "character_select");
    assert.equal(touched.character_id, button("Nova").dataset.characterId);
    await act(async()=>tap(button("Nova"), "touch"));
    assert.equal(sent.length,previewRequests+1,"a repeated activation while saving sends only one request");
    await act(async()=>reply(touched,{},false,"Character select temporarily unavailable."));
    assert.equal(ui.getState().screen,"welcome");
    assert.match(document.querySelector('[role="alert"]').textContent,/temporarily unavailable/);
    await act(async()=>tap(button("Track Fox II"), "mouse"));
    assert.equal(button("Track Fox II").getAttribute("aria-pressed"),"true");
    assert.equal(sent.length,previewRequests+1,"clicking another slot previews it locally");
    await act(async()=>tap(button("Track Fox II"), "mouse"));
    const clicked = sent.at(-1);
    assert.equal(clicked.action, "character_select");
    assert.equal(clicked.character_id, button("Track Fox II").dataset.characterId);
    await act(async()=>reply(clicked,{},false,"Try again."));
    await act(async()=>button("Nova").focus());
    await act(async()=>panelAction("down"));
    assert.equal(document.activeElement,button("Track Fox II"),"D-pad follows the landscape roster rows");
    assert.equal(button("Track Fox II").getAttribute("aria-pressed"),"true");
    assert.equal(sent.length,previewRequests+2,"controller focus previews without changing the saved character");
    const pressEnter = repeat => document.activeElement.dispatchEvent(
      new window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, code: "Enter", key: "Enter", repeat }));
    await act(async()=>pressEnter(true));
    assert.equal(sent.length,previewRequests+2,"held keys do not confirm");
    await act(async()=>pressEnter(false));
    const keyed = sent.at(-1);
    assert.equal(keyed.character_id, button("Track Fox II").dataset.characterId);
    await act(async()=>reply(keyed,{},false,"Try again."));
    assert.equal(document.querySelector(".roster-preview-tools [role=button]"),null,"the rotation hint does not add a controller stop");
    await act(async()=>panelAction("activate"));
    const rosterSelect=sent.at(-1);
    assert.equal(rosterSelect.action,"character_select");
    assert.equal(rosterSelect.character_id,"registered-player");
    assert.equal(ui.getState().screen,"welcome");
    await act(async()=>reply(rosterSelect,{profile:saved}));
    assert.equal(ui.getState().screen,"main","confirming a character opens the menu even with a shared world available");
    assert.equal(sent.some(request=>request.action==="world_join"),false);
    assert.deepEqual(selectEquippedCharacter(social.getState()),fox);
    const previouslySent = sent.length;
    const exactName = "track FOX ii";
    await act(async () => {
      localStorage.setItem("avenlab-social-profile-v1:unified-test", JSON.stringify({ id: "older-device", token, name: "Older guest" }));
      client.setSocialConnection(socket);
      client.beginSocialSession("unified-test", undefined, true, true, true);
      ui.setState({ screen: "welcome" });
      root.render(createElement(WelcomeScreen, { key: "shared-sign-in" }));
      client.receiveSocialState({ ...view, profile: { ...saved, name: exactName,
        characters: saved.characters.map(slot => ({ ...slot, name: exactName })) } });
    });
    assert.equal(sent.length, previouslySent, "a staged session skips old device credentials and a second login");
    assert.equal(button("Sign in"), undefined);
    assert.match(document.querySelector(".welcome-character").textContent, /Track Fox/);
    assert.deepEqual(selectEquippedCharacter(social.getState()), fox);
    {
      const count = sent.length;
      const actor = document.querySelector(".garage-orbit-surface");
      const manage = button("Manage Track Fox II");
      await act(async () => panelAction("right"));
      assert.ok(document.activeElement === manage, "Right focuses the current tile’s Manage action");
      await act(async () => panelAction("activate"));
      await select("Delete character");
      assert.ok(document.activeElement === button("Cancel"), "confirmation starts on the safe action");
      const enterName = async value => {
        const field = document.querySelector('.roster-confirm-field input');
        await act(async () => {
          field.focus();
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(field, value);
          field.dispatchEvent(new Event("input", {bubbles:true}));
        });
      };
      assert.ok(document.querySelector(".roster-confirm-field label").textContent.includes(exactName));
      for (const name of ["Track Fox II", "track fox ii", exactName + " "]) {
        await enterName(name);
        assert.ok(disabled(button("Delete character")));
      }
      await enterName(exactName);
      await pressKey("Enter", "Enter");
      assert.ok(document.activeElement === button("Cancel"), "finishing text entry cannot submit");
      assert.equal(sent.length, count);
      await select("Cancel");
      await act(async () => panelAction("back"));
      assert.ok(document.activeElement === button("Manage Track Fox II"), "Back restores the selected tile’s Manage action");
      await select("Manage Track Fox II");
      await select("Delete character");
      assert.equal(document.querySelector('.roster-confirm-field input').value, "");
      await enterName(exactName);
      await select("Delete character");
      const request = sent.at(-1);
      assert.deepEqual([request.action, request.character_id, request.confirmation_name],
        ["character_delete", saved.characters[0].id, exactName]);
      assert.equal(sent.length, count + 1);
      await act(async () => reply(request, {profile:{...view.profile, progression:{...view.profile.progression, cosmetics_revision:2}}}));
      assert.ok(!button("Manage Track Fox II"), "the deleted slot leaves the roster");
      assert.ok(document.activeElement === button("Create character"), "deleting the final slot focuses Create");
      assert.ok(document.querySelector(".garage-orbit-surface") === actor, "management retains the room interaction surface");
    }
    await act(async () => client.receiveSocialState({...view, profile:{...saved,
      progression:{...saved.progression, cosmetics_revision:3},
      characters:Array.from({length:4},(_,i)=>({...saved.characters[0], id:i===0?saved.active_character_id:"slot"+i}))}}));
    assert.equal(button("Create character"),undefined,"a full registered account has four real slots");
    assert.equal(button("World Editor"), undefined, "a full roster offers character selection only");
    await act(async () => client.receiveSocialState({ ...view, profile: { ...view.profile, id: "new-staging-player" } }));
    assert.equal(document.querySelector('[name="characterName"]'),null);
    assert.equal(button("Enter world"),undefined);
    assert.equal(document.querySelector("[data-character-id]"),null);
    assert.ok(button("Create character"));
    assert.equal(button("World Editor"), undefined, "the empty roster keeps world editing in the main menu");
    await act(async()=>button("Create character").click());
    assert.equal(activeStep(),"Gender");
    assert.equal(document.querySelector('[name="characterName"]'),null);
    await act(async()=>button("Back to character selection").click());
    assert.ok(button("Log out"));
    const headerActions=document.querySelector(".garage-entry-header nav[data-controller-row]");
    assert.equal(headerActions.previousElementSibling?.innerHTML,signInBrand,"the roster uses the same logo and wordmark as sign-in");
    assert.equal(headerActions.previousElementSibling.querySelector("button, [role=button], [tabindex], a"), null);
    assert.deepEqual([...headerActions.querySelectorAll("[role=button]")].map(tab=>tab.getAttribute("aria-label")),["Log out","Profile"]);
    assert.equal(headerActions.querySelector("button"),null);
    assert.equal(button("Profile").getAttribute("aria-pressed"),"false");
    const previousFetch = globalThis.fetch;
    const accountReads = [];
    globalThis.fetch = url => {
      assert.equal(url, "/__alpha/session");
      return new Promise(resolve => accountReads.push(resolve));
    };
    try {
      await act(async () => button("Create character").focus());
      await act(async () => panelAction("up"));
      assert.equal(document.activeElement,button("Log out"));
      await act(async () => panelAction("right"));
      assert.equal(document.activeElement,button("Profile"));
      await act(async () => panelAction("activate"));
      const pendingFeedback = () => document.querySelector('.garage-profile-title [role="status"]');
      assert.match(pendingFeedback().textContent, /Loading account/);
      assert.equal(button("Profile").getAttribute("aria-pressed"), "true");
      await act(async () => document.querySelector('[data-profile-back]').click());
      assert.ok(button("Create character"), "a cold account read cannot delay Back");
      await act(async () => button("Profile").click());
      assert.ok(pendingFeedback());
      assert.equal(accountReads.length, 1, "a second tap reuses the same owner’s pending read");
      await act(async () => accountReads[0](new Response(null, { status: 503 })));
      assert.equal(pendingFeedback(), null);
      await act(async () => button("Retry").click());
      assert.ok(pendingFeedback(), "a failed read can be retried in place");
      await act(async () => accountReads[1](Response.json({ email: "tester@example.net", admin: false, hasMfa: true })));
      assert.equal(pendingFeedback(), null);
      assert.equal(document.querySelector(".garage-entry-header nav"),headerActions);
      const profileBack = document.querySelector(".garage-entry-header [data-profile-back]");
      assert.ok(profileBack, "the Profile screen puts Back in the left header");
      assert.equal(profileBack.getAttribute("aria-label"), "Back");
      assert.ok(profileBack.querySelector("svg"), "the branded tab visibly indicates Back");
      assert.ok(profileBack.querySelector('img[src="/images/logo.svg"]'));
      assert.match(profileBack.textContent, /avensky/i);
      assert.equal(document.querySelectorAll("[data-profile-back]").length, 1);
      assert.equal(button("Profile").getAttribute("aria-pressed"),"true");
      assert.equal(document.querySelectorAll('[aria-label="Log out"]').length,1);
      const settings = document.querySelector('[aria-label="Account settings"]');
      assert.ok(settings);
      assert.match(settings.textContent, /Profile/);
      assert.ok(![...settings.querySelectorAll("button")].some(row=>row.textContent==="Log out"));
      assert.equal(settings.querySelector('input[type="password"]'), null);
      const row = label => [...settings.querySelectorAll("[data-profile-setting]")].find(item => item.textContent.startsWith(label));
      await act(async () => row("Email").click());
      settings.querySelector('input[type="password"]').value = "unsent";
      await act(async () => row("Delete account").click());
      assert.equal(settings.querySelector('input[name="newEmail"]'), null);
      assert.equal(settings.querySelector('input[type="password"]').value, "");
      await act(async () => panelAction("back"));
      assert.equal(settings.querySelector('[aria-expanded="true"]'), null);
      assert.equal(document.activeElement, row("Delete account"));
      await act(async () => panelAction("back"));
      assert.ok(button("Create character"));
      await act(async () => ui.getState().setScreen("welcome", "account"));
      assert.ok(document.querySelector('[aria-label="Account settings"]'));
      assert.equal(accountReads.length, 2, "the same signed-in roster reopens with verified account rows immediately");
      assert.equal(pendingFeedback(), null);
      await act(async () => window.dispatchEvent(new window.Event("focus")));
      assert.equal(accountReads.length, 3, "returning from authenticator setup checks the current account again");
      await act(async () => document.querySelector('[data-profile-back]').click());
      assert.equal(ui.getState().screen, "main");
      await act(async () => ui.getState().setScreen("welcome"));
      // A fresh authenticated entry opens the roster, including after a main-menu return.
      await act(async () => root.render(createElement(WelcomeScreen, { key: "authenticated-roster" })));
      await act(async () => client.receiveSocialState({ ...view, profile: { ...view.profile, id: "second-owner" } }));
      await act(async () => button("Profile").click());
      assert.ok(pendingFeedback(), "an account switch starts with unverified rows");
      await act(async () => accountReads[2](Response.json({ email: "former@owner.test", admin: true, hasMfa: true })));
      assert.ok(pendingFeedback(), "an old response cannot fill the incoming owner’s Profile");
      await act(async () => accountReads[3](Response.json({ email: "second@example.net", admin: false, hasMfa: false })));
      assert.equal(document.querySelector('[data-profile-setting="invite"]').getAttribute("aria-disabled"), "true");
      await act(async () => document.querySelector('[data-profile-back]').click());
    } finally { globalThis.fetch = previousFetch; }
    assert.equal(document.querySelector('button[aria-label="Back"]'), null);
    await act(async () => window.dispatchEvent(new CustomEvent("avenlab:panel-action", { detail: "back" })));
    assert.ok(button("Create character"));
    assert.equal(button("Sign in"), undefined);
    await act(async () => social.setState({ stagingSignIn: false, registeredProfile: true }));
    assert.ok(button("Log out"), "a restored registered profile with no characters can log out");
    assert.equal(button("Sign in"), undefined);
    // The optional module has not arrived. The confirmed empty roster must
    // open immediately with neither an avatar load nor a presentation dependency.
    delete window.avenskyPortalNavigation;
    await act(async () => {
      client.setSocialConnection(socket);
      client.beginSocialSession("local-no-navigation-helper", undefined, true);
      root.render(createElement(WelcomeScreen, { key: "local-no-helper" }));
    });
    const emptyForm = document.querySelector("form.garage-credentials");
    emptyForm.elements.login.value = "lightfoot@example.net";
    emptyForm.elements.password.value = "a staging passphrase for test";
    await act(async () => submit());
    assert(document.head.querySelector('script[src="/images/sign-in-navigation.js"]'), "local helper request is still pending");
    const noHelperLogin = sent.at(-1);
    assert.equal(noHelperLogin.action, "account_login");
    await act(async () => {
      reply(noHelperLogin, { profile_id: view.profile.id, token, account: true });
      client.receiveSocialState(view);
    });
    assert.ok(document.querySelector(".character-roster.garage-entry-incoming"));
    assert.ok(button("Create character"));
    assert.equal(document.querySelector("#garage-entry-handoff"), null);

    const roster = document.querySelector(".character-roster");
    const logoutFrames = [];
    window.avenskyPortalNavigation = { captureLogout() {
      assert.equal(document.querySelector(".character-roster"), roster);
      logoutFrames.push("capture");
      return () => {
        assert.ok(document.querySelector("form.garage-credentials"));
        assert.equal(roster.isConnected, false);
        logoutFrames.push("reveal");
      };
    } };
    await act(async () => button("Log out").click());
    assert.equal(sent.at(-1).action, "account_logout");
    await act(async () => reply(sent.at(-1), {}, false, "Could not log out."));
    assert.deepEqual(logoutFrames, ["capture"]);
    assert.ok(roster.isConnected, "a failed logout keeps the roster usable");
    await act(async () => button("Log out").click());
    await act(async () => social.setState({ registeredProfile: false, view: null }));
    assert.ok(roster.isConnected, "the roster stays visible while the logout response is in flight");
    assert.equal(document.querySelector("form.garage-credentials"), null, "the sign-in form never flashes before its fade");
    await act(async () => reply(sent.at(-1), {}));
    assert.deepEqual(logoutFrames, ["capture", "capture", "reveal"]);
    assert.ok(button("Sign in"));

    // The creator restores focus to the first available replacement for an old saved cut.
    const { CreatorHairstyles } = await vite.ssrLoadModule("/src/game/welcome/CreatorHairstyles.tsx");
    const replacements = [];
    for (const [hair, label] of [["cropped", "Close crop"], ["natural", "Natural"]]) {
      const saved = { ...fox, id: "mara-vega", outfit: "dockwear", appearance: { ...fox.appearance, hair } };
      const before = structuredClone(saved);
      replacements.length = 0;
      await act(async () => root.render(createElement(CreatorHairstyles, {
        key: hair, choice: saved, onChoice: item => replacements.push(item), busy: false,
      })));
      assert.equal(button("Close crop"), undefined);
      assert.equal(button("Natural"), undefined);
      await act(async () => button("Classic Braid").focus());
      assert.equal(document.querySelector(".creator-preview-caption").textContent, label);
      assert.equal(replacements.length, 0, "default focus preserves the legacy style");
      await select("Classic Braid");
      assert.equal(replacements.at(-1).appearance.hair, "Village_Braid_01");
      assert.deepEqual(replacements.at(-1).appearance.hair_palette, saved.appearance.hair_palette);
      assert.deepEqual(saved, before, "browsing and picking leave the source save intact");
    }
  } finally {
    await dispose();
  }
});

test("duplicate staging tab offers a manual account switch without signing out the active tab", async t => {
  const { vite, root, dispose } = await mountWelcomeFixture({ staging: true });
  t.after(dispose);
  const sockets = [], requests = [];
  class TabSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    readyState = TabSocket.CONNECTING;
    constructor(url, protocols) { this.url = url; this.protocols = protocols; sockets.push(this); }
    close(code = 1000) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.onclose?.({ code });
    }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, "WebSocket");
  Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: TabSocket });
  t.after(() => Object.defineProperty(globalThis, "WebSocket", previous));
  window.avenskyPortalNavigation = { independentTabGrants: 1, async showSignIn(...args) {
    requests.push(args);
    if (requests.length === 1) throw Error("Portal unavailable");
  } };
  const { WelcomeScreen } = await vite.ssrLoadModule("/src/game/welcome/WelcomeScreen.tsx");
  const transport = await vite.ssrLoadModule("/src/net/rustSocket.ts");
  const { useSocialStore: social } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
  const action = detail => act(async () => window.dispatchEvent(new CustomEvent("avenlab:panel-action", { detail })));
  const button = label => [...document.querySelectorAll('.garage-notices [role="button"]')]
    .find(control => control.textContent.trim() === label);
  await act(async () => root.render(createElement(WelcomeScreen)));
  await act(async () => transport.connectRustServer().close(4002));
  assert.equal(social.getState().entryIssue?.kind, "other-tab");
  assert.ok(document.activeElement === button("Reconnect"));
  assert.ok(button("Use another account"));
  assert.equal(document.querySelectorAll(".garage-entry-brand").length, 1);
  const recovery = document.querySelector('.garage-notices[data-recovery="options"]');
  const brand = document.querySelector(".garage-entry-brand");
  assert.equal(recovery.querySelector("h1").textContent, "Play here?");
  const description = label => document.getElementById(button(label).getAttribute("aria-describedby"))?.textContent;
  assert.match(description("Reconnect"), /pause the other tab/i);
  assert.match(description("Use another account"), /without changing the other tabs/i);
  // Mobile wraps the second choice below the first. Only the visible row changes.
  button("Reconnect").getBoundingClientRect = () => ({ top: 0, height: 48 });
  button("Use another account").getBoundingClientRect = () => ({ top: 56, height: 48 });
  await action("down");
  assert.ok(document.activeElement === button("Use another account"));
  await action("up");
  assert.ok(document.activeElement === button("Reconnect"));
  assert.equal(sockets.length, 1);
  assert.equal(requests.length, 0);
  assert.match(document.querySelector('.garage-notices [role="status"]').textContent, /pause the other tab/i);
  await act(async () => button("Reconnect").click());
  assert.ok(brand.isConnected, "keep the original header through the retry");
  assert.ok(recovery.isConnected && recovery.dataset.recovery === "connecting");
  assert.equal(recovery.querySelector("h1").textContent, "Rejoining");
  assert.match(recovery.querySelector('[role="status"]').textContent, /contacting the game server/i);
  assert.ok(recovery.querySelector('.recovery-signal[aria-hidden="true"]'));
  assert.equal(recovery.querySelector('[role="button"]'), null);
  await action("activate");
  assert.equal(sockets.length, 2);
  assert.equal(sockets[0].protocols, undefined);
  assert.equal(sockets[1].url, "wss://staging.avensky.com/ws/");
  assert.equal(sockets[1].protocols, "avensky-reconnect-v1");
  await act(async () => sockets[1].close(4002));
  assert.deepEqual(requests, [], "the conflicting socket never starts an account change");
  assert.equal(recovery.dataset.recovery, "options");
  assert.equal(recovery.querySelector(".recovery-signal"), null);
  assert.ok(document.activeElement === button("Reconnect"));
  await act(async () => document.activeElement.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  assert.ok(document.activeElement === button("Use another account"));
  await action("left");
  assert.ok(document.activeElement === button("Reconnect"));
  await action("right");
  assert.ok(document.activeElement === button("Use another account"));
  await action("activate");
  assert.equal(requests.length, 1);
  assert.equal(requests[0][0], false);
  assert.match(requests[0][1], /\S/);
  assert.equal(requests[0][2], true);
  assert.ok(document.querySelector('[role="alert"]')?.textContent, "portal failure is visible and retryable");
  await act(async () => button("Use another account").click());
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], requests[0]);
  assert.equal(sockets.length, 2, "opening sign-in never reconnects the losing tab");
  for (const kind of ["server", "session-replaced", "session-expired"]) {
    await act(async () => social.setState({ entryIssue: { kind, message: "Unavailable" } }));
    assert.equal(button("Use another account"), undefined, kind);
  }
});

test("the Avensky icons, authored garage entry and game loading media ship with the frontend", async () => {
  const read=path=>readFile(new URL("../"+path,import.meta.url));
  const { garageBackdrop, GARAGE_MODEL_PATH }=await import("../src/theme/garageEntry.ts");
  const [html, svg, png, ico, garage, flare, loop]=await Promise.all([
    read("index.html"),read("public/images/logo.svg"),read("public/images/logo.png"),
    read("public/favicon.ico"),read("public" + GARAGE_MODEL_PATH),read("public/images/purple-sunflare.webp"),read("public/images/purple-sunflare-loop.mp4"),
  ]);
  assert.match(html.toString(),/<title>Avensky<\/title>/);
  assert.match(html.toString(),/name="description" content="Avensky is a browser-based game engine/);
  assert.match(svg.toString(),/<svg[\s\S]+viewBox="0 0 256 256"/);
  assert.doesNotMatch(svg.toString(),/<(?:rect|image)\b/);
  assert.equal(png.readUInt32BE(16),512);
  assert.equal(png.readUInt32BE(20),512);
  assert.equal(ico.readUInt16LE(2),1);
  assert.deepEqual([0,1,2,3].map(index=>ico[6+16*index]),[16,32,48,64]);
  assert.match(garageBackdrop(), /data-live-garage/);
  assert.doesNotMatch(garageBackdrop(), /picture|img|video|webp/);
  assert.ok(garage.toString("ascii",0,4) === "glTF" || garage.toString("utf8",0,42).startsWith("version https://git-lfs"));
  assert.equal(flare.toString("ascii",8,12),"WEBP");
  assert.ok(flare.length < 15_000);
  assert.equal(loop.toString("ascii",4,8),"ftyp");
  assert.ok(loop.length < 800_000);
  assert.ok(loop.indexOf("moov") < loop.indexOf("mdat"), "the video can start while it downloads");
});
