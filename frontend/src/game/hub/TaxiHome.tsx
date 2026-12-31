import { useEffect, useRef } from "react";
import { ControllerAction } from "../../components/controller";
import type { MenuAction } from "../../controls/inputRouting";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useConnectionView } from "../../store/session/networkViews";
import { GarageOrbitSurface } from "../preview/GarageOrbitSurface";
import { useHubStore } from "./hubStore";
import { releaseHubMove } from "./hubControls";
import "../menus/garageDriveOverlay.css";

/** Visiting the furnished garage keeps the caller's live Harbor room and walker. */
export function TaxiHome() {
  const action = useRef<HTMLButtonElement>(null);
  const world = useConnectionView(s => s.worldMap);
  const connected = useConnectionView(s => s.connected && s.room_id != null);
  const player = useConnectionView(s => s.playerId);
  const room = useConnectionView(s => s.room_id);
  const walking = useHubStore(s => s.world === room && !!player && !!s.actors[player]);
  const canWalkOutside = connected && world === "harbor_loop" && walking;
  useEffect(() => {
    releaseHubMove();
    useInputStore.getState().releaseControls();
    action.current?.focus({ preventScroll: true });
    const navigate = (event: Event) => {
      const input = (event as CustomEvent<MenuAction>).detail;
      if (input === "activate" || input === "back") action.current?.click();
    };
    window.addEventListener("avenlab:panel-action", navigate);
    return () => window.removeEventListener("avenlab:panel-action", navigate);
  }, []);
  return <section className="game-ui garage-drive-hud" aria-label="Home garage">
    <GarageOrbitSurface />
    <div className="garage-drive-status" role="status">{connected ? "Home garage" : "Harbor disconnected"}</div>
    <div className="garage-drive-actions">
      <ControllerAction ref={action} type="button" button="A" className="garage-drive-action chamfered-frame"
        onClick={() => useUIStore.getState().setScreen(canWalkOutside ? "sandbox" : "main")}>
        {canWalkOutside ? "Walk outside" : "Open garage menu"}
      </ControllerAction>
    </div>
  </section>;
}
