import { useState } from "react";
import cays from "./assets/coronado-cays-crossing-2022.webp?inline";
import path from "./assets/coronado-underpass-crossing-2022.webp?inline";
import photo from "./assets/coronado-bay-repair-2022.webp?inline";
import { caysCrossings } from "../../worldBuilder/roads/caysCrossings.ts";
import survey from "../../worldBuilder/roads/caysRepairSurvey.json" with {type:"json"};

const {rows,westDeck,pedestrian,source}=caysCrossings;
const stations=[0];
for(let i=1;i<rows.length;i++)stations.push(stations[i-1]+Math.hypot(rows[i][0]-rows[i-1][0],rows[i][3]-rows[i-1][3]));
const photographed=survey.spans.find(span=>span.id==="north-of-coronado-bay-road")!;
const points=(line:(number|null)[][],x:number)=>line.map(r=>r[x]+","+r[0]).join(" ");
const views=[
  {name:"Cays crossing",id:"cays-crossings",photo:cays,x:2252,z:10004,w:176,h:164,focus:10086},
  {name:"Pedestrian underpass",id:"cays-underpass",photo:path,x:2108,z:9418,w:172,h:164,focus:pedestrian.nearestZ},
  {name:"Bay Road repair",id:"cays-bay",photo,x:2129,z:9360,w:101,h:106,focus:9410},
];
const at=(z:number)=>(rows[0][0]-z)/2;
const deck=westDeck.centerNavd88;
const grade=(i:number)=>rows[i][4]+source.navd88AtZeroM;
const profileX=(i:number)=>8+284*stations[i]/source.lengthM;
const profileY=(i:number)=>70-24*(grade(i)-3.25);
const profile=rows.map((_,i)=>profileX(i)+","+profileY(i)).join(" ");

