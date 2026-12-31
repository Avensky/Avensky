import { stagingAssetsEnabled } from "../assets/runtimeAssets";
import {SurveyMap} from "../ui/Minimap/SurveyMap";
import {TacticalLifecycle,TacticalWheel} from "../ui/Tactical/TacticalWheel";
import {MinimapSessionLifecycle} from "../ui/Minimap/MinimapSessionLifecycle";
import {CtfMissionLifecycle} from "./stats/CtfMissionLifecycle";
import { DispatchLifecycle } from "./hub/DispatchLifecycle";
import { HaulPaymentNotice } from "./hub/HaulPaymentNotice";
import { CareerCourseHud, CareerCourseReceipt } from "./hub/CareerCourseHud";
import {MatchResultsScreen} from "./results/MatchResultsScreen";
import {CtfMatchHUD} from "./stats/CtfMatchHUD";
import {MatchScoreboard} from "./stats/MatchScoreboard";
import {TeamLineup} from "./stats/TeamLineup";
import {HeroAbilities} from "./heroes/HeroAbilities";
import {openHeroGuide} from "../store/hud/heroGuideStore";
import { CombatHUD } from "../combat/CombatHUD";
import { HeroLoadoutSync } from "./heroes/HeroLoadoutSync";
import { useVehicleStudioStore } from "./heroes/vehicleStudioStore";
import { useGarageDrive } from "./preview/garageDriveStore";
import { loadedGarageWorkshop, loadGarageWorkshop } from "./heroes/loadGarageWorkshop";
import { MenuLoadingStatus } from "../components/menus/MenuLoadingStatus";
import type { CharacterChoice } from "./characters/characterCatalog";
import type { CharacterTab } from "./characters/CharacterPage";
import { useCharacterPreviewStore } from "./characters/characterPreviewStore";
import { characterEmoteNeedsGarage } from "./characters/characterPreviewStage";
import { HarborArrival } from "./hub/HarborArrival";
import { TaxiHome } from "./hub/TaxiHome";
import { HubFeedback } from "./hub/HubFeedback";
import { GarageWorldReveal, GarageWorldReadinessDeadline } from "./preview/GarageWorldReveal";
import { FirstFrameReady, WorldEntryReadinessDeadline } from "./modes/tools/FirstFrameReady";
import { captureWorldEntryTarget } from "./modes/tools/worldEntryReadiness";
import { ConstructionControls } from "../vehicles/ConstructionControls";
import { WorldEntryScene } from "./modes/WorldEntryScene";
import { useGarageParking } from "./preview/garageParkingStore";
import { useAlphaFlow } from "./alpha/useAlphaFlow";
import "../theme/theme.css";
import { GarageRoom } from "./preview/GarageMenuFurnishings";
import { FullCanvas } from "../FullCanvas";
import { useUIStore } from "../store";
import { VehiclePreview } from "./preview";
import { MainMenu } from "./menus/MainMenu";
import { ParkingMenu } from "./menus/ParkingMenu";
import { PauseMenu } from "./menus/PauseMenu";
import { StagingFleetPicker } from "./social/StagingFleetPicker";
import { ModeLoadingScreen } from "./ModeLoadingScreen";
import { SandboxSetup } from "./modes/sandbox/SandboxSetup";
import { CockpitPanel } from "../ui/Cockpit/CockpitPanel";
import { installRadioRange } from "../audio/radioRange";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSocialStore } from "../store/social/socialStore";
import { inviteCodeFromUrl } from "./social/invitationLinks";
import { SettingsMenu } from "./menus/SettingsMenu";
import { CareerMenu } from "./menus/CareerMenu";
import { MissionsMenu } from "./menus/MissionsMenu";
import { SessionMenu } from "./menus/SessionMenu";
import { VehicleMenu } from "./menus/VehicleMenu";
import { PerformanceOverlay } from "../performance/PerformanceOverlay";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { ModeSelection } from "./alpha/ModeSelection";
import { QueueScreen } from "./alpha/QueueScreen";
import { calendar, lifeKey } from "./social/harborLives";
import { useHubQuestStore } from "./hub/hubQuestStore";
import { RadioDjCaptions } from "./dialogue/RadioDjCaptions";
import { RadioNowPlaying } from "./dialogue/RadioNowPlaying";
import { RegionalStreamStatus } from "../world/RegionalStreamStatus";
import { GarageDialogueLayer } from "./dialogue/GarageDialogueLayer";

