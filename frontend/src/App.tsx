import { prepareStagingTabLease } from "./net/stagingTab";
import { returnToStagingSignIn } from "./net/stagingAccount";
import { lazy, Suspense, useEffect, useState } from "react";
import { addEffect } from "@react-three/fiber";
import { Keyboard } from "./controls/Keyboard";
import { GameController } from "./controls/GameController";
import { useMobilePortrait } from "./controls/useMobilePortrait";
import { releaseWeaponSource } from "./combat/turretControls";
import { connectRustServer, publishSnapshotForRender } from "./net/rustSocket";
import { startInputSender, stopInputSender } from "./net/inputSender";
import { useInputStore } from "./store/input/inputStore";
import "./App.css";
import { OnScreenKeyboard } from "./components/text/OnScreenKeyboard";
import { useUIStore } from "./store/menus/uiStore";
import { useGarageParking } from "./game/preview/garageParkingStore";
import { GarageMenuBackdrop } from "./game/welcome/GarageMenuBackdrop";
import { RosterGaragePreview, type GarageCharacterSelection } from "./game/preview/RosterGaragePreview";
import { useLocalCharacter } from "./game/characters/deviceCharacter";
import { canUseDeviceCharacter, selectMainGarageCharacter, useSocialStore } from "./store/social/socialStore";
import { WelcomeScreen } from "./game/welcome/WelcomeScreen";
import { SceneAmbience } from "./audio/SceneAmbience";
import { useAppTheme } from "./theme";

const GameUI = lazy(() => import("./game/GameUI").then(module => ({ default: module.GameUI })));

export default function App() {
  const mobilePortrait = useMobilePortrait();
  const screen = useUIStore(state => state.screen);
  const worldEditorOpen = useUIStore(state => state.screen === "world_builder" || state.overlay === "world_builder");
  const welcome = screen === "welcome";
  const homeVisit = screen === "taxi_home";
  const phoneOpen = useUIStore(s => s.overlay === "phone" || (s.overlay === "missions" && s.missionLogParent === "phone"));
  const portraitPhoneEntry = useUIStore(s => s.screen === "sandbox" && s.overlay === null && !s.isModeLoading);
  const holdingGarage = useGarageParking(state => state.committingDeparture) && screen === "sandbox";
  const [welcomeCharacter, setWelcomeCharacter] = useState<GarageCharacterSelection | null>();
  const equipped = useSocialStore(state => screen === "main" || homeVisit || holdingGarage ||
    (welcome && state.view && !state.entryIssue && (state.stagingSignIn || state.registeredProfile))
    ? selectMainGarageCharacter(state) : null);
  const deviceGarage = useSocialStore(canUseDeviceCharacter);
  const localCharacter = useLocalCharacter(deviceGarage && (screen === "main" || homeVisit || holdingGarage));
  const garageChoice = equipped ?? localCharacter;
  // A returning roster can keep the equipped rig until it publishes its own selection.
  const garageCharacter: GarageCharacterSelection | null = welcome && welcomeCharacter !== undefined
    ? welcomeCharacter : garageChoice ? { choice: garageChoice, mode: welcome ? "roster" : "main" } : null;
  const showGarageBackdrop = useUIStore(state =>
    state.isModeLoading || state.overlay === "team_lineup" || (state.screen !== "sandbox" && state.screen !== "world_builder"));
  const rotate = mobilePortrait && !phoneOpen && !welcome && screen !== "main" && !homeVisit && screen !== "heroes" && !worldEditorOpen && !holdingGarage;
  useAppTheme();

  useEffect(() => {
    if (rotate || holdingGarage) {
      useInputStore.getState().releaseControls();
      releaseWeaponSource("pointer");
    }
  }, [rotate, holdingGarage]);

  useEffect(() => useUIStore.subscribe((next, previous) => {
    if (previous.screen === "sandbox" && next.screen !== "sandbox" && useGarageParking.getState().committingDeparture)
      useGarageParking.getState().completeDeparture();
  }), []);

  // The shared backdrop adopts the startup room before this cover is removed.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      document.getElementById("startup-screen")?.remove(),
    );
    return () => cancelAnimationFrame(frame);
  }, []);

  // Connect to Rust server on mount
  useEffect(() => {
    let current = true;
    void prepareStagingTabLease().then(ready => {
      if (!current) return;
      if (ready) connectRustServer();
      else void returnToStagingSignIn(false, "other-tab").catch(() => {
        // Fail closed. Do not start a socket with another tab's grant.
      });
    });
    return () => { current = false; };
  }, []);

  // Fiber often queues its next paint before a movement packet arrives.
  // Publish that packet before camera, vehicle and instrument frame reads.
  useEffect(() => {
    if (screen === "sandbox") return addEffect(publishSnapshotForRender);
  }, [screen]);

  // Onboarding needs the social socket, but has no driving input to send.
  useEffect(() => {
    if (welcome) return;
    startInputSender(60);
    return () => {
      stopInputSender();
    };
  }, [welcome]);

  return (
    <div className="canvas-container">
      <SceneAmbience />
      <div className="game-viewport" inert={rotate}>
        <GarageMenuBackdrop visible={holdingGarage || showGarageBackdrop} hold={holdingGarage}
          previewCareer={welcome ? welcomeCharacter?.careerId ?? null : undefined} />
        {homeVisit ? <RosterGaragePreview mode="roster" choice={garageChoice ?? undefined} homeVisit />
          : (garageCharacter || screen === "main" || holdingGarage) && <RosterGaragePreview {...(garageCharacter ?? { mode: "main" })} />}
        {welcome ? <WelcomeScreen onGarageCharacter={setWelcomeCharacter} /> : <Suspense fallback={null}><GameUI /></Suspense>}
        {!rotate && <OnScreenKeyboard />}
      </div>
      {rotate ? (
        <div className="mobile-rotate-screen" role="status">
          <svg width="64" height="64" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="7" y="19" width="34" height="21" rx="3" />
            <path d="M30 7a15 15 0 0 0-19 6m0-7v7h7m18 14v5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h1>Rotate to play</h1>
          <p>Turn your device sideways for the widescreen view.</p>
          {portraitPhoneEntry && <button type="button" className="portrait-phone-entry" data-phone-launcher
            onClick={() => useUIStore.getState().setOverlay("phone")}>Open phone</button>}
        </div>
      ) : !holdingGarage && <><Keyboard /><GameController /></>}
    </div>
  );
}

