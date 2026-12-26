import { legacyHomeFrame, loganSite, sitePlan } from "./loganSite";
import { useEffect, useRef, useState } from "react";
import { useSocialStore } from "../../store/social/socialStore";
import { useBuilderStore } from "../../worldBuilder/state/builderStore";
import { isTerrainPilot } from "../../worldBuilder/document/editorApplyRequest";
import { applyEditorDraft } from "./applyEditorDraft";
import { closeWorldBuilder, finishBuilderEdits, loadSavedWorldDraft } from "../../worldBuilder/state/builderActions";
import { useUIStore } from "../../store/menus/uiStore";
import { useAlphaStore } from "../../store/alpha/alphaStore";
import {
  useSelectionStore,
} from "../../store/selection/selectionStore";
import { useWorldCatalog } from "../../store/selection/worldCatalog";
import { useWorldProjectStore } from "../../worldBuilder/state/worldProjectStore";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { isTestAircraft, stagingTestVehicle, stagingTestVehicles, type TestMotion } from "../../vehicles/stagingTestVehicles";
import { useMotionView } from "../../store/session/networkViews";
import { useGameStore } from "../../store/presentation/gameStore";
import { FlightRunwayFields } from "../../vehicles/FlightRunwayFields";
import { useFlightRunways } from "../../vehicles/useFlightRunways";
import { useLayoutStore } from "../../worldBuilder/state/layoutStore";
import { startFlightPractice } from "../../vehicles/flightPracticeSession";
import { BoatControlHint } from "../../vehicles/BoatControlHint";
import { unpoweredBoatPropulsion } from "../../vehicles/boatPropulsion";
import { StagingFlightHint } from "../../vehicles/StagingFlightHint";
import { assertShoppingMallReady, usesShoppingMall } from "../../worldBuilder/models/shoppingMallCatalog";
import { shoppingMallAvailable, useShoppingMallReady } from "../../worldBuilder/models/shoppingMallArt";

const testGroups: { motion: TestMotion; label: string }[] = [
  { motion: "ground", label: "Road vehicles" }, { motion: "plane", label: "Planes" },
  { motion: "helicopter", label: "Helicopters" }, { motion: "drone", label: "Drones" },
  { motion: "boat", label: "Boats and ships" },
];

/** Explicit apply, not pointer-move uploads. Rust validates/builds a complete
 * replacement before swapping only the editor runtime and resetting its car. */
