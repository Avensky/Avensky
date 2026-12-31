import { useRef, useState } from "react";
import { useHubStore } from "../../game/hub/hubStore";
import { deliveryModels } from "../../game/hub/longbed";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { stillSolo } from "./travelSession";
import { useUIStore } from "../../store/menus/uiStore";
import { HUD_STALE_MS } from "../../store/telemetry/vehicleTelemetryStore";
import { useCityChart } from "./cityChartStore";
import { footTravelReady, soloTravelMember, soloTravelVehicle } from "./testTravel";
import { stoppedForReturn } from "./roadReturn";

/** Map and phone share the server-offered pickup. No client coordinates or model choice. */
export function LongbedCall({compact=false}:{compact?:boolean}) {
  const access=useCityChart(s=>s.view?.travel);
  const player=useSocialStore(s=>soloTravelMember(access,s));
  const vehicle=useMotionView(s=>soloTravelVehicle(access,player,s));
  const offered=useHubStore(s=>!!player && s.world===access?.world && s.actors[player]?.summon===true);
  const ready=useHubStore(s=>!!player && s.pending===null && footTravelReady(s.actors[player]));
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const active=useRef(false);
  const button=useRef<HTMLButtonElement>(null);
  if (!access?.foot || !player || !vehicle || !offered || !deliveryModels.has(vehicle)) return null;
  const session={access,player,vehicle,walking:true};
  const canRequest=()=>button.current?.isConnected && stillSolo(session) &&
    useHubStore.getState().actors[player]?.summon===true &&
    stoppedForReturn(useMotionView.getState(),performance.now(),HUD_STALE_MS);
  async function request() {
    if (active.current) return;
    active.current=true; setBusy(true); setError("");
    try {
      const {requestSocial}=await import("../../net/socialClient");
      if (!canRequest()) throw Error("Stop near your arrival point and wait for a clear road.");
      const result=await requestSocial("regional_delivery",{world_id:session.access.world});
      if (result.vehicle!==session.vehicle || result.world_id!==session.access.world ||
          !session.access.sites.some(site=>site.id===result.point)) throw Error("Delivery could not be confirmed.");
      const ui=useUIStore.getState();
      if (ui.overlay==="phone" && useCityChart.getState().view?.travel===session.access &&
          soloTravelMember(session.access,useSocialStore.getState())===session.player) ui.setOverlay(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Delivery unavailable.");
    } finally { active.current=false; setBusy(false); }
  }
  return <div className={compact?"map-longbed":"phone-longbed"}>
    <button type="button" className={compact?"":"phone-app-row"} ref={button} data-summon-vehicle
      onClick={()=>void request()} disabled={!ready||busy}>
      <span><strong>{busy?"Calling…":ready?"Summon vehicle":"Stand still to summon"}</strong>
        <small>{deliveryModels.get(vehicle)} · Longbed tow</small></span>
    </button>
    {error && <span role="alert">{error}</span>}
  </div>;
}
