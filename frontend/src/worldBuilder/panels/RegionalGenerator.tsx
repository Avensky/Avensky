import { useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { V3 } from "../document/layoutDocument";
import { airfieldAlignment } from "../generation/airfieldCircuit";
import { alpineAlignment } from "../generation/alpineAlignment";
import { downtownPlan } from "../generation/downtownRoads";
import { airportZ, ridgeX, ridgeZ, type RegionalStart } from "../generation/regionalDrive";
import { exchangeFile, useExchangeBlock } from "../scene/exchangeFile";
import { useEditorPreferences } from "../state/editorPreferences";
import "./excavationTools.css";

const courses={
  downtown:downtownPlan().sections.flatMap(s=>s.path),
  airfield:airfieldAlignment().path.map(([x,y,z]):V3=>[-x,y,airportZ-z]),
  alpine:alpineAlignment(41).map(([x,y,z]):V3=>[x+ridgeX,y,z+ridgeZ]),
};
const starts=[["downtown","Downtown",0,-122],["airfield","Airfield",0,airportZ+122],["alpine","Alpine",ridgeX,62]] as const;
export function RegionalPicture({start}:{start?:RegionalStart}) {
  return <svg viewBox="-1110 -1080 1730 2070" width="100%" height="100%" role="img" aria-label="Regional Drive with three connecting roads and a shoreline trail">
    <rect x="-1110" y="-1080" width="1730" height="2070" fill="#18303b"/>
    <path d="M-1050 -130H-560V930H-1050Z" fill="#385a4b"/>
    <path d="M-300 -1020H380V-560H-300Z" fill="#2f5661"/>
    <path d="M-270 -200H280V360H-270Z" fill="#435767"/>
    <path d="M-680 62H-216M0 -122V-638M-668 62V-206A420 420 0 0 1 -248 -626H0" fill="none" strokeWidth="36" stroke="#ffbb53"/>
    <path d="M0 -470H414A112 112 0 0 1 414 -246H0" fill="none" strokeWidth="21" stroke="#e7bc8c" strokeDasharray="38 20"/>
    <path d="M-160 -414H-28V-294H-160Z" fill="#5cdccc"/>
    {starts.map(([key,label,x,z])=><g key={key}>
      <polygon points={courses[key].map(([u,,v])=>u+","+v).join(" ")} fill="none" stroke="#ecf1ec" strokeWidth="29" strokeLinejoin="round"/>
      {start && <text x={key==="alpine"?-795:0} y={key==="alpine"?393:key==="airfield"?-756:130}
        transform={key==="alpine"?"rotate(-90 -795 393)":undefined}
        textAnchor="middle" fill="#fff" fontSize="70" fontWeight="700">{label}</text>}
      {key===start && <circle cx={x} cy={z} r="52" stroke="#17232f" strokeWidth="14" fill="#ffbb53"/>}
    </g>)}
  </svg>;
}

export function RegionalGenerator({create}:{create:(start:RegionalStart)=>void}) {
  const [start,set]=useState<RegionalStart>("downtown");
  const [status,message]=useState(""),[busy,checking]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const {model,walls}=useExchangeBlock();
  const low=useEditorPreferences(s=>s.detail==="low");
  async function choose(file:File) {
    checking(true);message("");
    try {useExchangeBlock.setState({model:await exchangeFile(file)});}
    catch(e){message(e instanceof Error?e.message:"Could not open this block.");}
    finally{checking(false);}
  }
  return <div className="ww-route">
    <div style={{height:"clamp(148px,29vh,254px)"}}><RegionalPicture start={start}/></div>
    <div className="ww-route-summary"><strong>7.14 km tour</strong><span>3 garages · 192 bays</span></div>
    <div className="ww-route-field">Start
      <div className="ww-route-actions">{starts.map(([key,label])=>
        <WorldButton key={key} selected={key===start} onPress={()=>set(key)}>{label}</WorldButton>)}</div>
    </div>
    <div className="ww-route-field">Exchange Avenue · optional
      <input hidden ref={input} type="file" accept=".glb" aria-label="Local Exchange Avenue model" onChange={e=>{
        const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void choose(file);
      }}/>
      <WorldButton disabled={busy} onPress={()=>input.current?.click()}>{busy?"Checking model…":model?"Change block":"Load local GLB"}</WorldButton>
      {model && <div className="ww-route-actions">
        <WorldButton selected={walls} onPress={()=>useExchangeBlock.setState({walls:!walls})}>Inset walls</WorldButton>
        <WorldButton onPress={()=>{useExchangeBlock.setState({model:null});message("");}}>Remove model</WorldButton>
      </div>}
      <span role="status">{status || (model?model.edition+" · This tab only":"Use the prepared Exchange Drive or Studio GLB. Files stay in this tab.")}</span>
      {model && low && <WorldButton onPress={()=>useEditorPreferences.getState().setDetail("auto")}>Enable model detail</WorldButton>}
    </div>
    <WorldButton className="ww-primary" disabled={busy} onPress={()=>create(start)}>Create separate project</WorldButton>
    <p className="ww-route-note">Gold roads link the districts. The dotted coastal loop includes dirt and sand trails. The teal block is on the Airfield approach. After a refresh, load your file again here to restore local detail.</p>
  </div>;
}
