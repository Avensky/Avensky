/**
 * Actual Wardrobe UI in the actual shared garage, with one prepared hero.
 * Run the local Vite server with AVENSKY_LOCAL_HUB_PREVIEW=1. Examples:
 * /previews/animation-library.html?tab=emotes&hero=vesper&device=touch
 * /previews/animation-library.html?tab=poses&hero=rook&device=keyboard
 * No account/session bootstrap, sockets, quest state or remote saves are mounted.
 * This is visual/layout evidence, not staging, multiplayer or device performance.
 */
import { Component, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import type { Object3D, WebGLRenderer } from "three";
import { FullCanvas } from "../src/FullCanvas";
import { Keyboard } from "../src/controls/Keyboard";
import { GameController } from "../src/controls/GameController";
import type { MenuInputDevice } from "../src/controls/inputDevice";
import { HeroWorkshop } from "../src/game/heroes/HeroWorkshop";
import { CHARACTERS, type CharacterChoice } from "../src/game/characters/characterCatalog";
import { WARDROBE_TABS, type CharacterTab } from "../src/game/characters/characterTabs";
import { characterEmoteNeedsGarage } from "../src/game/characters/characterPreviewStage";
import { useCharacterPreviewStore } from "../src/game/characters/characterPreviewStore";
import { writeLocalCharacter } from "../src/game/characters/deviceCharacter";
import { mountGarage } from "../src/game/preview/LiveGarage";
import { VehiclePreview } from "../src/game/preview/VehiclePreview";
import { DEFAULT_GARAGE_LAYOUT } from "../src/game/preview/garageServiceLayout";
import { useSocialStore } from "../src/store/social/socialStore";
import { usePersonalGarage } from "../src/store/social/personalGarage";
import { useUIStore } from "../src/store/menus/uiStore";
import { usePreferencesStore } from "../src/store/preferences/preferencesStore";
import { useRenderSettingsStore } from "../src/store/presentation/renderSettingsStore";
import { ThemeController } from "../src/theme/ThemeController";
import "../src/index.css";
import "../src/App.css";

const query = new URLSearchParams(location.search);
const selectedRig = query.get("hero") === "rook" ? "jules-okafor" : "mara-vega";
const character = CHARACTERS.find(item => item.id === selectedRig)!;
const outfit = character.outfits.find(item => item.id === query.get("outfit")) ?? character.outfits[0];
const choice: CharacterChoice = { id: selectedRig, outfit: outfit.id };
const initialTab = WARDROBE_TABS.find(tab => tab.id === query.get("tab"))?.id ?? "emotes";
const input: MenuInputDevice = query.get("device") === "keyboard" ? "keyboard" : query.get("device") === "controller" ? "controller" : "touch";
const host = document.querySelector<HTMLElement>("[data-live-garage]")!;
const page = document.documentElement;

useGLTF.setDecoderPath("/draco/");
useSocialStore.setState({ view: null, profileOwner: null, cachedCosmetics: null, cachedCharacterSlot: null,
  stagingSignIn: false, registeredProfile: false });
writeLocalCharacter(choice);
useUIStore.setState({ screen: "heroes", overlay: null, workshopEntry: "wardrobe", isModeLoading: false });
usePreferencesStore.setState({ inputDevice: input, menuHeaderStyle: "angled", reducedMotion: false,
  characterVoices: false, ambientDialogue: false, menuTextScale: 1 });
useRenderSettingsStore.setState({ dpr: 1, shadows: false });
useCharacterPreviewStore.setState({ automaticEmotes: false, playbackPaused: false, emote: null, camera: "Full body", zoom: 1 });
usePersonalGarage.setState({ owner: null, revision: 0, layout: DEFAULT_GARAGE_LAYOUT,
  savedLayout: DEFAULT_GARAGE_LAYOUT, status: "ready", error: "",
  save: async () => {
    const state = usePersonalGarage.getState();
    usePersonalGarage.setState({ savedLayout: state.layout, status: "ready", revision: state.revision + 1 });
  },
  reload: async () => usePersonalGarage.getState().revert(),
});

const fixture = {
  initialTabChosen: false,
  tab: "appearance" as CharacterTab | null,
  roomReady: false,
  heroReady: false,
  heroCount: 0,
  frames: 0,
  error: "",
  scene: null as Object3D | null,
  renderer: null as WebGLRenderer | null,
};

function selectTab(id: string) {
  const button = document.getElementById(`character-editor-tab-${id}`);
  if (!button || button.matches(":disabled")) return false;
  if (button.getAttribute("aria-selected") !== "true") button.click();
  return true;
}

function snapshot() {
  const editor = document.querySelector(".hero-workshop .character-page--editor");
  const images = [...document.querySelectorAll<HTMLImageElement>(".character-motion-inspector img")].filter(image => {
    const rect = image.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  });
  const garageReady = page.dataset.garageReady === "true" && host.dataset.garageUnavailable === undefined;
  const ready = fixture.initialTabChosen && fixture.roomReady && fixture.heroReady && garageReady && Boolean(editor) && !fixture.error;
  return {
    ready, initialTabChosen: fixture.initialTabChosen, tab: fixture.tab, hero: selectedRig, outfit: choice.outfit,
    garageReady, roomReady: fixture.roomReady, heroReady: fixture.heroReady, heroCount: fixture.heroCount,
    canvasCount: document.querySelectorAll("canvas").length, frames: fixture.frames,
    visibleTileImages: images.length, pendingTileImages: images.filter(image => !image.complete).length,
    failedTileImages: images.filter(image => image.complete && image.naturalWidth === 0).map(image => image.currentSrc || image.src),
    error: fixture.error || (host.dataset.garageUnavailable !== undefined ? "Shared garage unavailable" : ""),
    evidence: "Offline UI fixture; actual shared garage and player renderer; no account, world or physical-device evidence.",
  };
}

function publishReadiness() {
  const state = snapshot();
  page.dataset.animationLibraryReady = String(state.ready);
  page.dataset.animationLibraryTab = fixture.tab ?? "none";
  page.dataset.animationLibraryHero = selectedRig;
  page.dataset.animationLibraryError = state.error;
}

function SceneProbe() {
  const scene = useThree(state => state.scene);
  const renderer = useThree(state => state.gl);
  useFrame(() => {
    fixture.scene = scene; fixture.renderer = renderer; fixture.frames++;
    const heroes: Object3D[] = [];
    scene.traverse(object => {
      if (object.name === "garage-driver" && object.getObjectByName("pelvis")) heroes.push(object);
    });
    fixture.heroCount = heroes.length;
    fixture.heroReady = heroes.length === 1;
    // The flag is published after the actual frame, not merely after React mounts.
    queueMicrotask(publishReadiness);
  }, -90);
  return null;
}

class FixtureBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: "" };
  static getDerivedStateFromError(error: unknown) { return { error: error instanceof Error ? error.message : String(error) }; }
  componentDidCatch(error: Error) { fixture.error = error.message; publishReadiness(); }
  render() {
    return this.state.error ? <pre className="animation-library-fixture-error" role="alert">Offline fixture failed: {this.state.error}</pre> : this.props.children;
  }
}

