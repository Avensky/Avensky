import { useState } from "react";
import { buildStrandCorridor } from "../../worldBuilder/roads/strandCorridor.ts";
import palm from "../../worldBuilder/roads/palmGridTrace.json" with {type:"json"};
import coronado from "../../worldBuilder/roads/coronadoTrace.json" with {type:"json"};
import opposite from "../../worldBuilder/roads/strandTrace.json" with {type:"json"};
import { rainbowBend, rainbowHighwayStart } from "../../worldBuilder/roads/strandJunctions.ts";
import { strandShoreBounds, strandWaterRings } from "../../worldBuilder/roads/strandShore.ts";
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
// Measure both events on the same curved lane used by the native drive.
function nearestStation(location:number[]) {
  const [x,,z]=location;
  let station=0, nearest=Infinity;
  for (const p of marks) {
    const squared=(p.x-x)**2+(p.z-z)**2;
    if (squared<nearest) { nearest=squared; station=p.d; }
  }
  return station;
}
const rainbowStation=nearestStation(rainbowBend.at(0,0));
const highwayStation=nearestStation(rainbowBend.at(rainbowHighwayStart,0));
const stops=[
  {name:"Palm at 9th",m:0},
  {name:"Rainbow",m:rainbowStation},
  {name:"Highway after Rainbow",m:highwayStation},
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
const {west,north,east,south}=strandShoreBounds;
const water=strandWaterRings.map(ring=>"M"+ring.map(p=>p.join(",")).join("L")+"Z").join("");
const bridge=coronado.bridge.map(p=>p.join(",")).join(" ");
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
  const heading=at(Math.min(lengthM-5,m)), ahead=at(Math.min(lengthM,m+6));
  const bearing=Math.atan2(ahead.x-heading.x,heading.z-ahead.z)*180/Math.PI;
  const scale=zoom ? .56 : .026;
  const cx=zoom?point.x:1340,cz=zoom?point.z:8290;
  const px=(x:number)=>160+(x-cx)*scale,py=(z:number)=>184+(z-cz)*scale;
  return <main className="strand-plan" data-strand="local" data-lanes={lanes}>
    <header><div><small>SR 75 &nbsp; / &nbsp; {lanes?"9th to Rainbow":"Northbound"}</small><h1>Silver Strand</h1></div>
      <button aria-pressed={lanes} onClick={()=>inspect(!lanes)}>{lanes?"Route plan":"Inspect lanes"}</button>
      <a href="#reviews" aria-label="Close route">×</a></header>
    {lanes?<StrandLanes rainbow={m===stops[1].m}/>:<>
    <div className="strand-plot strand-coast">
      <svg viewBox="0 0 320 370" role="img" aria-label="North-up map of Silver Strand, the Pacific coast, San Diego Bay and the Coronado Bridge">
        <g transform={`translate(160 184) scale(${scale}) translate(${-cx} ${-cz})`} fill="none" strokeLinejoin="round">
          <rect x={west} y={north} width={east-west} height={south-north} fill="#353f38"/>
          <path d={water} fill="#173e50" fillRule="evenodd" stroke="#67948f" strokeWidth={.68/scale}/>
          <polyline points={bridge} stroke="#b6c5ce" strokeWidth={2/scale}><title>Coronado Bridge</title></polyline>
          {context.map((points,i)=><polyline key={i} points={points} stroke="#526574" strokeWidth={(zoom?2:1.1)/scale}/>)}
          <polyline points={trace} stroke="#08171f" strokeWidth={6/scale}/>
          <polyline points={trace} stroke="#79dfc8" strokeWidth={3/scale} strokeLinecap="round"/>
          <polyline points={trace} stroke="#f3cd85" strokeWidth={3/scale} strokeDasharray={m+" "+(lengthM+1)}/>
        </g>
        {!zoom && <g className="strand-geography" textAnchor="middle">
          <text x={px(-2900)} y={py(8900)}>Pacific Ocean</text>
          <text x={px(4000)} y={py(7800)}>San Diego Bay</text>
          <text className="strand-bridge-label" x={px(740)} y={py(2080)}>Coronado Bridge</text>
        </g>}
        {!zoom && stops.map(({name,m},i)=>{
          if(m===highwayStation)return null;
          const p=at(m),left=i<=3;
          return <g key={name} transform={`translate(${px(p.x)} ${py(p.z)})`}>
            <circle r="4" fill="#0e1d24" stroke="#cffcf0" strokeWidth="2"/>
            <text x={left?-14:14} y={i===1?-12:i===0?10:4} textAnchor={left?"end":"start"}>{name}</text>
          </g>;
        })}
        <g transform={`translate(${px(point.x)} ${py(point.z)})`}>
          <circle r="12" fill="#f5cf7d" fillOpacity=".22"/>
          <path d="M0 -8L5.5 6 0 3.5 -5.5 6Z" transform={"rotate("+bearing+")"} fill="#ffdf9d" stroke="#10202c" strokeWidth="1.3"/>
        </g>
        <g transform="translate(286 30)"><text textAnchor="middle">N</text><path fill="#cde3eb" d="M0 7L6 24 0 20 -6 24Z"/></g>
        <path stroke="#829eaf" d={zoom?"M20 332v5h56v-5":"M20 332v5h52v-5"} fill="none"/>
        <text x="20" y="354">{zoom?"100 m":"2 km"}</text>
      </svg>
      <button aria-pressed={zoom} onClick={()=>toggle(!zoom)}>{zoom?"Full route":"Zoom in"}</button>
    </div>
    <section aria-label="Route position">
      <div className="strand-meter"><strong>{km(m)} <span>/ {km(lengthM)} km</span></strong>
        <small>{km(lengthM-m)} km left</small></div>
      <h2>{m===0?"9th Street → Orange Avenue":m===rainbowStation?"Rainbow Drive":
        section===sections[0] && m>=highwayStation?"Silver Strand Boulevard":section.name}</h2>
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
        {next ? <button onClick={()=>move(next.m)}>Next · {next.name}</button> :
          <a className="strand-continue" href="#coronado-island">Continue on Orange →</a>}
        <button disabled={!next} aria-label="Next stop" onClick={()=>move(next?.m??lengthM)}>›</button>
      </nav>
      <small>Route plan · No player session</small>
    </section>
    </>}
  </main>;
}