export function EditorTestAction() {
  const inLiveWorld = useUIStore((s) => s.screen === "sandbox");
  const active = useSocialStore((s) => s.view?.alpha?.active),
    source = useBuilderStore((s) => s.doc),
    installed = useWorldCatalog((s)=>s.maps);
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const worlds = useSocialStore(s => s.view?.worlds);
  const mainWorldId = useSocialStore(s => s.view?.main_world_id);
  const terrainPilot = source && isTerrainPilot(source);
  const targets = terrainPilot ? [] : worlds?.filter(w => w.can_edit && w.map === source?.map_id) ?? [];
  const projectId = useWorldProjectStore(state => state.activeProjectId);
  const savedWorldId = useWorldProjectStore(state => state.activeSavedWorldId);
  const context = `${projectId ?? `map:${source?.map_id ?? ""}`}:${savedWorldId ?? ""}`;
  const [destination, setDestination] = useState<{ context: string; id?: number }>();
  const target = destination?.context === context ? destination.id : savedWorldId ?? undefined;
  const chosen = targets.find(w => w.id === target);
  const editingTown = chosen !== undefined && chosen.id === mainWorldId;
  const loadTownFirst = editingTown && savedWorldId !== chosen.id;
  const liveEditor = inLiveWorld && active?.mode === "editor";
  const currentVehicle = useMotionView(state => state.getMe()?.vehicle_id);
  const [testVehicle, setTestVehicle] = useState<string>();
  const availableVehicles = stagingAssetsEnabled && liveEditor
    ? stagingTestVehicles.filter(vehicle => assetAvailable(vehicle.url)) : [];
  const selectedVehicle = testVehicle ?? stagingTestVehicle(currentVehicle)?.id ?? "";
  const selected = stagingTestVehicle(selectedVehicle);
  const flight = isTestAircraft(selected);
  const layout = useLayoutStore(s => s.doc);
  const hasMall = usesShoppingMall(layout?.objects);
  const mallReady = useShoppingMallReady(hasMall);
  const mallPending = hasMall && !mallReady;
  const runways = useFlightRunways(layout, flight);
  const propulsion = unpoweredBoatPropulsion(selected?.id);
  const testLabel = flight ? "TEST FLIGHT" : propulsion === "sail" ? "TEST SAIL" : propulsion === "paddle" ? "TEST PADDLE" : "TEST DRIVE";
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const test = async (home = false) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus("");
    const before = useUIStore.getState();
    const current = () => mounted.current && useWorldProjectStore.getState().activeProjectId === projectId &&
      useBuilderStore.getState().doc?.map_id === source?.map_id && useUIStore.getState().screen === before.screen && useUIStore.getState().overlay === before.overlay;
    try {
      assertShoppingMallReady(useLayoutStore.getState().doc?.objects ?? [], shoppingMallAvailable());
      if (!liveEditor) {
        const map = useWorldCatalog.getState().maps.findIndex((m) => m.id === source?.map_id);
        if (!await finishBuilderEdits()) {
          if (current()) setStatus(useWorldProjectStore.getState().status);
          return;
        }
        if (!current()) return;
        if (map >= 0) useSelectionStore.setState({ mapIndex: map });
        useAlphaStore.getState().chooseMode("editor");
        useUIStore.getState().setScreen("mode_select");
        return;
      }
      const practice = !home && source ? runways.plan(source.map_id,selectedVehicle) : null;
      const result = home ? await applyEditorDraft(undefined, undefined, undefined, true) : await applyEditorDraft(chosen?.id, availableVehicles.length ? selectedVehicle : undefined, practice?.from);
      if (!current()) return;
      startFlightPractice(practice && typeof result.world_id==="number" ? {...practice,room:result.world_id} : null);
      if (home || (availableVehicles.length && selectedVehicle)) useGameStore.setState({ camera: "DEFAULT" });
      if (await closeWorldBuilder()) {
        const ui = useUIStore.getState();
        if (ui.screen === before.screen && ui.overlay === "pause" && useWorldProjectStore.getState().activeProjectId === projectId) ui.closeOverlay();
      }
    } catch (e) {
      if (current()) setStatus((e as Error).message);
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <div className="le-live-test">
      <p className="le-muted">These controls test your update in an editor session.{import.meta.env.MODE === "staging" && <> Final walking and driving tests use <strong>Garage → Enter World</strong> on staging.</>}</p>
      {terrainPilot && <p>Silver Strand · Test session only. Use the private San Diego–Baja editor as game master. No world save.</p>}
      {liveEditor && targets.length > 0 && <>
        <label>Save destination<select value={chosen?.id ?? ""} disabled={busy} onChange={e =>
          setDestination({ context, id: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">Test session only</option>
          {targets.map(w => <option key={w.id} value={w.id}>{w.name}{w.id === mainWorldId ? " (shared town)" : ""}</option>)}
        </select></label>
        {chosen && <button type="button" className="le-button" disabled={busy}
          onClick={async () => {
            if (pending.current) return;
            setBusy(true); pending.current = true;
            try { await loadSavedWorldDraft(chosen.id, chosen.map); if (mounted.current) setStatus("Saved world loaded"); }
            catch (e) { if (mounted.current) setStatus((e as Error).message); }
            finally { if (mounted.current) setBusy(false); pending.current = false; }
          }}>{editingTown ? "Load shared town" : "Load saved world"}</button>}
        {loadTownFirst && <p>Load the town’s saved layout to edit its districts. Your current draft stays on this device.</p>}
      </>}
      {liveEditor && !chosen && import.meta.env.MODE === "staging" && source?.map_id === "binational_practice" && <>
        <details>
          <summary>Logan Heights · Proposed 1:1 site</summary>
          <p>{loganSite.latitude.toFixed(6)}° N, {Math.abs(loganSite.longitude).toFixed(6)}° W</p>
          <p className="le-muted">X {sitePlan().x.toFixed(2)} m · Z {sitePlan().z.toFixed(2)} m in the incoming survey frame.
            The {loganSite.width.toFixed(2)} × {loganSite.depth.toFixed(2)} m lot faces south.
            Keep {loganSite.driveway.length} m clear for the driveway. Road and foundation height pending.</p>
        </details>
        {legacyHomeFrame() && <>
          <button type="button" className="le-button" disabled={busy || mallPending} onClick={() => void test(true)}>
            PRIVATE PLAYTEST · LOGAN HOME + BRZ
          </button>
          <p className="le-muted">Tests your placed home or the older Barrio Logan approach on the compressed map.
            If seated, wait for terrain and choose Get out. Return to the BRZ and choose Get in. No world save.</p>
        </>}
      </>}
      {availableVehicles.length > 0 && <label>Test vehicle<select value={selectedVehicle} disabled={busy}
        onChange={event => setTestVehicle(event.target.value)}>
        <option value="">Current hero vehicle</option>
        {testGroups.map(({ motion, label }) => <optgroup key={motion} label={label}>
          {availableVehicles.filter(vehicle => vehicle.motion === motion).map(vehicle =>
            <option key={vehicle.id} value={vehicle.id}>{vehicle.label}</option>)}
        </optgroup>)}
      </select></label>}
      <FlightRunwayFields choices={runways} busy={busy}/>
      {propulsion && <BoatControlHint propulsion={propulsion}/>}
      {flight && selected && <StagingFlightHint motion={selected.motion}/>}
      <button
        type="button"
        className="le-button"
        disabled={busy || mallPending || loadTownFirst || !source || !installed.some((map)=>map.id===source.map_id)}
        onClick={() => void test()}
        title="Validate the current draft, rebuild only your isolated editor physics world, and reset your test vehicle."
      >
        {busy
          ? (liveEditor ? "BUILDING PHYSICS…" : "SAVING DRAFT…")
          : liveEditor
            ? `${chosen ? "SAVE WORLD" : "APPLY"} & ${testLabel}`
            : "SET UP TEST DRIVE"}
      </button>
      {mallPending && <span role="status">The shopping mall is not ready to test yet.</span>}
      {status && <span role="status">{status}</span>}
    </div>
  );
}
