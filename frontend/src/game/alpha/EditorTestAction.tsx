import { useRef, useState } from "react";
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
  const pending = useRef(false);
  const test = async () => {
    if (pending.current) return;
    if (!liveEditor) {
      const map = useWorldCatalog.getState().maps.findIndex((m) => m.id === source?.map_id);
      if (!finishBuilderEdits()) {
        setStatus(useWorldProjectStore.getState().status);
        return;
      }
      if (map >= 0) useSelectionStore.setState({ mapIndex: map });
      useAlphaStore.getState().chooseMode("editor");
      useUIStore.getState().setScreen("mode_select");
      return;
    }
    pending.current = true;
    setBusy(true);
    setStatus("");
    try {
      await applyEditorDraft(chosen?.id);
      if (useWorldProjectStore.getState().activeProjectId !== projectId ||
          useBuilderStore.getState().doc?.map_id !== source?.map_id) return;
      if (closeWorldBuilder()) useUIStore.getState().closeOverlay();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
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
            try { await loadSavedWorldDraft(chosen.id, chosen.map); setStatus("Saved world loaded"); }
            catch (e) { setStatus((e as Error).message); }
            finally { setBusy(false); pending.current = false; }
          }}>Load saved world</button>}
      </>}
      <button
        type="button"
        className="le-button"
        disabled={busy || !source || !installed.some((map)=>map.id===source.map_id)}
        onClick={() => void test()}
        title="Validate the current draft, rebuild only your isolated editor physics world, and reset your test vehicle."
      >
        {busy
          ? "BUILDING PHYSICS…"
          : liveEditor
            ? (chosen ? "SAVE WORLD & TEST DRIVE" : "APPLY & TEST DRIVE")
            : "SET UP TEST DRIVE"}
      </button>
      {status && <span role="status">{status}</span>}
    </div>
  );
}
