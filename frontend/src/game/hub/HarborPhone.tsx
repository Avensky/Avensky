import { LongbedCall } from "../../ui/Minimap/LongbedCall";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ControlGlyph } from "../../components/controller";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import { trapMenuFocus } from "../../components/menus/menuFocus";
import type { MenuTab } from "../../components/menus/TabbedMenu";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import type { MenuAction } from "../../controls/inputRouting";
import { useUIStore } from "../../store/menus/uiStore";
import { useMotionView } from "../../store/session/networkViews";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { regionalRideShareReady } from "../../store/missions/regionalRideShareWorld";
import { useFamilyMessageTab } from "../dialogue/useFamilyMessageTab";
import { createGarageStationNavigation } from "../menus/garageStationNavigation";
import { useDispatchTab } from "./useDispatchTab";
import { useHubStore } from "./hubStore";
import { useRideShareTab } from "./useRideShareTab";
import { useTaxiTab } from "./useTaxiTab";
import { PalmPracticeControls } from "./PalmPractice";
import { TrolleyControl } from "./TrolleyControl";
import { JobsBoard } from "./JobsBoard";
import type { JobsTab } from "./jobsModel";
import { useCareerTrial } from "./careerJobsModel";
import { useTeamRace } from "./teamRaceModel";
import regionalYards from "../../worldBuilder/generation/regionalTowYards.json";
import { Minimap } from "../../ui/Minimap/Minimap";
import "./harborPhone.css";

const apps = {
  travel: { label: "Travel & Recovery", icon: "taxi" },
  jobs: { label: "Jobs", icon: "missions" },
  map: { label: "Map", icon: "map" },
  taxi: { label: "Taxi", icon: "taxi" },
  rideshare: { label: "Ride Share", icon: "vehicles" },
  dispatch: { label: "Dispatch", icon: "headset" },
  missions: { label: "Mission Log", icon: "missions" },
  messages: { label: "Messages", icon: "email" },
} as const satisfies Record<string, { label: string; icon: MenuIconName }>;
type App = keyof typeof apps;

function PhoneClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return <time dateTime={now.toISOString()}>{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>;
}

function AppActions({ tab }: { tab: MenuTab }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const shell = panel.current?.closest<HTMLElement>("[data-phone-shell]");
    if (!panel.current || !shell) return;
    const previous = document.activeElement;
    // A live pickup can replace its own row while the rider is reading.
    if (previous && (previous as HTMLElement).isConnected && shell.contains(previous) &&
        previous !== panel.current && !previous.hasAttribute("disabled")) return;
    const next = panel.current.querySelector<HTMLElement>("button:not(:disabled)");
    (next ?? panel.current).focus({ preventScroll: true });
  }, [tab.rows]);
  return <section className="phone-app-page" ref={panel} aria-label={tab.label} tabIndex={-1}>
    {tab.description && <p className="phone-app-status" role="status">{tab.description}</p>}
    {tab.rows.map(row => <button type="button" key={row.id} data-menu-row={row.id} className="phone-app-row"
      disabled={row.disabled || !row.action} onClick={() => row.action?.(1)}>
      <span><strong>{row.label}</strong>{row.description && <small>{row.description}</small>}</span>
      {row.value && <span className="phone-row-value">{row.value}</span>}
    </button>)}
    {tab.content}
  </section>;
}
function TaxiApp() { return <AppActions tab={useTaxiTab()} />; }
function RideShareApp() { return <AppActions tab={useRideShareTab()} />; }
function DispatchApp() { return <AppActions tab={useDispatchTab()} />; }
function TravelApp({ open }: { open: (app: "taxi" | "rideshare" | "dispatch") => void }) {
  return <section className="phone-app-page" aria-label="Travel and recovery">
    <LongbedCall />
    <PalmPracticeControls />
    <p className="phone-app-status">Arrange a ride, pick up riders, or request roadside assistance. Actual service availability is checked by Dispatch.</p>
    <button type="button" className="phone-app-row" onClick={() => open("taxi")}><span><strong>Call a taxi</strong><small>Pickup, home garage and tow-yard trips where supported</small></span></button>
    <button type="button" className="phone-app-row" onClick={() => open("rideshare")}><span><strong>Drive Ride Share</strong><small>Earn fares by transporting players and NPC groups</small></span></button>
    <button type="button" className="phone-app-row" onClick={() => open("dispatch")}><span><strong>Roadside & towing</strong><small>Rescue requests, player flatbeds and vehicle reclaim</small></span></button>
    <TrolleyControl />
    <h2 className="phone-travel-heading">Regional tow yards · planned</h2>
    <p className="phone-app-status">These seven locations are development plans, not operational pickup destinations. Harbor Tow Yard remains the only current in-game tow-yard service.</p>
    {regionalYards.yards.map(yard =>
      <div key={yard.id} className="phone-yard-row">
        <strong>{yard.name}</strong>
        <small>{yard.services.join(" · ")} · Not available yet</small>
      </div>)}
  </section>;
}
function MessagesApp() {
  const [tab] = useFamilyMessageTab();
  return <AppActions tab={tab ?? { id: "messages", label: "Messages", description: "No messages yet.", rows: [] }} />;
}