const HarborPhone = lazy(() => import("./hub/HarborPhone").then(module => ({ default: module.HarborPhone })));
const LazyWorkshop = lazy(loadGarageWorkshop);
const HeroSelection = lazy(() => import("./alpha/HeroSelection").then(module => ({ default: module.HeroSelection })));

const StandaloneWorldBuilder = lazy(() => import("../worldBuilder/panels/StandaloneWorldBuilder")
  .then(module => ({ default: module.StandaloneWorldBuilder })));
const WorldBuilderPanel = lazy(() =>
  import("../worldBuilder/panels/WorldBuilderPanel").then((m) => ({
    default: m.WorldBuilderPanel,
  })),
);
const SocialPanel = lazy(() =>
  import("./social/SocialPanel").then((module) => ({
    default: module.SocialPanel,
  })),
);
const DebugMenu = lazy(() => import("../components/debugger/DebugMenu").then(module => ({ default: module.DebugMenu })));
const reviewDrive = import.meta.env.MODE === "staging" && stagingAssetsEnabled &&
  location.origin === "https://staging.avensky.com" && new URLSearchParams(location.search).has("review-drive");
const DriveCapture = lazy(() => import("../reviews/DriveCapture"));
const DriveWebGL = lazy(() => import("../reviews/DriveCapture").then(module => ({ default: module.DriveWebGL })));
const RegionalRoadCamera = lazy(() => import("./modes/RegionalRoadCamera"));
const DrivingOverlay = lazy(() => import("../ui/DrivingHUD").then(module => ({ default: module.DrivingOverlay })));


function GarageWorkshopScene({ entry, onDialogueReady }: { entry: "wardrobe" | "vehicle" | "character" | null; onDialogueReady: (ready: boolean) => void }) {
  const [Workshop] = useState(() => loadedGarageWorkshop() ?? LazyWorkshop);
  const [tab, setTab] = useState<CharacterTab | null>(entry === "wardrobe" ? "appearance" : entry === "character" ? "attributes" : null);
  const [draft, setDraft] = useState<CharacterChoice | null>(null);
  const [roomReady, setRoomReady] = useState(false);
  // Keep the room asleep between edits. Cockpit instruments and the entry
  // sequence still own a live clock, as do character poses and emotes.
  const editingVehicle = useVehicleStudioStore(s => s.activeTab !== null);
  const driving = useGarageDrive(s => s.stage !== "idle" || s.camera === "Dashboard" || s.camera === "Cockpit");
  const stationary = tab === null;
  const camera = useCharacterPreviewStore(s => s.camera);
  const emote = useCharacterPreviewStore(s => s.emote?.id);
  const insideCar = useCharacterPreviewStore(s => s.insideCar);
  useEffect(() => { onDialogueReady(roomReady); return () => onDialogueReady(false); }, [roomReady, onDialogueReady]);
  return <>
    <Workshop onCharacterViewChange={setTab} onCharacterPreviewChange={setDraft} />
    <FullCanvas preview room={stationary ? <GarageRoom mode="workshop" /> : null} paused={stationary && !(editingVehicle && driving)} roomReady={roomReady}>
      <VehiclePreview previewScreen="heroes" stationary={stationary} heroLayout awaitingHero onRoomReadyChange={setRoomReady}
        characterDraft={draft} wardrobeOpen={tab !== null} fittingRoom={tab === "appearance" || tab === "accessories"}
        characterOnly={tab !== null && !characterEmoteNeedsGarage(tab, camera, emote, insideCar)} />
    </FullCanvas>
  </>;
}

