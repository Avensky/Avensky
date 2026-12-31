import { useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { buildTrolleyStop, palmAvenuePreset, type TrolleyRecipe } from "../roads/trolleyStop.ts";
import { setback } from "../props/parkBench.ts";
import "./trolleyStop.css";

type Kit = ReturnType<typeof buildTrolleyStop>;
const degrees = 180 / Math.PI;
const poly = (points:number[][]) => points.map(([x,,z])=>x+","+z).join(" ");
const area = (faces:number[][][]) => faces.map(face=>"M"+poly(face)+"Z").join("");
const pose = ({x,z,yaw}:{x:number;z:number;yaw:number}) => "translate("+x+" "+z+") rotate("+(-yaw*degrees)+")";

function StopPlan({kit}:{kit:Kit}) {
  const {tracks,walks,deck,lot,platforms,benches,access}=kit;
  const points = [...tracks,...walks,...deck].flat();
  const x=points.map(p=>p[0]), z=points.map(p=>p[2]);
  const w=Math.max(...x)-Math.min(...x)+10, h=Math.max(...z)-Math.min(...z)+10;
  return <svg role="img" aria-label={kit.recipe.name+" station plan, south up"}
    viewBox={[-Math.max(...x)-5,-Math.max(...z)-5,w,h].join(" ")}>
    <g transform="scale(-1,-1)" strokeLinejoin="round">
      <path fill="#334754" d={area(deck)}/>
      {tracks.map((track,i)=><g key={i} fill="none">
        <polyline points={poly(track)} stroke="#536979" strokeWidth="3.2"/>
        <polyline points={poly(track)} stroke="#d9e1df" strokeWidth="1.6"/>
        <polyline points={poly(track)} stroke="#324959" strokeWidth=".93"/>
      </g>)}
      <path fill="#a1b9ba" d={area(walks)}/>
      {platforms.map((p,i)=><polygon key={i} points={poly(p)} fill="#3e979c" stroke="#93e9e2" strokeWidth=".4"/>)}
      {access && <polyline points={poly(access)} fill="none" stroke="#f2c278" strokeWidth=".43" strokeDasharray="2 1.5"/>}
      {lot && <>
        {lot.vacant.map((p,i)=><rect key={i} transform={pose(p)} x="-1.2" y="-2.5" width="2.4" height="5"
          fill="none" stroke="#90e0cb" strokeWidth=".24"/>)}
        {lot.cars.map((p,i)=><rect key={i} transform={pose(p)} x="-.95" y="-2.13" width="1.9" height="4.26" rx=".56"
          fill={["#d3dfe0","#7798ae","#182636","#92aab4","#dddbcb","#506b87","#a76054"][i%7]}/>)}
        {lot.beds.map((p,i)=><rect key={i} transform={pose(p)} x={-p.w/2} y={-p.d/2} width={p.w} height={p.d}
          rx={p.d/2} fill="#417969" stroke="#99c289" strokeWidth=".32"/>)}
        {lot.arc.map(([x,z],i)=><circle key={i} cx={x} cy={z} r="1.7" fill="#5c9074"/>)}
        {lot.pavilions.map((p,i)=><rect key={i} transform={pose(p)} x="-5.74" y="-2.17" width="11.48" height="4.34"
          rx="1.2" fill="#237383" stroke="#b0fff3" strokeWidth=".42"/>)}
      </>}
      {benches.map(p=><circle key={p.id} cx={p.feet[0]-Math.sin(p.yaw)*setback}
        cy={p.feet[2]-Math.cos(p.yaw)*setback} r=".34" fill="#ffd082"/>)}
    </g>
  </svg>;
}

function download(kit:Kit,recipeOnly:boolean) {
  const file=new Blob([JSON.stringify(recipeOnly?kit.recipe:kit,null,recipeOnly?2:0)+"\n"],{type:"application/json"});
  const link=document.createElement("a");
  link.href=URL.createObjectURL(file);
  link.download=(kit.recipe.name.replace(/[^a-z0-9]+/gi,"-")||"station")+(recipeOnly?"-recipe.json":"-stop.json");
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function TrolleyStopTool() {
  const [active,activate]=useState(false);
  return <details className="ww-trolley" onToggle={e=>{ if(e.currentTarget.open) activate(true); }}>
    <summary>Trolley stops &amp; parking · Palm Avenue v1</summary>
    {active && <StopBuilder/>}
  </details>;
}

export function StopBuilder() {
  const preset=palmAvenuePreset;
  const [parking,setParking]=useState(preset.parking);
  const [fill,setFill]=useState<number|null>(null);
  const [kit,setKit]=useState<Kit|null>(()=>buildTrolleyStop());
  const [error,setError]=useState("");
  function generate(form:HTMLFormElement) {
    const data=new FormData(form);
    const n=(field:string)=>Number(data.get(field));
    try {
      setKit(buildTrolleyStop({name:String(data.get("name")),parking,occupancy:parking==="none"?null:fill,
        origin:[n("x"),n("y"),n("z")],yaw:n("angle")/degrees,seed:n("seed")}));
      setError("");
    } catch(e) { setKit(null); setError(e instanceof Error?e.message:"Invalid station settings."); }
  }
  return <div className="ww-trolley-body">
    <form onSubmit={e=>{e.preventDefault(); generate(e.currentTarget);}} onChange={()=>{setKit(null);setError("");}}>
      <label>Station name<input name="name" required maxLength={48} defaultValue={preset.name}/></label>
      <label>Park &amp; ride<select value={parking} onChange={e=>setParking(e.target.value as TrolleyRecipe["parking"])}>
        <option value="full">Full lot · 230</option><option value="compact">Compact · 113</option>
        <option value="none">Stop only</option>
      </select></label>
      {parking!=="none" && <>
        <label>Use Palm’s parking pattern<input type="checkbox" checked={fill===null}
          onChange={e=>setFill(e.target.checked?null:.88)}/></label>
        {fill!==null && <label>Cars parked · {Math.round(100*fill)}%<input type="range" min="0" max="100"
          value={Math.round(100*fill)} onChange={e=>setFill(e.target.valueAsNumber/100)}/></label>}
      </>}
      <details><summary>Placement &amp; seed</summary>
        <p>Set the track centre at the street crossing in world metres. Zero degrees points north.</p>
        {["x","y","z"].map((name,i)=><label key={name}>{["X","Y · ground","Z"][i]}
          <input name={name} required type="number" step="any" min="-100000" max="100000" defaultValue={preset.origin[i]}/></label>)}
        <label>Rotation · degrees<input name="angle" required type="number" step="any" defaultValue="0"/></label>
        <label>Parking seed<input name="seed" required type="number" min="0" max="4294967295" defaultValue={preset.seed}/></label>
      </details>
      <button className="ww-button ww-primary" type="submit">Generate {parking==="none"?"trolley stop":"stop & parking"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {kit && <>
      <StopPlan kit={kit}/>
      <p role="status"><strong>{kit.recipe.name}</strong> · 2 platforms · {kit.benches.length} seats
        {kit.lot && <> · {kit.lot.cars.length} parked · {kit.lot.vacant.length} open</>}</p>
      <p>South up · gold dots mark seats. Export for road fitting and review before installation.</p>
      <div className="ww-action-row">
        <WorldButton onPress={()=>download(kit,false)}>Export stop</WorldButton>
        <WorldButton onPress={()=>download(kit,true)}>Save recipe</WorldButton>
      </div>
    </>}
  </div>;
}
