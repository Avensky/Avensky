import { useEffect } from "react";
import { useUIStore } from "../../store/menus/uiStore";
import { pollDispatch, resetDispatch } from "../../store/missions/dispatchStore";
import { rideShareWorld } from "../../store/missions/regionalRideShareWorld";
import { useConnectionView, useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";

/** Keep accepted work and the requesting driver's truck visible with the phone closed. */
export function DispatchLifecycle() {
  const installed = useWorldStore(s => rideShareWorld(s.map) ? s.map?.map_revision ?? null : null);
  const ready = useMotionView(s => !!s.snapshot && !s.snapshot.match_state && s.connected);
  const room = useConnectionView(s => s.room_id);
  const player = useConnectionView(s => s.playerId);
  const career = useSocialStore(s => s.view?.profile.active_character_id ?? s.view?.profile.id);
  const loading = useUIStore(s => s.isModeLoading);
  useEffect(() => {
    if (installed === null || !ready || !player || room == null || loading) return;
    const refresh = () => pollDispatch(true);
    const off = useUIStore.subscribe((next, last) => {
      if ((next.overlay === "missions" || next.overlay === "phone") && last.overlay !== next.overlay) refresh();
    });
    refresh();
    const timer = window.setInterval(() => pollDispatch(), 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      off();
      resetDispatch();
    };
  }, [installed, ready, room, player, career, loading]);
  return null;
}
