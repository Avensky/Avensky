import { useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { downtownDefault, type DowntownRecipe } from "../generation/downtownCircuit";
import { downtownLots } from "../generation/downtownBlocks";
import { downtownPlan } from "../generation/downtownRoads";
import "./excavationTools.css";

const {sections,streets,arcade,metres}=downtownPlan();
const lap=sections.flatMap(s=>s.path).map(([x,,z])=>x+","+z).join(" ");
const promenade=arcade.map(([x,,z])=>x+","+z).join(" ");
const palette=["#bb8468","#749aae","#d09f78","#77b3a9"];

export function DowntownPicture({seed=downtownDefault.seed,start}:Partial<Pick<DowntownRecipe,"seed"|"start">>) {
  return <svg viewBox="-284 -190 662 552" width="100%" height="100%" role="img" aria-label="Civic Center, Exchange tunnel and Market bends">
    <rect x="-284" y="-190" width="662" height="552" fill="#1b303a"/>
    {downtownLots(seed).map(l=><rect key={l.id} x={l.x-l.width/2} y={l.z-l.depth/2}
      width={l.width} height={l.depth} fill={palette[l.style]} opacity={.5+l.height/120}/>)}
    <path d="M-46 175H46V244H-46Z" fill="#46755c"/>
    <path d="M-8 194H8V222H-8Z" fill="#6cc4e2"/>
    <g stroke="#87999d" strokeWidth="10" fill="none" strokeLinecap="square">
      {streets.map(([[x,z],[u,v]],i)=><line key={i} x1={x} y1={z} x2={u} y2={v}/>)}
      <polyline points={promenade}/>
      <path d="M0 -122V0"/>
    </g>
    <rect x="-28" y="-2" width="56" height="30" rx="14" fill="none" stroke="#72c6bf" strokeWidth="8"/>
    <rect x="-12" y="-61" width="24" height="56" fill="#72c6bf"/>
    <polygon points={lap} fill="none" stroke="#eaf0e6" strokeWidth="11"/>
    <path d="M216 38V134" stroke="#1b303a" strokeWidth="15"/>
    <path d="M202 62H230M202 110H230" stroke="#87999d" strokeWidth="10"/>
    <path d="M216 38V134" stroke="#ffbc56" strokeWidth="10" strokeDasharray="12 9"/>
    <path d="M44 -136l20 14-20 14M-162 280l-20 14 20 14" stroke="#ffbc56" strokeWidth="8" fill="none"/>
    {start && <>
      <g fontSize="24" textAnchor="middle" fill="#f3f4e7" stroke="#152531" strokeWidth="6" paintOrder="stroke" fontWeight="600">
        <text x="0" y="-74">Civic Center</text>
        <text x="270" y="93">Tunnel</text>
        <text x="0" y="294">Market</text>
      </g>
      <circle cx={start==="grid"?-30:-2} cy={start==="grid"?-122:-42} r="14" stroke="#162831" strokeWidth="5" fill="#ffbc56"/>
    </>}
  </svg>;
}

export function DowntownGenerator({create}:{create:(recipe:DowntownRecipe)=>void}) {
  const [recipe,set]=useState(downtownDefault);
  const {below,start,seed}=recipe;
  return <div className="ww-route">
    <div style={{height:"clamp(136px,26vh,220px)"}}><DowntownPicture start={start} seed={seed}/></div>
    <div role="status" className="ww-route-summary"><strong>{(metres/1000).toFixed(2)} km loop</strong>
      <span>{32*(below+1)} spaces · Mix {seed}</span></div>
    <div className="ww-route-field">Start
      <div className="ww-route-actions">
        <WorldButton selected={start==="garage"} onPress={()=>set({...recipe,start:"garage"})}>Basement</WorldButton>
        <WorldButton selected={start==="grid"} onPress={()=>set({...recipe,start:"grid"})}>Starting grid</WorldButton>
      </div>
    </div>
    <div className="ww-route-field">Civic Center parking
      <div className="ww-route-actions">{([1,2] as const).map(n=>
        <WorldButton key={n} selected={below===n} onPress={()=>set({...recipe,below:n})}>{n===1?"B1":"B1 + B2"}</WorldButton>)}</div>
    </div>
    <div className="ww-route-field">Neighborhoods
      <div className="ww-route-actions">
        <WorldButton onPress={()=>set({...recipe,seed:(seed-1)>>>0})}>Previous mix</WorldButton>
        <WorldButton onPress={()=>set({...recipe,seed:(seed+1)>>>0})}>Next mix</WorldButton>
      </div>
    </div>
    <WorldButton className="ww-primary" onPress={()=>create(recipe)}>Create separate project</WorldButton>
    <p className="ww-route-note">{start==="garage"?"Follow the up arrows to street level and turn right at the exit.":"Cross the checkered line and take the right bend."} The dashed section runs under two streets. Changing the mix keeps all roads fixed.</p>
  </div>;
}
