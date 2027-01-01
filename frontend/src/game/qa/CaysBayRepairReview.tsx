import { useState } from "react";
import photo from "./assets/coronado-bay-repair-2022.webp?inline";
import repair from "../../../../avenlab-server/src/world/caysBayRepair.json" with {type:"json"};
import survey from "../../worldBuilder/roads/caysRepairSurvey.json" with {type:"json"};

const rows=repair.rows;
const stations=[0];
for(let i=1;i<rows.length;i++)stations.push(stations[i-1]+Math.hypot(rows[i][0]-rows[i-1][0],rows[i][3]-rows[i-1][3]));
const photographed=survey.spans.find(span=>span.id==="north-of-coronado-bay-road")!;
const actualEdge=photographed.sections.filter(r=>r[0]!<=rows[0][0] && r[0]!>=rows.at(-1)![0]);
const points=(path:(number|null)[][],x:number)=>path.map(r=>r[x]+","+r[0]).join(" ");

export default function CaysBayRepairReview({back}:{back:()=>void}) {
  const [index,seek]=useState(Math.floor(rows.length/2));
  const [showRoad,show]=useState(true),[showSurvey,toggle]=useState(true);
  const r=rows[index],prev=rows[Math.max(0,index-1)],next=rows[Math.min(index+1,rows.length-1)];
  const normal=1/Math.hypot(1,(next[3]-prev[3])/(next[0]-prev[0]));
  return <main className="cs-review" aria-label="Coronado Bay Road repair">
    <header><div><p>World Editor / Silver Strand</p><h1>Coronado Bay Road</h1></div>
      <button onClick={back}>Back to Cays</button></header>
    <div className="cs-layout"><section className="cs-map-pane cs-cays-photo" aria-label="Northbound surface comparison">
      <div className="cs-mapbar"><span>Northbound · Bay-side repair</span><b>North ↑</b></div>
      <svg viewBox="2129 9360 101 106" role="img" aria-label="North-up aerial with the repaired lanes and the photographed pavement edge">
        <image href={photo} x="2129" y="9360" width="101" height="106"/>
        {showRoad && <>
          <polygon fill="#53d2b4" fillOpacity=".25" points={points(rows,1)+" "+points([...rows].reverse(),5)}/>
          <polygon fill="#e6bd64" fillOpacity=".40" points={points(rows,5)+" "+points([...rows].reverse(),7)}/>
          {[1,3,5].map(k=><polyline key={k} fill="none" stroke="#92ffe3" strokeWidth=".33" points={points(rows,k)}/>)}
        </>}
        {showSurvey && <polyline fill="none" stroke="#fff" strokeWidth=".42" strokeDasharray="1.4 .7" points={points(actualEdge,2)}/>}
        <path d={`M ${r[1]} ${r[0]} H ${r[7]}`} stroke="#fd8439" strokeWidth=".85"/>
      </svg>
      <div className="cs-cays-layers"><label><input type="checkbox" checked={showRoad} onChange={e=>show(e.target.checked)}/> Repaired lanes and shoulder</label>
        <label><input type="checkbox" checked={showSurvey} onChange={e=>toggle(e.target.checked)}/> Photographed lane edge</label></div>
      <small className="cs-photo-credit">2022 USDA NAIP imagery, served by California Department of Fish and Wildlife. <a href="https://publish.data.ca.gov/dataset/naip-2022-60cm-california">Source and license</a></small>
    </section><section className="cs-detail cs-inspector" aria-label="Repair measurements"><p className="cs-kicker">Silver Strand Boulevard</p>
      <h2>Northbound pavement</h2><p>About 148 m north of Coronado Bay Road, the concrete lanes meet a darker paved shoulder. The ends of this repair taper onto the existing Free Drive pavement.</p>
      <label>Distance from south join <output>{stations[index].toFixed(1)} / {stations.at(-1)!.toFixed(1)} m</output>
        <input type="range" aria-label="Distance from south join" min={0} max={rows.length-1} value={index} onChange={e=>seek(Number(e.target.value))}/></label>
      <dl><dt>Two travel lanes</dt><dd>{((r[5]-r[1])*normal).toFixed(2)} m total</dd>
        <dt>Paved shoulder</dt><dd>{((r[7]-r[5])*normal).toFixed(2)} m</dd>
        <dt>Lane divider elevation</dt><dd>{(r[4]+2).toFixed(2)} m NAVD88</dd></dl>
      <p className="cs-evidence">The white dashed trace follows the edge measured in the aerial. The green overlay shows the travel lanes. Gold shows the paved shoulder. The orange line marks the selected cross-section.</p>
    </section></div></main>;
}
