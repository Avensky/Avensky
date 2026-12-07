import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { WorldButton } from "../../worldBuilder/components/WorldEditorChrome";
import { moveWorldFocus, useWorldMenuActions } from "../../worldBuilder/state/worldMenuActions";
import { availableFleet, availableMarinaPreviews, currentStagingMarina } from "./stagingFleet";
import { KayakBoarding } from "./KayakBoarding";
import { isTestAircraft } from "../../vehicles/stagingTestVehicles";
import { BoatControlHint } from "../../vehicles/BoatControlHint";
import { unpoweredBoatPropulsion } from "../../vehicles/boatPropulsion";
import { StagingFlightHint } from "../../vehicles/StagingFlightHint";
import "./stagingFleet.css";

const MarinaBoatPreview = lazy(() => import("./MarinaBoatPreview"));

const groups = [
  { motion: "plane", name: "Planes" },
  { motion: "helicopter", name: "Helicopters" },
  { motion: "drone", name: "Drones" },
  { motion: "boat", name: "Boats and ships" },
  { motion: "ground", name: "Ground vehicles" },
] as const;

export function StagingFleetPicker() {
  const world = useSocialStore(state => currentStagingMarina(state.view));
  const worldId = world?.id;
  const current = useMotionView(state => state.getMe()?.vehicle_id);
  const fleet = availableFleet();
  const previews = availableMarinaPreviews();
  const [choice, setChoice] = useState<string>();
  const selected = choice ?? fleet.find(craft => craft.id === current)?.id ?? fleet[0]?.id ?? "";
  const vehicle = fleet.find(craft => craft.id === selected);
  const propulsion = unpoweredBoatPropulsion(selected);
  const preview = previews.find(boat => boat.id === selected);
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
  const launch = async () => {
    if (!world || pending.current || selected === current || !fleet.some(craft => craft.id === selected)) return;
    pending.current = true;
    setBusy(true);
    setStatus("");
    useInputStore.getState().releaseControls();
    const stillHere = () => useUIStore.getState().overlay === "staging_fleet" &&
      currentStagingMarina(useSocialStore.getState().view)?.id === world.id;
    try {
      await requestSocial("staging_fleet_select", { world_id: world.id, vehicle: selected });
      if (stillHere()) {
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
          {groups.map(group => <optgroup key={group.motion} label={group.name}>
            {fleet.filter(craft => craft.motion === group.motion).map(craft =>
              <option key={craft.id} value={craft.id}>{craft.label}{craft.id === current ? " (current)" : ""}</option>)}
          </optgroup>)}
        </select>
      </label>
      {vehicle && (isTestAircraft(vehicle) ? <StagingFlightHint motion={vehicle.motion}/>
        : propulsion ? <BoatControlHint propulsion={propulsion}/> : <p>{vehicle.motion === "boat" ? "Launch from a marina berth." : "Start in the marina vehicle parking area."}</p>)}
      {preview && <Suspense fallback={<p role="status">Loading boat preview…</p>}>
        <MarinaBoatPreview key={preview.id} boat={preview} />
      </Suspense>}
      <WorldButton onPress={() => void launch()} disabled={busy || !vehicle || selected === current}>
        {busy ? "Launching…" : "Switch vehicle"}
      </WorldButton>
      <KayakBoarding menu />
      {status && <p role="status">{status}</p>}
    </section>
  </div>;
}
