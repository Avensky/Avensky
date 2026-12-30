import { fleetSuspension } from "../../net/rideSetup";
import { fleetBottleSelection } from "../heroes/cabinLayout";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { WorldButton } from "../../worldBuilder/components/WorldEditorChrome";
import { moveWorldFocus, useWorldMenuActions } from "../../worldBuilder/state/worldMenuActions";
import { availableFleet, availableMarinaPreviews, currentFleetWorld, showFleetChoice } from "./stagingFleet";
import { useWorldStore } from "../../store/world/worldStore";
import { canOpenVehicleSelection } from "../../store/alpha/matchHeroChange";
import { FlightRunwayFields } from "../../vehicles/FlightRunwayFields";
import { useFlightRunways } from "../../vehicles/useFlightRunways";
import { startFlightPractice } from "../../vehicles/flightPracticeSession";
import { KayakBoarding } from "./KayakBoarding";
import { FleetPortrait } from "../heroes/FleetProfile";
import { roadMetadata, isTestAircraft } from "../../vehicles/stagingTestVehicles";
import { BoatControlHint } from "../../vehicles/BoatControlHint";
import { unpoweredBoatPropulsion } from "../../vehicles/boatPropulsion";
import { StagingFlightHint } from "../../vehicles/StagingFlightHint";
import "./stagingFleet.css";

const MarinaBoatPreview = lazy(() => import("./MarinaBoatPreview"));

const siteMachines=new Set(["stage-forklift","stage-zbl-excavator","stage-tatra-815"]);
const groups = [
  { motion: "plane", name: "Planes" },
  { motion: "helicopter", name: "Helicopters" },
  { motion: "drone", name: "Drones" },
  { motion: "boat", name: "Boats and ships" },
  { motion: "ground", name: "Ground vehicles" },
] as const;

export function StagingFleetPicker() {
  const world = useSocialStore(state => currentFleetWorld(state.view));
  const worldId = world?.id;
  const current = useMotionView(state => state.getMe()?.vehicle_id);
  const regional = Boolean(world?.regional_flight);
  const fleet = availableFleet().filter(craft => showFleetChoice(craft.id)).filter(craft=>!regional || (craft.motion==="ground" && !siteMachines.has(craft.id)) || isTestAircraft(craft) || craft.id==="stage-harbor-rib");
  const map = useWorldStore(s=>s.map);
  const [choice, setChoice] = useState<string>();
  const selected = fleet.find(craft => craft.id === choice)?.id ?? fleet.find(craft => craft.id === current)?.id ?? fleet[0]?.id ?? "";
  const vehicle = fleet.find(craft => craft.id === selected);
  const boat = regional && selected==="stage-harbor-rib";
  const berth = boat && map?.map_id===world?.map && map?.authored_layout?.objects.find(o=>
    o.id==="regional-public-marina-berth" && o.piece==="naval-berth" && !o.solid);
  const runways = useFlightRunways(map?.authored_layout,regional && isTestAircraft(vehicle) && map?.map_id===world?.map);
  const propulsion = unpoweredBoatPropulsion(selected);
  const preview = world?.staging_marina ? availableMarinaPreviews().find(boat => boat.id === selected) : undefined;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const pending = useRef(false);
  const root = useRef<HTMLElement>(null);
  const selector = useRef<HTMLSelectElement>(null);
  const title = useId();

  useEffect(() => {
    if (worldId) selector.current?.focus({ preventScroll: true });
    else if (useUIStore.getState().overlay === "staging_fleet") useUIStore.getState().closeOverlay();
  }, [worldId]);

  const back = () => { if (!pending.current) useUIStore.getState().backToParentMenu(); };
  const route = useWorldMenuActions(root, action => {
    if (action === "back") back();
    else if (!pending.current) moveWorldFocus(root.current, action);
  });
  const flight=regional && isTestAircraft(vehicle);
  const practice = world && flight ? runways.plan(world.map,selected) : null;
  const launchDisabled = flight ? !practice : selected===current || (boat && !berth);
  const launch = async () => {
    if (!world || pending.current || launchDisabled || !fleet.some(craft => craft.id === selected)) return;
    pending.current = true;
    setBusy(true);
    setStatus("");
    useInputStore.getState().releaseControls();
    const stillHere = () => useUIStore.getState().overlay === "staging_fleet" &&
      currentFleetWorld(useSocialStore.getState().view)?.id === world.id;
    try {
      await requestSocial("staging_fleet_select", { world_id: world.id, vehicle: selected, ...fleetBottleSelection(selected), ...fleetSuspension(selected), ...(practice?{runway_id:practice.from}:{}) });
      if (stillHere()) {
        startFlightPractice(practice ? {...practice,room:world.id} : null);
        useGameStore.setState({ camera: "DEFAULT" });
        useUIStore.getState().closeOverlay();
      }
    } catch (error) {
      if (stillHere()) setStatus((error as Error).message);
    } finally {
      pending.current = false;
      if (stillHere()) setBusy(false);
    }
  };

  if (!world) return null;
  return <div className="game-ui menu-surface staging-fleet-screen">
    <section ref={root} role="dialog" aria-modal="true" aria-labelledby={title} onKeyDown={route}
      className="staging-fleet-panel pause-menu-glass menu-panel-frame" aria-busy={busy}>
      <header><h2 id={title}>Fleet</h2><WorldButton onPress={back} disabled={busy}>Back</WorldButton></header>
      <label>Vehicle
        <select ref={selector} value={selected} disabled={busy || !fleet.length}
          onChange={event => { setChoice(event.target.value); setStatus(""); }}>
          {groups.filter(group=>fleet.some(c=>c.motion===group.motion)).map(group => <optgroup key={group.motion} label={group.name}>
            {fleet.filter(craft => craft.motion === group.motion).sort((a,b)=>a.label.localeCompare(b.label,"en",{numeric:true})).map(craft =>
              <option key={craft.id} value={craft.id}>{craft.label}{craft.id === current ? " (current)" : ""}</option>)}
          </optgroup>)}
        </select>
      </label>
      {vehicle && roadMetadata.has(vehicle.id) && <div style={{width:"min(180px, 30vh)",margin:"auto"}}><FleetPortrait craft={vehicle}/></div>}
      <FlightRunwayFields choices={runways} busy={busy}/>
      {vehicle && (isTestAircraft(vehicle) ? <StagingFlightHint motion={vehicle.motion}/>
        : propulsion ? <BoatControlHint propulsion={propulsion}/>
        : <p>{boat ? "Cast off from the Shelter Island marina." : vehicle.motion === "boat" ? "Launch from a marina berth." : regional ? "Start on a clear road in San Diego–Baja." : "Start in the marina vehicle parking area."}</p>)}
      {preview && <Suspense fallback={<p role="status">Loading boat preview…</p>}>
        <MarinaBoatPreview key={preview.id} boat={preview} />
      </Suspense>}
      <WorldButton onPress={() => void launch()} disabled={busy || !vehicle || launchDisabled}>
        {busy ? "Launching…" : boat ? "Launch Harbor RIB" : flight ? "Start practice flight" : "Switch vehicle"}
      </WorldButton>
      {regional && canOpenVehicleSelection() && <WorldButton disabled={busy}
        onPress={()=>{if(canOpenVehicleSelection()) useUIStore.setState({overlay:"vehicle_select"});}}>Choose a road vehicle</WorldButton>}
      {world.staging_marina && <KayakBoarding menu/>}
      {status && <p role="status">{status}</p>}
    </section>
  </div>;
}