export function GameUI() {
  useAlphaFlow();
  useLayoutEffect(installRadioRange, []);
  const hud = useRenderSettingsStore((s) => s.hud);
  const screen = useUIStore((s) => s.screen);
  const overlay = useUIStore((s) => s.overlay);
  const isModeLoading = useUIStore((s) => s.isModeLoading);
  const lifeOwner = useSocialStore(s => s.view?.profile.id);
  const lifeSlot = useSocialStore(s => s.view?.profile.active_character_id);
  const delivery = useHubQuestStore(s => s.view?.stage === "complete" ? s.view.career_id : null);
  useEffect(() => {
    if (lifeOwner && lifeSlot) calendar(lifeKey(lifeOwner, lifeSlot), delivery === lifeSlot);
  }, [lifeOwner, lifeSlot, delivery]);
  const socialReady = useSocialStore((s) => Boolean(s.view));
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = inviteCodeFromUrl(url.href);
    if (!socialReady || !code) return;
    useSocialStore.setState({ entryCode: code });
    url.searchParams.delete("world_invite");
    window.history.replaceState(null, "", url);
    useUIStore.getState().setScreen("social");
  }, [socialReady]);
  const menuPreview = screen === "hero_select" || screen === "mode_select"
    || screen === "sandbox_setup";
  const previewScreen = menuPreview ? screen : null;
  const needsCanvas = previewScreen !== null || screen === "sandbox";
  const heroOwner = useSocialStore(s=>s.view?.profile.id??s.profileOwner??"guest");
  const station = useUIStore(s => s.workshopEntry);
  const [collapsed, setCollapsed] = useState(false);
  const [workshopDialogueReady, setWorkshopDialogueReady] = useState(false);
  const [roomReady, setRoomReady] = useState(false);

  const surface = useRef<HTMLDivElement>(null);
  const garageHandoff = useGarageParking(state => state.committingDeparture) && screen === "sandbox";
  const pendingCamera = useGarageParking(state => state.departureTarget?.roadView ? state.departureTarget : null);
  const [roadCamera, keepCamera] = useState<typeof pendingCamera>(null);
  const overhead = screen === "sandbox" ? pendingCamera ?? roadCamera : null;
  // Once the Garage releases its target, retain the camera only until this sandbox exits.
  if (overhead !== roadCamera) keepCamera(overhead);
  const preparingWorld = screen === "sandbox" && isModeLoading && !garageHandoff;
  const entryTarget = useMemo(() => preparingWorld ? captureWorldEntryTarget() : null, [preparingWorld]);
  const worldCover = !garageHandoff && (screen === "sandbox" || screen === "world_builder") &&
    (isModeLoading || overlay === "team_lineup");
  return (
    <div ref={surface} className="relative game-wrapper" data-garage-handoff={garageHandoff || undefined}
      inert={garageHandoff} aria-busy={garageHandoff || undefined} data-live-world={screen === "sandbox" || undefined} data-world-cover={worldCover || undefined}>
      <HeroLoadoutSync />
      {garageHandoff && <GarageWorldReadinessDeadline />}
      {preparingWorld && <WorldEntryReadinessDeadline target={entryTarget} />}
      <MinimapSessionLifecycle />
      <TacticalLifecycle />
      <CtfMissionLifecycle />
      {screen === "sandbox" && <DispatchLifecycle />}
      {screen === "sandbox" && <HaulPaymentNotice />}
      {screen === "sandbox" && <CareerCourseReceipt />}
      {screen === "sandbox" && hud && !garageHandoff && <RadioDjCaptions />}
      {screen === "sandbox" && hud && !garageHandoff && !overlay && <RadioNowPlaying />}
      {screen === "heroes" && <Suspense fallback={<div className="garage-menu-notice">
        <MenuLoadingStatus>Opening {station === "vehicle" ? "Vehicle" : station === "wardrobe" ? "Wardrobe" : station === "character" ? "Character" : "garage"}…</MenuLoadingStatus>
      </div>}>
        <GarageWorkshopScene key={JSON.stringify([heroOwner,station])} entry={station} onDialogueReady={setWorkshopDialogueReady} />
      </Suspense>}
      {/* Requires Canvas */}
      {overhead && <Suspense fallback={null}><RegionalRoadCamera target={overhead} /></Suspense>}
      {needsCanvas && !overhead && (
        <FullCanvas
          roomReady={roomReady}
          covered={worldCover}
          preview={previewScreen !== null}
        >
          {previewScreen !== null && (
            <VehiclePreview
              onRoomReadyChange={setRoomReady}
              previewScreen={previewScreen}
              heroLayout={previewScreen !== "sandbox_setup"}
              awaitingHero={previewScreen === "hero_select"}
            />
          )}
          {screen === "sandbox" && (
            <WorldEntryScene screen={screen} editorOpen={overlay === "world_builder"} target={entryTarget}>
              {reviewDrive && <Suspense fallback={null}><DriveWebGL /></Suspense>}
              {preparingWorld && <FirstFrameReady target={entryTarget} />}
              {garageHandoff && <GarageWorldReveal surface={surface} />}
            </WorldEntryScene>
          )}
        </FullCanvas>
      )}

      {reviewDrive && screen === "sandbox" && !overlay && !isModeLoading && !garageHandoff &&
        <Suspense fallback={null}><DriveCapture /></Suspense>}
      {screen === "sandbox" && !isModeLoading && !garageHandoff && <HarborArrival />}
      {screen === "sandbox" && <HubFeedback />}
      {screen === "sandbox" && !overlay && <RegionalStreamStatus />}
      {screen === "sandbox" && !overlay && !worldCover && <ConstructionControls />}
      {screen === "sandbox" && !overlay && !worldCover && <CareerCourseHud />}

      {/* UI Overlay */}
      {screen === "sandbox" && !overlay && !overhead && (
        <Suspense fallback={null}><DrivingOverlay hud={hud} /></Suspense>
      )}
      {screen === "sandbox" && <CombatHUD />}
      {screen === "sandbox" && !overlay && hud && <CtfMatchHUD />}

      <Suspense
        fallback={
          <div role="status" className="menu-loading">
            Opening game menu…
          </div>
        }
      >
        {screen === "hero_select" && <HeroSelection />}
        {screen === "mode_select" && <ModeSelection />}
        {screen === "queue" && <QueueScreen />}
        {screen === "sandbox_setup" && (
          <SandboxSetup collapsed={collapsed} setCollapsed={setCollapsed} />
        )}
      </Suspense>
      <MatchScoreboard onAbilities={openHeroGuide} />
      {screen === "sandbox" && <TeamLineup />}
      {overlay === "hero_abilities" && <HeroAbilities />}
      {overlay === "match_results" && <MatchResultsScreen />}
      {/* Menus */}
      {screen === "main" && <MainMenu />}
      {screen === "taxi_home" && <TaxiHome />}
      {screen === "sandbox" && overlay === "pause" && <PauseMenu />}
      {screen === "sandbox" && overlay === "staging_fleet" && <StagingFleetPicker />}
      {screen === "sandbox" && overlay === "parking" && <ParkingMenu />}
      {screen === "sandbox" && overlay === "phone" && <HarborPhone />}
      {overlay === "debug_menu" && (
        <Suspense fallback={null}><DebugMenu /></Suspense>
      )}
      {(overlay === "settings" || (screen === "settings" && !overlay)) && (
        <SettingsMenu />
      )}
      {(overlay === "career" || (screen === "career" && !overlay)) && (
        <CareerMenu />
      )}
      {(overlay === "missions" || (screen === "missions" && !overlay)) && (
        <MissionsMenu />
      )}
      {overlay === "vehicle_select" && <VehicleMenu />}
      {overlay === "leave_game" && <SessionMenu />}
      {(screen === "social" || overlay === "social") && (
        <Suspense
          fallback={
            <div role="status" className="menu-loading">
              Opening worlds and social…
            </div>
          }
        >
          <SocialPanel />
        </Suspense>
      )}
      {screen === "sandbox" && overlay === "survey_map" && <SurveyMap/>}
      {screen === "sandbox" && overlay === "tactical" && !isModeLoading && <TacticalWheel/>}
      {screen === "sandbox" && overlay === "cockpit" && <CockpitPanel />}
      {screen === "world_builder" && <Suspense fallback={null}><StandaloneWorldBuilder /></Suspense>}
      {screen === "sandbox" && overlay === "world_builder" && (
        <Suspense fallback={null}>
          <WorldBuilderPanel />
        </Suspense>
      )}

      {screen === "sandbox" && !overlay && <PerformanceOverlay />}
      {!garageHandoff && <ModeLoadingScreen />}
      <GarageDialogueLayer workshopReady={workshopDialogueReady} />
    </div>
  );
}
