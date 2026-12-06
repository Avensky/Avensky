import { useEffect, useId, useRef, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { WorldButton } from "../../worldBuilder/components/WorldEditorChrome";
import { moveWorldFocus, useWorldMenuActions } from "../../worldBuilder/state/worldMenuActions";
import { availableFleet, currentStagingMarina } from "./stagingFleet";
import "./stagingFleet.css";

const groups = [
  { motion: "plane", name: "Planes" },
  { motion: "helicopter", name: "Helicopters" },
  { motion: "boat", name: "Boats and ships" },
] as const;

export function StagingFleetPicker() {
  const world = useSocialStore(state => currentStagingMarina(state.view));
  const worldId = world?.id;
  const current = useMotionView(state => state.getMe()?.vehicle_id);
  const fleet = availableFleet();
  const [choice, setChoice] = useState<string>();
  const selected = choice ?? fleet.find(craft => craft.id === current)?.id ?? fleet[0]?.id ?? "";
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
      <label>Craft
        <select ref={selector} value={selected} disabled={busy || !fleet.length}
          onChange={event => { setChoice(event.target.value); setStatus(""); }}>
          {groups.map(group => <optgroup key={group.motion} label={group.name}>
            {fleet.filter(craft => craft.motion === group.motion).map(craft =>
              <option key={craft.id} value={craft.id}>{craft.label}{craft.id === current ? " (current)" : ""}</option>)}
          </optgroup>)}
        </select>
      </label>
      <p>Switching moves you to the runway, helipad, or launch berth.</p>
      <WorldButton onPress={() => void launch()} disabled={busy || !selected || selected === current}>
        {busy ? "Launching…" : "Switch craft"}
      </WorldButton>
      {status && <p role="status">{status}</p>}
    </section>
  </div>;
}
