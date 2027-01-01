import { useState } from "react";
import { buildStrandCorridor } from "../../worldBuilder/roads/strandCorridor.ts";
import palm from "../../worldBuilder/roads/palmGridTrace.json" with {type:"json"};
import coronado from "../../worldBuilder/roads/coronadoTrace.json" with {type:"json"};
import opposite from "../../worldBuilder/roads/strandTrace.json" with {type:"json"};
import StrandLanes from "./StrandLanes";
import "./strandNorthCheck.css";

// Review the same path as the editor and native drive. No room, camera,
// player or installation is needed for this north-up plan.
const {sections,lengthM}=buildStrandCorridor();
const path=sections.flatMap((s,i)=>s.guide.slice(i?1:0));
let distance=0;
const marks=path.map(([x,y,z],i)=>{
  const [u,,v]=path[Math.max(0,i-1)];
  distance+=Math.hypot(x-u,z-v);
  return {x,y,z,d:distance};
});
const stops=[
  {name:"Palm at 9th",m:0},
  {name:"Rainbow",m:marks.find(p=>p.z<=14355)!.d},
  {name:"Coronado Cays",m:marks.find(p=>p.z<=10100)!.d},
  {name:"Coronado",m:sections[4].startM},
  {name:"Orange Ave",m:lengthM},
];
const km=(m:number)=>(m/1000).toFixed(2);
const profile=marks.map(p=>(p.d*300/lengthM).toFixed(1)+","+(44-p.y*7).toFixed(1)).join(" ");
const trace=marks.map(p=>p.x.toFixed(1)+","+p.z.toFixed(1)).join(" ");
const roads=[opposite,coronado.orange,palm.street9,palm.palmBeach,palm.palmWest,palm.imperialBeachWest,
  palm.donaxEast,palm.calla,palm["10th St"],palm.street11,palm["12th St"],palm.street13];
const context=roads.map(r=>r.map(p=>p.join(",")).join(" "));
function at(m:number) {
  const i=marks.findIndex(p=>p.d>=m);
  return marks[i<0?marks.length-1:i];
}

export default function StrandNorthCheck() {
  const [m,move]=useState(0);
  const [zoom,toggle]=useState(false);
  const [lanes,inspect]=useState(false);
  const point=at(m), next=stops.find(s=>s.m>m+1), back=[...stops].reverse().find(s=>s.m<m-1);
  const section=[...sections].reverse().find(s=>s.startM<=m)!;
  const scale=zoom ? .56 : .029;
  const cx=zoom?point.x:1675,cz=zoom?point.z:9340;
  const px=(x:number)=>160+(x-cx)*scale,py=(z:number)=>184+(z-cz)*scale;
  return <main className="strand-plan" data-strand="local" data-lanes={lanes}>
    <header><div><small>SR 75 &nbsp; / &nbsp; {lanes?"9th to Rainbow":"Northbound"}</small><h1>Silver Strand</h1></div>
      <button aria-pressed={lanes} onClick={()=>inspect(!lanes)}>{lanes?"Route plan":"Inspect lanes"}</button>
      <a href="#reviews" aria-label="Close route">×</a></header>
    {lanes?<StrandLanes rainbow={m===stops[1].m}/>:<>
    <div className="strand-plot">
      <svg viewBox="0 0 320 370" role="img" aria-label="North-up route from Palm at 9th through Coronado Cays to Orange Avenue">
        <g transform={`translate(160 184) scale(${scale}) translate(${-cx} ${-cz})`} fill="none" strokeLinejoin="round">
          {context.map((points,i)=><polyline key={i} points={points} stroke="#526574" strokeWidth={(zoom?3:1.5)/scale}/>)}
          <polyline points={trace} stroke="#08171f" strokeWidth={8/scale}/>
          <polyline points={trace} stroke="#79dfc8" strokeWidth={4/scale} strokeLinecap="round"/>
          <polyline points={trace} stroke="#f3cd85" strokeWidth={4/scale} strokeDasharray={m+" "+(lengthM+1)}/>
        </g>
        {!zoom && stops.map(({name,m},i)=>{
          const p=at(m),left=i<=2;
          return <g key={name} transform={`translate(${px(p.x)} ${py(p.z)})`}>
            <circle r="4" fill="#0e1d24" stroke="#cffcf0" strokeWidth="2"/>
            <text x={left?-14:14} y={i===1?-12:i===0?10:4} textAnchor={left?"end":"start"}>{name}</text>
          </g>;
        })}
        <g transform={`translate(${px(point.x)} ${py(point.z)})`}>
          <circle r="13" fill="#f5cf7d" fillOpacity=".2"/><circle r="6" stroke="#16222b" strokeWidth="2" fill="#ffdd98"/>
        </g>
        <g transform="translate(286 30)"><text textAnchor="middle">N</text><path fill="#cde3eb" d="M0 7L6 24 0 20 -6 24Z"/></g>
        <path stroke="#829eaf" d={zoom?"M20 332v5h56v-5":"M20 332v5h58v-5"} fill="none"/>
        <text x="20" y="354">{zoom?"100 m":"2 km"}</text>
      </svg>
      <button aria-pressed={zoom} onClick={()=>toggle(!zoom)}>{zoom?"Full route":"Zoom in"}</button>
    </div>
    <section aria-label="Route position">
      <div className="strand-meter"><strong>{km(m)} <span>/ {km(lengthM)} km</span></strong>
        <small>{km(lengthM-m)} km left</small></div>
      <h2>{m===0?"9th Street → Orange Avenue":section.name}</h2>
      <div className="strand-elevation">
        <svg viewBox="0 0 300 46" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={"0,46 "+profile+" 300,46"} fill="#24474b"/>
          <polyline points={profile} fill="none" stroke="#7ddfce" strokeWidth="1.4"/>
          {stops.map(s=><path key={s.name} d={`M${s.m*300/lengthM} 0v46`} stroke="#f5ffff44" strokeDasharray="2 3"/>)}
          <path d={`M${m*300/lengthM} 0v46`} stroke="#ffda91" strokeWidth="2"/>
        </svg>
        <input aria-label="Distance from 9th Street" type="range" min="0" max={lengthM} step="any"
          value={m} aria-valuetext={km(m)+" km"} onChange={e=>move(Number(e.target.value))}/>
      </div>
      <div className="strand-meter"><small>Estimated road height</small><b>{point.y.toFixed(1)} m</b></div>
      <nav aria-label="Route stops">
        <button disabled={!back} aria-label="Previous stop" onClick={()=>move(back?.m??0)}>‹</button>
        <button onClick={()=>move(next?.m??0)}>{next?"Next · "+next.name:"Back to 9th"}</button>
        <button disabled={!next} aria-label="Next stop" onClick={()=>move(next?.m??lengthM)}>›</button>
      </nav>
      <small>Route plan · No player session</small>
    </section>
    </>}
  </main>;
}