export function Preview() {
  const [tab, setTab] = useState<CharacterTab | null>("appearance");
  const [draft, setDraft] = useState<CharacterChoice | null>(null);
  const [roomReady, setRoomReady] = useState(false);
  const camera = useCharacterPreviewStore(state => state.camera);
  const emote = useCharacterPreviewStore(state => state.emote?.id);
  const insideCar = useCharacterPreviewStore(state => state.insideCar);
  useEffect(() => { fixture.tab = tab; fixture.roomReady = roomReady; publishReadiness(); }, [tab, roomReady]);
  useEffect(() => {
    const choose = () => {
      if (fixture.initialTabChosen || !selectTab(initialTab)) return;
      if (document.getElementById(`character-editor-tab-${initialTab}`)?.getAttribute("aria-selected") === "true") {
        fixture.initialTabChosen = true;
        observer.disconnect();
        publishReadiness();
      }
    };
    const observer = new MutationObserver(choose);
    observer.observe(document.getElementById("root")!, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
    choose();
    return () => observer.disconnect();
  }, []);
  return <>
    <link rel="stylesheet" href="/images/garage-entry.css" />
    <ThemeController />
    <HeroWorkshop onCharacterViewChange={setTab} onCharacterPreviewChange={setDraft} />
    <FullCanvas preview roomReady={roomReady}>
      <VehiclePreview previewScreen="heroes" heroLayout awaitingHero onRoomReadyChange={setRoomReady}
        characterDraft={draft} wardrobeOpen={tab !== null} fittingRoom={tab === "appearance" || tab === "accessories"}
        characterOnly={tab !== null && !characterEmoteNeedsGarage(tab, camera, emote, insideCar)} />
      <SceneProbe />
    </FullCanvas>
    <Keyboard /><GameController />
    <small className="animation-library-fixture-label">Offline fixture · {selectedRig === "mara-vega" ? "Vesper" : "Rook"} · device saves stay in memory</small>
  </>;
}

const style = document.createElement("style");
style.textContent = `html,body,#root{height:100%;width:100%;margin:0;overflow:hidden}body{background:#080808;font-family:system-ui,sans-serif}
#root{position:fixed;inset:0;background:transparent}.garage-entry-room{position:fixed;inset:0;opacity:1!important}
.animation-library-fixture-label{position:fixed;z-index:100;left:max(8px,env(safe-area-inset-left));bottom:calc(28px + env(safe-area-inset-bottom));max-width:42vw;pointer-events:none;color:#d7c6a4;font-size:9px;line-height:1.3;text-shadow:0 1px 3px #000}
.animation-library-fixture-error{position:fixed;inset:70px 16px;z-index:200;color:#fff;background:#38221f;white-space:pre-wrap;padding:18px}`;
document.head.append(style);
page.dataset.animationLibraryReady = "false";
page.dataset.animationLibraryEvidence = "offline-fixture";
Object.assign(window, { animationLibraryQA: {
  snapshot, selectTab,
  get scene() { return fixture.scene; },
  get renderer() { return fixture.renderer; },
  preview: useCharacterPreviewStore,
  ui: useUIStore,
  freeze: () => useCharacterPreviewStore.setState({ automaticEmotes: false, playbackPaused: true }),
}, animationLibraryPreview: {
  get ready() { return snapshot().ready; },
  sceneMode: "live-garage",
  get errors() { const error = snapshot().error; return error ? [error] : []; },
  snapshot,
} });
mountGarage(host);
createRoot(document.getElementById("root")!).render(<FixtureBoundary><Preview /></FixtureBoundary>);
