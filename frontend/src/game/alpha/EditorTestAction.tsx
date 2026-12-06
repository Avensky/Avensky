import { useEffect, useRef, useState } from "react";
import { useSocialStore } from "../../store/social/socialStore";
import { useBuilderStore } from "../../worldBuilder/state/builderStore";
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
import { usePreferencesStore } from "../../store/preferences/index";
import { combatKeyLabel } from "../../store/preferences/keyBindings";

const testGroups: { motion: TestMotion; label: string }[] = [
  { motion: "ground", label: "Road vehicles" }, { motion: "plane", label: "Planes" },
  { motion: "helicopter", label: "Helicopters" }, { motion: "boat", label: "Boats and ships" },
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
  const targets = worlds?.filter(w => w.can_edit && w.map === source?.map_id) ?? [];
  const projectId = useWorldProjectStore(state => state.activeProjectId);
  const savedWorldId = useWorldProjectStore(state => state.activeSavedWorldId);
  const context = `${projectId ?? `map:${source?.map_id ?? ""}`}:${savedWorldId ?? ""}`;
  const [destination, setDestination] = useState<{ context: string; id?: number }>();
  const target = destination?.context === context ? destination.id : savedWorldId ?? undefined;
  const chosen = targets.find(w => w.id === target);
  const liveEditor = inLiveWorld && active?.mode === "editor";
  const currentVehicle = useMotionView(state => state.getMe()?.vehicle_id);
  const [testVehicle, setTestVehicle] = useState<string>();
  const availableVehicles = stagingAssetsEnabled && liveEditor
    ? stagingTestVehicles.filter(vehicle => assetAvailable(vehicle.url)) : [];
  const selectedVehicle = testVehicle ?? stagingTestVehicle(currentVehicle)?.id ?? "";
  const selected = stagingTestVehicle(selectedVehicle);
  const flight = isTestAircraft(selected);
  const testLabel = flight ? "TEST FLIGHT" : "TEST DRIVE";
  const bindings = usePreferencesStore(state => state.bindings);
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const test = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus("");
    const before = useUIStore.getState();
    const current = () => mounted.current && useWorldProjectStore.getState().activeProjectId === projectId &&
      useBuilderStore.getState().doc?.map_id === source?.map_id && useUIStore.getState().screen === before.screen && useUIStore.getState().overlay === before.overlay;
    try {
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
      await applyEditorDraft(chosen?.id, availableVehicles.length ? selectedVehicle : undefined);
      if (!current()) return;
      if (availableVehicles.length && selectedVehicle) useGameStore.setState({ camera: "DEFAULT" });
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
      {liveEditor && targets.length > 0 && <>
        <label>Save destination<select value={chosen?.id ?? ""} disabled={busy} onChange={e =>
          setDestination({ context, id: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">Test session only</option>
          {targets.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select></label>
        {chosen && <button type="button" className="le-button" disabled={busy}
          onClick={async () => {
            if (pending.current) return;
            setBusy(true); pending.current = true;
            try { await loadSavedWorldDraft(chosen.id, chosen.map); if (mounted.current) setStatus("Saved world loaded"); }
            catch (e) { if (mounted.current) setStatus((e as Error).message); }
            finally { if (mounted.current) setBusy(false); pending.current = false; }
          }}>Load saved world</button>}
      </>}
      {availableVehicles.length > 0 && <label>Test vehicle<select value={selectedVehicle} disabled={busy}
        onChange={event => setTestVehicle(event.target.value)}>
        <option value="">Current hero vehicle</option>
        {testGroups.map(({ motion, label }) => <optgroup key={motion} label={label}>
          {availableVehicles.filter(vehicle => vehicle.motion === motion).map(vehicle =>
            <option key={vehicle.id} value={vehicle.id}>{vehicle.label}</option>)}
        </optgroup>)}
      </select></label>}
      {flight && <p className="ww-note">
        {combatKeyLabel(bindings.forward)} throttle · {combatKeyLabel(bindings.left)}/{combatKeyLabel(bindings.right)} steer · {combatKeyLabel(bindings.handbrake)} lift · {combatKeyLabel(bindings.brake)} descend.
        {selected?.motion === "plane" ? " Build speed on the runway before lifting." : " Lift from the pad before moving forward."}
      </p>}
      <button
        type="button"
        className="le-button"
        disabled={busy || !source || !installed.some((map)=>map.id===source.map_id)}
        onClick={() => void test()}
        title="Validate the current draft, rebuild only your isolated editor physics world, and reset your test vehicle."
      >
        {busy
          ? (liveEditor ? "BUILDING PHYSICS…" : "SAVING DRAFT…")
          : liveEditor
            ? `${chosen ? "SAVE WORLD" : "APPLY"} & ${testLabel}`
            : "SET UP TEST DRIVE"}
      </button>
      {status && <span role="status">{status}</span>}
    </div>
  );
}
