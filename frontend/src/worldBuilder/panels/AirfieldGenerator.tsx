import { useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { airfieldAlignment, airfieldDefault, type AirfieldRecipe } from "../generation/airfieldCircuit";
import "./excavationTools.css";

const {path,metres}=airfieldAlignment();
const lap=path.map(([x,,z])=>x+","+z).join(" ");
const bridge=path.filter(p=>p[1]>1).map(([x,,z])=>x+","+z).join(" ");

export function AirfieldPicture({start}:{start?:AirfieldRecipe["start"]}) {
  return <svg viewBox="-347 -168 688 440" width="100%" height="100%" role="img" aria-label="Terminal straight, marina and inlet viaduct">
    <rect x="-347" y="-168" width="688" height="440" fill="#1d5060"/>
    <path fill="#304a42" d="M-347 -168H262V240H-1V68H-37V240H-347Z"/>
    <path d="M-306 -168V230" stroke="#1d303a" strokeWidth="48"/>
    <path d="M-306 -168V230" stroke="#d3deda" strokeWidth="4" strokeDasharray="16 12"/>
    {[-50,-7,36,79].map(z=><path key={z} d={"M262 "+z+"h58"} stroke="#cca675" strokeWidth="6"/>)}
    <path d="M0 -122V0" stroke="#93a8ab" strokeWidth="10"/>
    <path d="M34 -98H178V-66H34Z" fill="#a9c8c7"/>
    <path d="M34 -98H178" stroke="#ffb550" strokeWidth="7"/>
    <path d="M-10 -61H10V0H-10Z" fill="#79d6c6"/>
    <rect x="-27" y="-2" width="54" height="30" rx="14" fill="none" stroke="#79d6c6" strokeWidth="8"/>
    {[-189,-133,-77].map(x=><rect key={x} x={x-23} y="78" width="46" height="44" fill="#899ca2"/>)}
    <polygon points={lap} fill="none" stroke="#18272e" strokeWidth="23"/>
    <polygon points={lap} fill="none" stroke="#e7efe8" strokeWidth="11"/>
    <polyline points={bridge} fill="none" stroke="#6fc9fb" strokeWidth="12"/>
    <path d="M69 -138l25 16-25 16M231 8l13 21 13-21M-111 150l-7 23 23-4" stroke="#ffb550" strokeWidth="8" fill="none"/>
    {start && <>
      <g fill="#dfede9" fontSize="22" fontWeight="600" textAnchor="middle">
        <text x="112" y="-36">Terminal</text>
        <text x="174" y="53">Marina</text>
        <text x="-135" y="54">Hangars</text>
        <text x="-18" y="201">Viaduct</text>
      </g>
      <circle cx={start==="roof"?0:-28} cy={start==="roof"?-42:-122} r="14" stroke="#17242d" strokeWidth="5" fill="#ffbc56"/>
    </>}
  </svg>;
}

export function AirfieldGenerator({create}:{create:(recipe:AirfieldRecipe)=>void}) {
  const [recipe,set]=useState(airfieldDefault);
  const {levels,start}=recipe;
  return <div className="ww-route">
    <div style={{height:"clamp(136px,26vh,220px)"}}><AirfieldPicture start={start}/></div>
    <div role="status" className="ww-route-summary"><strong>{(metres/1000).toFixed(2)} km loop</strong>
      <span>{levels*32} spaces · {4*(levels-1)} m roof</span></div>
    <div className="ww-route-field">Start
      <div className="ww-route-actions">
        <WorldButton selected={start==="roof"} onPress={()=>set({...recipe,start:"roof"})}>Rooftop</WorldButton>
        <WorldButton selected={start==="grid"} onPress={()=>set({...recipe,start:"grid"})}>Starting grid</WorldButton>
      </div>
    </div>
    <div className="ww-route-field">Airport garage
      <div className="ww-route-actions">{([3,5] as const).map(n=>
        <WorldButton key={n} selected={levels===n} onPress={()=>set({...recipe,levels:n})}>{n} levels</WorldButton>)}</div>
    </div>
    <WorldButton className="ww-primary" onPress={()=>create(recipe)}>Create separate project</WorldButton>
    <p className="ww-route-note">{start==="roof"?"Follow the down arrows to street level. Turn right out of the garage toward the gantry.":"Cross the checkered line and follow the terminal to the marina."} The blue section crosses the channel.</p>
  </div>;
}
