import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ControlGlyph } from "../../components/controller/ControlGlyph";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { GameButton } from "../../components/GameButton";
import { MenuLoadingStatus } from "../../components/menus/MenuLoadingStatus";
import { loadedGarageWorkshop, loadGarageWorkshop } from "../heroes/loadGarageWorkshop";
import type { MenuAction } from "../../controls/inputRouting";
import { useUIStore } from "../../store";
import { registerGarageMenuMarker } from "../preview/garageMenuMarkers";
import { useGarageParking } from "../preview/garageParkingStore";
import { stagingRoadViewRequested } from "../preview/garageBudget";
import { startGarageVehicle, useGarageParkingVehicle } from "../preview/garageParkingVehicle";
import { useGarageReach } from "../preview/garageWalkInput";
import { GarageWalkControls } from "./GarageWalkControls";
import { GarageDriveOverlay } from "./GarageDriveOverlay";
import { GarageOrbitSurface } from "../preview/GarageOrbitSurface";
import { createGarageStationNavigation } from "./garageStationNavigation";
import { GarageEntryHeader } from "../welcome/GarageEntryHeader";
import { MAIN_MENU_ITEMS } from "./menuItems";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { useSocialStore } from "../../store/social/socialStore";
import { physicalGarage } from "../social/openWorld";
import { confirmedResume } from "../preview/worldGarageResume";
import "./garageMainMenu.css";

const GarageEditor = lazy(() => import("../../worldBuilder/garage/GarageEditor"));

function watchGarage(ready: () => void) {
  window.addEventListener("avensky:garage-ready", ready);
  return () => window.removeEventListener("avensky:garage-ready", ready);
}

// Keep marker registration stable while focus, controller hints or status change.
const stationRefs = MAIN_MENU_ITEMS.map(({ id }) => (element: HTMLDivElement | null) => {
  registerGarageMenuMarker(id, element);
});

export function MainMenu() {
  const driving = useGarageParking(state => state.driving);
  const departure = useGarageParking(state => state.departurePhase);
  const committing = useGarageParking(state => state.committingDeparture);
  const editing = useGarageEditor(state => state.page);
  useEffect(() => () => {
    if (useUIStore.getState().screen !== "main") useGarageEditor.setState({ page: null });
  }, []);
  if (departure) return <section className="game-ui garage-drive-hud" aria-label="Leaving the Garage">
    {(departure === "outside" || departure === "arriving") && <div className="garage-drive-status" role="status">Entering the world…</div>}
    {!committing && <div className="garage-drive-actions"><GameButton variant="custom" className="garage-drive-action chamfered-frame"
      aria-label="Cancel departure" onPress={() => useGarageParking.getState().cancelDeparture()}>
      <ControlGlyph controller="B" keyboard="Esc" />Cancel
    </GameButton></div>}
  </section>;
  if (editing) return <Suspense fallback={null}><GarageEditor /></Suspense>;
  return driving ? <GarageDriveOverlay /> : <GarageStations />;
}