/** One foreground input owner for the handset. Full Mission Log keeps its own reader. */
export function HarborPhone() {
  const initial = useUIStore(s => s.phoneApp);
  const [page, setPage] = useState<Exclude<App, "missions"> | "home">(() =>
    initial === "taxi" || initial === "jobs" || initial === "map" ? initial : "home");
  const [fullMap, setFullMap] = useState(false);
  const directMap = page === "map" && initial === "map";
  const selectedApp = useRef<App>(initial === "missions" || initial === "jobs" ? initial : "taxi");
  const [jobField, setJobField] = useState<JobsTab>(() => {
    if (initial !== "jobs") return "hauling";
    const heat = useTeamRace.getState().view?.heat;
    if (heat?.you) return heat.rookie_cup ? "career" : "daily";
    return useCareerTrial.getState().trial ? "career" : "hauling";
  });
  const [fromJobs, setFromJobs] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const pressOwner = useMenuPressOwner(".phone-screen");
  const map = useWorldStore(s => s.map);
  const player = useNetworkStore(s => s.playerId);
  const connected = useNetworkStore(s => s.connected);
  const match = useMotionView(s => !!s.snapshot?.match_state);
  const walking = useHubStore(s => !!s.actors[player]);
  const harbor = map?.map_id === "harbor_loop" && !!map.land_tornado && !match;
  const regional = !match && regionalRideShareReady(map);
  const rideShare = harbor || regional;
  const taxi = harbor && walking;
  const back = useCallback(() => {
    if ((page === "dispatch" || page === "rideshare") && fromJobs) {
      setFromJobs(false);
      setPage("jobs");
      return;
    }
    if (page !== "home" && !directMap && !(page === "jobs" && initial === "jobs")) {
      setFullMap(false);
      setPage("home");
      return;
    }
    useUIStore.getState().backToParentMenu();
    window.requestAnimationFrame(() => {
      if (useUIStore.getState().overlay === null) {
        document.querySelector<HTMLElement>(directMap ? ".native-console-controls button" : initial === "jobs" ? "[data-jobs-launcher]" : "[data-phone-launcher]")
          ?.focus({ preventScroll: true });
      }
    });
  }, [fromJobs, initial, page, directMap]);

  useLayoutEffect(() => {
    if (page === "map") root.current?.querySelector<HTMLButtonElement>(".phone-back")?.focus({ preventScroll: true });
    if (page !== "home") return;
    const tile = root.current?.querySelector<HTMLElement>(`[data-phone-app="${selectedApp.current}"]:not(:disabled)`) ??
      root.current?.querySelector<HTMLElement>("[data-phone-app]:not(:disabled)");
    tile?.focus({ preventScroll: true });
  }, [page]);
  useEffect(() => {
    const grid = createGarageStationNavigation();
    const route = (event: Event) => {
      if (useUIStore.getState().overlay !== "phone" || !root.current) return;
      const action = (event as CustomEvent<MenuAction>).detail;
      // Compact travel views can hide the header and unrelated actions.
      // A disabled dispatch control should yield focus to a visible action.
      const buttons = Array.from(root.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"))
        .filter(button => button.checkVisibility?.() !== false);
      const active = document.activeElement as HTMLElement;
      if (action === "back") back();
      else if (action === "activate" && buttons.includes(active as HTMLButtonElement)) active.click();
      else if (action === "left" || action === "right" || action === "down" || action === "up") {
        if (!buttons.length) return;
        const next = grid.next(buttons, active, action);
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    };
    window.addEventListener("avenlab:panel-action", route);
    return () => window.removeEventListener("avenlab:panel-action", route);
  }, [page, back]);

  function open(app: App) {
    selectedApp.current = app;
    setFromJobs(false);
    if (app === "missions") {
      useUIStore.setState({ phoneApp: "missions" });
      useUIStore.getState().setOverlay("missions");
    } else {
      setPage(app);
    }
  }
  const title = page === "home" ? "Phone" : apps[page].label;
  return <div className="phone-overlay" data-map-size={page === "map" ? fullMap ? "full" : "large" : undefined} {...pressOwner}>
    <div ref={root} className="phone-shell" data-phone-shell role="dialog" aria-modal="true" aria-label="Avensky phone"
      onKeyDown={trapMenuFocus}>
      <header className="phone-header">
        <button type="button" className="phone-back"
          aria-label={directMap || page === "home" || (page === "jobs" && initial === "jobs") ? "Close phone" : fromJobs ? "Back to Jobs" : "Back to phone home"} onClick={back}>
          <MenuIcon name="back" /><ControlGlyph controller="B" keyboard="Esc" />
        </button>
        <h1>{title}</h1>
        {page === "map" ? <button type="button" className="phone-map-size" aria-pressed={fullMap}
          onClick={() => setFullMap(value => !value)}>{fullMap ? "Restore" : "Full screen"}</button> :
          <><span className="phone-network" data-connected={connected}>{connected ? "Online" : "Offline"}</span>
            <PhoneClock /></>}
      </header>
      <div className="phone-screen" key={page}>
        {page === "home" && <div className="phone-app-grid">
          {(Object.keys(apps) as App[]).map(id => {
            const disabled = id === "taxi" ? !taxi : id === "dispatch" ? !harbor :
              id === "rideshare" ? !rideShare : false;
            const why = disabled ? id === "rideshare" && !harbor
              ? "Requires two road-connected yacht clubs" : harbor ? "Available on foot" : "Harbor Loop only" : undefined;
            return <button key={id} type="button" aria-label={apps[id].label} data-phone-app={id}
              disabled={disabled} title={why} onClick={() => open(id)}>
              <span className="phone-app-icon"><MenuIcon name={apps[id].icon} /></span>
              <strong>{apps[id].label}</strong>
              {why && <small>{why}</small>}
            </button>;
          })}
        </div>}
        {page === "travel" && <TravelApp open={open} />}
        {page === "map" && <Minimap forceExpanded phoneMap />}
        {page === "taxi" && (taxi ? <TaxiApp /> : <p className="phone-app-status">Step out on foot in Harbor Loop to call a taxi.</p>)}
        {page === "jobs" && <JobsBoard field={jobField} selectField={setJobField} harbor={harbor}
          dispatch={() => { setFromJobs(true); setPage("dispatch"); }}
          rideShare={() => { setFromJobs(true); setPage("rideshare"); }}/>}
        {page === "rideshare" && (rideShare ? <RideShareApp /> :
          <p className="phone-app-status">Ride Share needs Harbor Loop or two connected regional yacht-club pickup areas.</p>)}
        {page === "dispatch" && (harbor ? <DispatchApp /> : <p className="phone-app-status">Dispatch is available in Harbor Loop.</p>)}
        {page === "messages" && <MessagesApp />}
      </div>
    </div>
  </div>;
}
