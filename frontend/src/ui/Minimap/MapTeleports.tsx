import { useRef, useState } from "react";
import { useHubStore } from "../../game/hub/hubStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { HUD_STALE_MS } from "../../store/telemetry/vehicleTelemetryStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useCityChart } from "./cityChartStore";
import type { DevelopmentPoint } from "./cityChart";
import { stoppedForReturn } from "./roadReturn";
import { soloTravelMember, soloTravelVehicle, travelPins, type TravelSession } from "./testTravel";
import "./mapTeleports.css";

type Props = {
  session: TravelSession;
  centerX: number; centerZ: number; unit: number; width: number; height: number;
  selected: string;
  choose: (site: DevelopmentPoint) => void;
  finish: (name: string) => void;
  close: () => void;
};

function stillSolo({access,player,vehicle}: TravelSession) {
  const current = useCityChart.getState().view;
  const map = useWorldStore.getState().map;
  const hub = useHubStore.getState();
  return current?.travel === access && map?.map_id === "binational_practice" && map.combat_allowed === false &&
    map.combat_world_id === access.world && map.map_revision === current.revision &&
    !(hub.world === access.world && hub.actors[player]) &&
    soloTravelMember(access, useSocialStore.getState()) === player &&
    soloTravelVehicle(access, player, useMotionView.getState()) === vehicle;
}

export function MapTeleports({session,centerX,centerZ,unit,width,height,selected,choose,finish,close}:Props) {
  const [error,setError]=useState("");
  const [moving,setMoving]=useState(false);
  const busy=useRef(false);
  const panel=useRef<HTMLDivElement>(null);
  const {sites,world}=session.access;
  const target=sites.find(s=>s.id===selected);
  const stopped=useMotionView(s=>stoppedForReturn(s,performance.now(),HUD_STALE_MS));
  function select(site:DevelopmentPoint) {
    if(!busy.current) {setError("");choose(site);}
  }
  async function jump() {
    if (!target || busy.current || !stopped || !stillSolo(session)) return;
    busy.current=true;
    setMoving(true);
    setError("");
    try {
      const { requestSocial }=await import("../../net/socialClient");
      if (!panel.current || !stillSolo(session)) return;
      if (!stoppedForReturn(useMotionView.getState(),performance.now(),HUD_STALE_MS))
        throw Error("Wait for a fresh reading at a complete stop.");
      const result=await requestSocial("regional_teleport",{world_id:world,point:target.id});
      if (!panel.current || !stillSolo(session)) return;
      if (result.teleported!==true || result.point!==target.id) throw Error("The server did not confirm the move.");
      finish(target.label);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Test travel unavailable.");
    } finally {
      busy.current=false;
      setMoving(false);
    }
  }
  const pins=travelPins(sites,selected,width,height,centerX,centerZ,unit);
  return <div ref={panel} className="dev-travel" role="group" aria-label="Solo test travel" aria-busy={moving}>
    {pins.map(({site,n,x,y,dx,dy})=>
      <div key={site.id} className="dev-travel-pin" style={{left:x,top:y}}>
        <span style={{width:Math.hypot(dx,dy), transform:"rotate("+Math.atan2(dy,dx)+"rad)"}}/>
        <button type="button" style={{left:dx,top:dy}} disabled={moving} aria-label={"Select "+site.label}
          aria-pressed={target===site} onClick={()=>select(site)}>{n}</button>
      </div>)}
    <div className="dev-travel-box">
      <div><strong>Solo test travel</strong><button type="button" disabled={moving} aria-label="Close test travel" onClick={close}>×</button></div>
      <label><span>{stopped ? "Keep your vehicle · Gas releases the brake" : "Stop your vehicle to travel"}</span>
        <select disabled={moving} value={selected} aria-label="Test destination"
          onChange={e=>{const next=sites.find(s=>s.id===e.target.value);if(next)select(next);}}>
          {sites.map((s,i)=><option key={s.id} value={s.id}>{i+1} · {s.label}</option>)}
        </select>
      </label>
      <button type="button" className="dev-travel-go" disabled={!target || !stopped || moving}
        onClick={()=>void jump()}>{moving?"Moving…":"Travel here"}</button>
      {error && <span role="alert">{error}</span>}
    </div>
  </div>;
}
