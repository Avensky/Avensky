import { useRef, useState } from "react";
import { useCityChart } from "./cityChartStore";
import type { DevelopmentPoint } from "./cityChart";
import "./mapTeleports.css";

type Props = {
  sites: DevelopmentPoint[];
  roomKey: string;
  centerX: number; centerZ: number; unit: number;
  selected: string;
  choose: (site: DevelopmentPoint) => void;
  finish: (name: string) => void;
  close: () => void;
};

export function MapTeleports({sites,roomKey,centerX,centerZ,unit,selected,choose,finish,close}:Props) {
  const [error,setError]=useState("");
  const [moving,setMoving]=useState(false);
  const busy=useRef(false);
  const target=sites.find(s=>s.id===selected);
  function select(site:DevelopmentPoint) {
    if(!busy.current) {setError("");choose(site);}
  }
  async function jump() {
    if (!target || busy.current) return;
    const current=useCityChart.getState().view;
    if (!current || current.key!==roomKey || current.teleports!==sites) return;
    busy.current=true;
    setMoving(true);
    setError("");
    try {
      const { requestSocial }=await import("../../net/socialClient");
      if (useCityChart.getState().view!==current) return;
      const result=await requestSocial("regional_teleport",{world_id:current.world,point:target.id});
      if (useCityChart.getState().view!==current) return;
      if (result.teleported!==true || result.point!==target.id) throw Error("The server did not confirm the move.");
      finish(target.label);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Teleport unavailable.");
    } finally {
      busy.current=false;
      setMoving(false);
    }
  }
  return <div className="dev-travel" role="group" aria-label="Palm Avenue development teleports">
    {sites.map((site,i)=>{
      const left=(site.x-centerX)/unit, top=(site.z-centerZ)/unit;
      // Opposite leader directions keep the two adjacent lanes selectable.
      const dx=i===0 || i===3 || i===4 || i===6 ? (i===6 ? -64 : -27) : 27;
      return <div key={site.id} className="dev-travel-pin" style={{left:"calc(50% + "+left+"px)",top:"calc(50% + "+top+"px)"}}>
        <span style={{left:Math.min(0,dx), width:Math.abs(dx)}}/>
        <button type="button" style={{left:dx}} disabled={moving} aria-label={"Select "+site.label}
          aria-pressed={target===site} onClick={()=>select(site)}>{i+1}</button>
      </div>;
    })}
    <div className="dev-travel-box">
      <div><strong>I-5 · Palm Avenue</strong><button type="button" disabled={moving} aria-label="Close teleports" onClick={close}>×</button></div>
      <label><span>Stop first · Gas releases the hold</span>
        <select disabled={moving} value={selected} aria-label="Teleport point"
          onChange={e=>{const next=sites.find(s=>s.id===e.target.value);if(next)select(next);}}>
          {sites.map((s,i)=><option key={s.id} value={s.id}>{i+1} · {s.label}</option>)}
        </select>
      </label>
      <button type="button" className="dev-travel-go" disabled={!target || moving} onClick={()=>void jump()}>{moving?"Moving BRZ…":"Teleport here"}</button>
      {error && <span role="alert">{error}</span>}
    </div>
  </div>;
}