export default function CaysBayRepairReview({back,initial}:{back:()=>void;initial:string}) {
  const [view,setView]=useState(()=>views.find(v=>v.id===initial)??views[0]);
  const [index,seek]=useState(()=>at(view.focus));
  const [showRoad,show]=useState(true),[showSurvey,toggle]=useState(true);
  const r=rows[index],prev=rows[Math.max(0,index-1)],next=rows[Math.min(index+1,rows.length-1)];
  const ds=Math.hypot(next[0]-prev[0],next[3]-prev[3]);
  const normal=(prev[0]-next[0])/ds;
  const first=Math.max(0,at(view.z+view.h)),last=Math.min(rows.length-1,at(view.z));
  const line=rows.slice(first,last+1), reverse=[...line].reverse();
  const bridge=view.id==="cays-crossings", underpass=view.id==="cays-underpass";
  return <main className="cs-review cs-crossings" aria-label="Silver Strand crossing review">
    <header><div><p>World Editor / Northbound SR 75</p><h1>Silver Strand crossings</h1></div>
      <button onClick={back}>Back to Cays</button></header>
    <div className="cs-layout"><section className="cs-map-pane cs-cays-photo" aria-label="Northbound surface comparison">
      <nav className="cs-checkpoints" aria-label="Crossing">
        {views.map(v=><button key={v.id} aria-pressed={v===view} onClick={()=>{setView(v);seek(at(v.focus));}}>{v.name}</button>)}
      </nav>
      <svg viewBox={[view.x,view.z,view.w,view.h].join(" ")} role="img" aria-label={view.name+" north-up aerial with lane and survey overlays"}>
        <defs><clipPath id="crossing-crop"><rect x={view.x} y={view.z} width={view.w} height={view.h}/></clipPath></defs>
        <image href={view.photo} x={view.x} y={view.z} width={view.w} height={view.h}/>
        <g clipPath="url(#crossing-crop)">
          {showRoad && <>
            <polygon fill="#16c5a0" fillOpacity=".33" points={points(line,1)+" "+points(reverse,5)}/>
            <polygon fill="#e6bd64" fillOpacity=".54" points={points(line,5)+" "+points(reverse,7)}/>
            {[1,3,5].map(k=><polyline key={k} fill="none" stroke="#93ffe4" strokeWidth=".46" strokeDasharray={k===3?"2 1":undefined} points={points(line,k)}/>)}
          </>}
          {showSurvey && (bridge ?
            <polyline fill="none" stroke="#ffd46c" strokeOpacity=".65" strokeWidth={westDeck.widthM} points={deck.map(([x,z])=>x+","+z).join(" ")}/>
            : underpass ? pedestrian.approaches.map(([x,z])=><circle key={x} cx={x} cy={z} r={1.8} fill="#ffce5b" stroke="white" strokeWidth=".5"/>)
            : <polyline fill="none" stroke="#fff" strokeWidth=".42" strokeDasharray="1.4 .7" points={points(photographed.sections,2)}/>)}
          <line x1={r[1]} x2={r[7]} y1={r[0]} y2={r[0]} stroke="#ff7134" strokeWidth="1.1"/>
          <circle cx={r[3]} cy={r[0]} r="1.25" stroke="white" strokeWidth=".42" fill="#ff7134"/>
        </g>
      </svg>
      <div className="cs-cays-layers"><label><input type="checkbox" checked={showRoad} onChange={e=>show(e.target.checked)}/> Lanes and shoulder</label>
        <label><input type="checkbox" checked={showSurvey} onChange={e=>toggle(e.target.checked)}/> {bridge?"West bridge deck":underpass?"Path approaches":"Photographed lane edge"}</label>
        <b>North ↑</b></div>
      <small className="cs-photo-credit">2022 USDA NAIP imagery via California Department of Fish and Wildlife · <a href="https://publish.data.ca.gov/dataset/naip-2022-60cm-california">Source and license</a></small>
    </section><section className="cs-detail cs-inspector" aria-label="Crossing measurements">
      <p className="cs-kicker">Silver Strand Boulevard</p>
      <h2>{bridge?"Two separate grades":underpass?"Road above the path":"Coronado Bay Road"}</h2>
      {bridge ? <p>The west bridge deck sits at about {deck[Math.floor(deck.length/2)][2].toFixed(1)} m NAVD88. The two northbound lanes pass east of it at {grade(at(view.focus)).toFixed(1)} m. Gold marks the {westDeck.lengthM.toFixed(1)} m deck measured in the LiDAR.</p>
        : underpass ? <p>At the estimated crossing, the highway sits at {grade(at(view.focus)).toFixed(2)} m NAVD88. The gold dots mark outdoor approaches at {pedestrian.approaches.map(p=>p[2].toFixed(2)).join(" and ")} m. The scan cannot see the tunnel interior.</p>
        : <p>The bay-side shoulder tapers into the existing pavement at the north end. The white dashed line follows the edge measured in the aerial.</p>}
      <h3>Northbound elevation · {(source.lengthM/1000).toFixed(2)} km</h3>
      <svg viewBox="0 0 300 85" role="img" aria-label="Lane divider elevation along the repair from south to north">
        <rect x={profileX(first)} width={profileX(last)-profileX(first)} y="3" height="73" fill="#dcece1"/>
        {[4,5].map(h=><g key={h}><line x1="8" x2="292" y1={70-24*(h-3.25)} y2={70-24*(h-3.25)} stroke="#b9cbbf" strokeDasharray="3 4"/>
          <text x="8" y={66-24*(h-3.25)} fontSize="10" fill="#486659">{h} m</text></g>)}
        <polyline points={profile} stroke="#116850" strokeWidth="2" fill="none"/>
        <circle cx={profileX(index)} cy={profileY(index)} r="4" fill="#e76423" stroke="#fff"/>
      </svg>
      <label>Distance from south join <output>{stations[index].toFixed(1)} m · {grade(index).toFixed(2)} m NAVD88</output>
        <input type="range" aria-label="Distance from south join" min={first} max={last} value={index} onChange={e=>seek(Number(e.target.value))}/></label>
      <dl><dt>Travel lanes</dt><dd>2 × {((r[5]-r[1])*normal/2).toFixed(2)} m</dd>
        <dt>Shoulder estimate</dt><dd>{((r[7]-r[5])*normal).toFixed(2)} m</dd>
        <dt>Local grade</dt><dd>{(100*(next[4]-prev[4])/ds).toFixed(2)}%</dd></dl>
      <p className="cs-note">The slider moves the orange marker within this photo. Green shows both northbound lanes. Elevations use the 2024 USGS point cloud with short transitions onto the existing road.</p>
    </section></div></main>;
}
