import { useRef, useState } from "react";
import { useHubStore } from "../hub/hubStore";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { GameButton } from "../../components/GameButton";
import { crewedKayak, nearbyKayakHelm } from "./kayakSeat";
import { currentStagingMarina } from "./stagingFleet";
import "./kayakBoarding.css";

export function KayakBoarding({ menu = false }: { menu?: boolean }) {
  const world = useSocialStore(state => currentStagingMarina(state.view)?.id);
  const overlay = useUIStore(state => state.overlay);
  const local = useMotionView(state => state.playerId);
  const actors = useHubStore(state => state.world === world ? state.actors : undefined);
  const crewHelm = useMotionView(state => crewedKayak(state.snapshot?.entities ?? [], local)?.id);
  const nearby = useMotionView(state => world != null && state.room_id === world && !crewHelm
    ? nearbyKayakHelm(state.snapshot?.entities ?? [], local, actors) : undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  if (world == null || (!menu && overlay !== null) || (!crewHelm && !nearby)) return null;
  const changeSeat = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    useInputStore.getState().releaseControls();
    try {
      await requestSocial(crewHelm ? "staging_kayak_leave" : "staging_kayak_board",
        crewHelm ? { world_id: world } : { world_id: world, helm: nearby });
      if (menu && useUIStore.getState().overlay === "staging_fleet") useUIStore.getState().closeOverlay();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return <div className={menu ? "kayak-seat-menu" : "kayak-seat-prompt"} data-driving-controls>
    <GameButton variant="custom" pressFeedback className="ww-button chamfered-frame" onPress={() => void changeSeat()} disabled={busy}>
      {crewHelm ? "Return to your vehicle" : "Board kayak bow seat"}
    </GameButton>
    {error && <p role="status">{error}</p>}
  </div>;
}