function GarageStations() {
  const roadView = useSyncExternalStore(watchGarage, stagingRoadViewRequested, () => false);
  const vehicle = useGarageParkingVehicle();
  const resumedAt = useSocialStore(({ view }) => {
    if (!view?.world_resume || !view.main_world_id || (view.regional_world_id != null && view.regional_world_id !== view.main_world_id)) return null;
    const current = view.worlds?.find(world => world.id === view.main_world_id);
    return confirmedResume(view.world_resume, view.main_world_id, current?.map);
  });

  const shared = useSocialStore(state => Boolean(physicalGarage(state.view)));
  const reach = useGarageReach();
  const onFoot = !shared && !roadView && reach !== undefined;
  const [showStations, setShowStations] = useState(false);
  const roaming = onFoot && !showStations;
  const atCar = roaming && reach === "drive";
  const nearby = roaming && reach ? MAIN_MENU_ITEMS.find(item => item.id === reach) : undefined;
  const drive = useRef<HTMLDivElement>(null);
  const interact = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const walkBlocked = useUIStore(state => !!state.overlay || state.isModeLoading);
  const selectedIndex = useUIStore(state => state.selectedMenuIndexById.main);
  const joining = useUIStore(state => state.mainWorldJoining);
  const error = useUIStore(state => state.mainWorldError);
  const reloadRequired = useUIStore(state => state.mainWorldReloadRequired);
  const root = useRef<HTMLElement>(null);
  const stations = useRef<HTMLElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const touchStart = useRef<{ pointerId: number; selected: number } | null>(null);
  const pendingStation = useRef<{ index: number } | undefined>(undefined);
  const [stationNotice, setStationNotice] = useState<{ index: number }>();
  if (stationNotice && stationNotice.index !== selectedIndex) setStationNotice(undefined);
  const showStationResult = useScreenNotice();
  const selectedStation = MAIN_MENU_ITEMS[selectedIndex];
  useEffect(() => {
    if (roadView || joining || loadedGarageWorkshop()) return;
    // Warm only the shared station code. Each model still needs an explicit selection.
    const warm = () => { void loadGarageWorkshop().catch(() => {}); };
    if (window.requestIdleCallback) {
      const handle = window.requestIdleCallback(warm, { timeout: 1800 });
      return () => window.cancelIdleCallback?.(handle);
    }
    const handle = window.setTimeout(warm, 600);
    return () => window.clearTimeout(handle);
  }, [roadView, joining]);
  useEffect(() => {
    if (selectedStation?.id === "wardrobe" || selectedStation?.id === "vehicle")
      void loadGarageWorkshop().catch(() => {});
    if (pendingStation.current?.index !== selectedIndex) pendingStation.current = undefined;

  }, [selectedStation, selectedIndex]);

  const openStation = useCallback(() => {
    const ui = useUIStore.getState();
    const index = ui.selectedMenuIndexById.main;
    const id = MAIN_MENU_ITEMS[index]?.id;
    if ((id !== "wardrobe" && id !== "vehicle") || loadedGarageWorkshop()) {
      ui.activateActiveMenuSelection();
      return;
    }
    if (pendingStation.current?.index === index) return;
    const request = { index };
    pendingStation.current = request;
    setStationNotice(request);
    const current = () => pendingStation.current === request && root.current?.isConnected &&
      useUIStore.getState().screen === "main" && useUIStore.getState().selectedMenuIndexById.main === index;
    void loadGarageWorkshop().then(() => {
      if (current()) useUIStore.getState().activateActiveMenuSelection();
    }).catch(() => {
      if (current()) {
        setStationNotice(undefined);
        showStationResult(`Couldn’t open ${MAIN_MENU_ITEMS[index].label}. Select it again to retry.`, "alert");
      }
    }).finally(() => { if (pendingStation.current === request) pendingStation.current = undefined; });
  }, [showStationResult]);

  const back = () => useUIStore.getState().setScreen("welcome");
  const continueSelection = useCallback(() => {
    const ui = useUIStore.getState();
    if (ui.mainWorldJoining || ui.overlay || ui.isModeLoading) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && root.current?.querySelector("header")?.contains(focused)) focused.click();
    else if (atCar) drive.current?.click();
    else if (roaming && !nearby) setShowStations(true);
    else {
      if (nearby) ui.setActiveMenuIndex(MAIN_MENU_ITEMS.indexOf(nearby));
      openStation();
    }
  }, [atCar, nearby, roaming, openStation]);

  useEffect(() => {
    const navigation = createGarageStationNavigation();
    const menu = root.current;
    function focusStation() {
      stations.current?.querySelector<HTMLElement>('[data-selected="true"]')?.focus({ preventScroll: true });
    }
    if (roaming) {
      (atCar ? drive : nearby ? interact : picker).current?.focus({ preventScroll: true });
    } else focusStation();
    function route(event: Event) {
      const action = (event as CustomEvent<MenuAction>).detail;
      event.preventDefault();
      if (useUIStore.getState().mainWorldJoining) return;
      const active = document.activeElement as HTMLElement;
      const header = root.current?.querySelector("header");
      if (action === "previous_tab" || action === "next_tab") {
        const tabs = Array.from(header?.querySelectorAll<HTMLElement>('[role="button"]') ?? []);
        const index = tabs.indexOf(active);
        const direction = action === "next_tab" ? 1 : -1;
        const next = index < 0 ? (direction > 0 ? 0 : tabs.length - 1) : (index + direction + tabs.length) % tabs.length;
        tabs[next]?.focus({ preventScroll: true });
      } else if (action === "activate") continueSelection();
      else if (action === "back") {
        if (onFoot && !roaming) setShowStations(false);
        else back();
      }
      else if (stations.current && (action === "left" || action === "right" || action === "up" || action === "down")) {
        if (roaming) setShowStations(true);
        else if (!stations.current.contains(active)) focusStation();
        else {
          const buttons = Array.from(stations.current.querySelectorAll<HTMLElement>('[data-station-anchor] [role="button"]:not([aria-disabled="true"])'));
          const next = navigation.next(buttons, active, action);
          if (next !== active) next?.focus({ preventScroll: true });
        }
      }
    }
    window.addEventListener("avenlab:main-menu-action", route);
    window.addEventListener("resize", navigation.reset);
    menu?.addEventListener("pointerdown", navigation.reset, true);
    return () => {
      window.removeEventListener("avenlab:main-menu-action", route);
      window.removeEventListener("resize", navigation.reset);
      menu?.removeEventListener("pointerdown", navigation.reset, true);
    };
  }, [continueSelection, onFoot, roaming, atCar, nearby]);

  return <main ref={root} className="game-ui menu-surface menu-home main-menu garage-main-menu relative z-30" aria-label="Garage"
    data-on-foot={onFoot || undefined} data-roaming={roaming || undefined} data-beside-car={atCar || undefined}
    onKeyDown={event => { if (event.key === "Tab") event.preventDefault(); }}
    onPointerMove={event => {
      if (event.pointerType !== "mouse" || event.buttons || joining) return;
      // Track the cursor over the whole room: a label passing beneath a parked mouse
      // during a controller camera move must not steal focus.
      if (pointer.current?.x === event.clientX && pointer.current.y === event.clientY) return;
      pointer.current = { x: event.clientX, y: event.clientY };
      if (event.target instanceof HTMLElement) event.target.closest<HTMLElement>(".garage-station-button")?.focus({ preventScroll: true });
    }}>
    <GarageOrbitSurface steering={roaming && !walkBlocked && !joining} />
    {!shared && !roadView && !joining && !walkBlocked && <GarageWalkControls />}
    <GarageEntryHeader showBrand menu={{ busy: joining, onBack: back, onOpen: screen => {
      const ui=useUIStore.getState();
      if(screen==="character")ui.setScreen("heroes","character");
      else if(screen==="profile")ui.setScreen("welcome","account");
      else ui.setScreen(screen);
    } }} />
    <section ref={stations} hidden={roaming} id="garage-stations" className="garage-menu-stations" aria-label="Garage stations">
      <div className="garage-menu-markers">
        {MAIN_MENU_ITEMS.map((item, index) => <div key={item.id} ref={stationRefs[index]}
          className="garage-station-anchor" data-station-anchor={item.id}>
          <GameButton variant="custom" className="garage-station-button" selected={selectedIndex === index}
            aria-label={item.id === "enter_world" && reloadRequired ? "Reload game" : item.label} aria-pressed={selectedIndex === index}
            aria-description={item.id === "world_editor" ? "Arrange your garage or build and test drive a world" :
              item.id === "vehicle" ? "Browse your fleet at the tool chest hologram" : undefined} disabled={joining}
            onPointerDownCapture={event => {
              if (event.pointerType === "touch" || event.pointerType === "pen") {
                touchStart.current = { pointerId: event.pointerId, selected: useUIStore.getState().selectedMenuIndexById.main };
              }
            }}
            onPointerCancel={() => { touchStart.current = null; }}
            onFocusCapture={() => useUIStore.getState().setActiveMenuIndex(index)}
            onPress={event => {
              const ui = useUIStore.getState();
              if (ui.mainWorldJoining) return;
              const pointerEvent = event.nativeEvent;
              const touch = "pointerType" in pointerEvent && (pointerEvent.pointerType === "touch" || pointerEvent.pointerType === "pen");
              const start = touchStart.current;
              const previous = touch && start && "pointerId" in pointerEvent && start.pointerId === pointerEvent.pointerId
                ? start.selected : ui.selectedMenuIndexById.main;
              touchStart.current = null;
              ui.setActiveMenuIndex(index);
              if (!onFoot && touch && previous !== index) event.currentTarget.focus({ preventScroll: true });
              else openStation();
            }}>
            <span className="garage-station-face chamfered-frame">
              <span className="garage-station-title"><MenuIcon name={item.icon} />{item.id === "enter_world" && reloadRequired ? "Reload game" : item.label}</span>
              {onFoot && item.id === "vehicle" && <small className="garage-projection-label">Fleet hologram</small>}
              {item.id === "world_editor" && <small className="garage-station-caption">Garage · World updates</small>}
            </span>
          </GameButton>
        </div>)}
      </div>
    </section>
    {roadView && !joining && !error && stationNotice?.index !== selectedIndex &&
      <p className="garage-menu-notice" role="status">Overhead view · {vehicle.loaner ? "BRZ loaner" : "Subaru BRZ"}</p>}
    {!shared && !roadView && resumedAt && !joining && !error && stationNotice?.index !== selectedIndex &&
      <p className="garage-menu-notice" role="status">Saved checkpoint · {resumedAt.district_id.replaceAll("_", " ")} · {resumedAt.kind}. Your arrival point may differ.</p>}
    <ScreenNotice message={joining ? undefined : error} role="alert" />
    {joining && <p className="garage-menu-notice"><MenuLoadingStatus>Entering the world…</MenuLoadingStatus></p>}
    {stationNotice?.index === selectedIndex && <p className="garage-menu-notice">
      <MenuLoadingStatus>Opening {selectedStation.label}…</MenuLoadingStatus>
    </p>}
    {!shared && (atCar || roadView) && <GameButton ref={drive} variant="custom" className="garage-menu-drive" data-garage-drive-start
      aria-label={vehicle.loaner ? "Drive loaner BRZ" : "Drive " + vehicle.name}
      disabled={joining} onPress={() => {
        if (!stagingRoadViewRequested()) return startGarageVehicle();
        // Without a rendered bay there is no parking physics to reach the door.
        // F, controller X and Drive must use the same admission as Enter World.
        const ui = useUIStore.getState();
        ui.setActiveMenuIndex(MAIN_MENU_ITEMS.findIndex(item => item.id === "enter_world"));
        ui.activateActiveMenuSelection();
      }}>
      {atCar ? <ControlGlyph controller="A"/> : <ControlGlyph controller="X" keyboard="F" />}
      {atCar ? <span>Drive <strong>{vehicle.name}</strong></span> : vehicle.loaner ? "Drive loaner BRZ" : "Drive"}
    </GameButton>}
    {onFoot && <GameButton ref={picker} variant="custom" className="garage-open-stations" aria-controls="garage-stations"
      aria-expanded={showStations} disabled={joining} onPress={() => setShowStations(open => !open)}>
      {showStations ? <ControlGlyph controller="B" /> : reach ?
        <ControlGlyph controller="D-PAD" keyboard="↑" /> : <ControlGlyph controller="A"/>}
      {showStations ? "Close stations" : "Stations"}
    </GameButton>}
    {!shared && (!roaming || nearby) && <GameButton ref={interact} variant="custom" className="garage-menu-continue"
      aria-label={nearby ? undefined : "Continue"} disabled={joining} onPress={continueSelection}>
      <ControlGlyph controller="A" />
      {nearby ? <><MenuIcon name={nearby.icon}/>{nearby.id === "vehicle" ? "Open fleet hologram" : nearby.label}</> : "Continue"}
    </GameButton>}
  </main>;
}
