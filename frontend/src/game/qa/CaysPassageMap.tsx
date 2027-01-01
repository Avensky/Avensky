import { useState } from "react";
import photo from "./assets/coronado-cays-naip-2022.webp?inline";
import { buildCaysNorthPavement } from "../../worldBuilder/roads/caysNorthPavement.ts";
import type { buildCoronadoStreetNetwork } from "../../worldBuilder/roads/coronadoStreetNetwork.ts";

type Passage=NonNullable<ReturnType<typeof buildCoronadoStreetNetwork>["caysPassage"]>;
const dist=(a:number[],b:number[])=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const line=(pts:number[][])=>pts.map(([x,z],i)=>(i?"L":"M")+x.toFixed(2)+" "+z.toFixed(2)).join(" ");

export default function CaysPassageMap({passage,traces,sourceZ}:{passage:Passage;traces:number[][][];sourceZ:number}) {
  const [fraction,seek]=useState(()=>Math.max(0,Math.min(1,(passage.points[0][1]-sourceZ)/(passage.points[0][1]-passage.points.at(-1)![1])))), [close,zoom]=useState(true);
  const [showSurvey,setSurvey]=useState(true),[showTraces,setTraces]=useState(true);
  const [datum,setDatum]=useState("2");
  const [lane,setLane]=useState<"innerLane"|"outerLane">("innerLane");
  const pts=passage[lane], stations=[0];
  for(let i=1;i<pts.length;i++)stations.push(stations[i-1]+dist(pts[i-1],pts[i]));
  const length=stations.at(-1)!, station=fraction*length;
  let next=1;
  while(next<pts.length-1 && stations[next]<station)next++;
  const t=(station-stations[next-1])/(stations[next]-stations[next-1]);
  const [a,b]=[pts[next-1],pts[next]], x=a[0]+t*(b[0]-a[0]),z=a[1]+t*(b[1]-a[1]);
  const grades=passage.ground[lane];
  let height:number|undefined;
  if(grades.length>1 && station>=grades[0].stationM && station<=grades.at(-1)!.stationM+.005){
    const j=grades.findIndex(p=>p.stationM>=station);
    const k=j<0?grades.length-1:Math.max(1,j),a=grades[k-1],b=grades[k];
    height=a.navd88M+(b.navd88M-a.navd88M)*Math.min(1,(station-a.stationM)/(b.stationM-a.stationM));
  }
  return <div className="cs-cays-photo">
    <svg role="img" aria-label="North-up aerial image with the two northbound travel lanes and the original road traces"
      viewBox={(close?[x-70,z-63,140,126]:[2235,10305,510,480]).join(" ")}>
      <image href={photo} x="2235" y="10305" width="510" height="480" preserveAspectRatio="none"/>
      {showTraces && traces.map((trace,i)=><path key={i} className="cs-source-trace" d={line(trace)}/>)}
      {showSurvey && [passage.innerLane,passage.outerLane].map((lane,i)=><path key={i} className="cs-lane-track" d={line(lane)}/>)}
      <circle cx={x} cy={z} r={close?1.5:3.6} className="cs-photo-marker"/>
    </svg>
    <div className="cs-cays-lanes" role="group" aria-label="Lane for station and elevation">
      <button onClick={()=>setLane("innerLane")} aria-pressed={lane==="innerLane"}>Median-side lane</button>
      <button onClick={()=>setLane("outerLane")} aria-pressed={lane==="outerLane"}>Bay-side lane</button></div>
    <div className="cs-cays-tools"><label>Northbound station <output>{Math.round(station)} / {Math.round(length)} m</output>
      <input aria-label="Northbound station" type="range" min="0" max="1000" step="1" value={Math.round(fraction*1000)}
        onChange={e=>seek(Number(e.target.value)/1000)}/></label>
      <span>{height===undefined?"Grade pending":height.toFixed(2)+" m NAVD88"}</span>
      <button aria-pressed={close} onClick={()=>zoom(!close)}>{close?"See full measurement":"Zoom to station"}</button>
    </div>
    <div className="cs-cays-layers"><label><input type="checkbox" checked={showSurvey} onChange={e=>setSurvey(e.target.checked)}/> Northbound lane centers</label>
      <label><input type="checkbox" checked={showTraces} onChange={e=>setTraces(e.target.checked)}/> Census road traces</label></div>
    <details className="cs-cays-export"><summary>Export measured pavement</summary>
      <label>World zero in NAVD88 metres <input type="number" step="0.01" value={datum} onChange={e=>setDatum(e.target.value)}/></label>
      <button disabled={!datum.trim() || !Number.isFinite(Number(datum))} onClick={()=>{
        const patch=buildCaysNorthPavement(passage,Number(datum));
        const blob=new Blob([JSON.stringify(patch)],{type:"application/json"});
        const link=document.createElement("a"),url=URL.createObjectURL(blob);
        link.href=url;link.download="cays-north-pavement.json";link.click();
        window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}>Download two lane strips</button>
    </details>
    <small className="cs-photo-credit">2022 USDA NAIP aerial imagery, served by California Department of Fish and Wildlife.
      {" "}<a href="https://publish.data.ca.gov/dataset/naip-2022-60cm-california" target="_blank" rel="noreferrer">Source and license</a></small>
  </div>;
}
