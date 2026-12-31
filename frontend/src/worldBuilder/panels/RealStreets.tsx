import { TrolleyStopTool } from "./TrolleyStopTool";
import { useMemo, useState } from "react";
import { strToU8, zipSync } from "fflate";
import { WorldButton } from "../components/WorldEditorChrome";
import { streetDefaults, streetSources, buildRegisteredStreets } from "../roads/registeredStreets.ts";
import { estimateStrandGrade } from "../roads/strandGrade.ts";
import { lakeMap } from "../generation/lakeAster.ts";
import { checkLiveDistrict } from "../generation/liveDistrict.ts";
import { createWorldProject } from "../state/builderActions";
import { PalmGridReview } from "./PalmGridReview";
import { CorridorReview } from "./CorridorReview";
import "./realStreets.css";

const caption = "Barrio Logan streets and the SR-75 deck · 1:1 update";
const key = "avensky.street-settings.logan.v1";
function loadSettings() {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null");
    if (data && Array.isArray(data.fourLanes) && data.fourLanes.every((name:unknown)=>streetSources.some(t=>!t.deck&&t.name===name))
      && typeof data.stops==="boolean" && typeof data.lights==="boolean" && ["district","bridge"].includes(data.spawn)
      && Number.isInteger(data.crest) && data.crest>=58 && data.crest<=74) return data as typeof streetDefaults;
  } catch { /* Storage may be disabled. Generation still works. */ }
  return streetDefaults;
}

export default function RealStreets({run}:{run:(work:()=>Promise<unknown>, label:string)=>Promise<void>}) {
  const [recipe,change]=useState(loadSettings);
  const update=(values: Partial<typeof streetDefaults>)=>{
    const next={...recipe,...values};
    change(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch { /* Session only. */ }
  };
  const strand=useMemo(()=>estimateStrandGrade(),[]);
  const result=useMemo(()=>{
    try {
      const street=buildRegisteredStreets(recipe);
      return {...street,budget:checkLiveDistrict(street.layout,caption)};
    } catch(error){return error instanceof Error?error.message:"Check street widths and elevation.";}
  },[recipe]);
  const district=recipe.spawn==="district";
  const create=async()=>{
    if(typeof result==="string")return;
    const {layout}=result;
    await createWorldProject({name:layout.title,source:lakeMap(layout,caption),layout,template:"logan-streets-1to1"});
  };
  const download=async()=>{
    if(typeof result==="string")return;
    const {sector,layout,audit,sections}=result;
    const json=(v:unknown)=>strToU8(JSON.stringify(v));
    const files=zipSync({
      "strand-grade.json":json(strand),
      "layout.json":json(layout), "recipe.json":json(recipe), "street-checks.json":json(audit),
      "sections.json":json(sections),"inventory.json":json(sector.inventory),
      "surface.bin":new Uint8Array(sector.surface),"paint.bin":new Uint8Array(sector.paint),
      "road-triangles.json":json(sector.roadTriangles),
    });
    const url=URL.createObjectURL(new Blob([new Uint8Array(files)],{type:"application/zip"}));
    const link=document.createElement("a");
    link.download="Barrio-Logan-streets.zip"; link.href=url; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  };

  return <section className="ww-real-streets" aria-label="Real street builder">
    <PalmGridReview/>
    <TrolleyStopTool/>
    <CorridorReview/>
    <h3>Barrio Logan &amp; Coronado Bridge</h3>
    <p>1:1 · 2025 U.S. Census street lines. Adjust estimated lanes and grades before building. The bridge ends at the surveyed cuts. Its ramps are still separate.</p>
    <svg viewBox={district?"1130 1260 1200 1160":"-210 1210 2600 2180"} role="img" aria-label="Street grid in teal and five-lane bridge in gold">
      {streetSources.map(s=><polyline key={s.name} points={s.points.join(" ")} fill="none" stroke={s.deck?"#f4c376":"#89d3d0"}
        strokeWidth={s.deck?19:recipe.fourLanes.includes(s.name)?15:8}><title>{s.name}</title></polyline>)}
      {district && streetSources.filter(s=>!s.deck).map((s,i)=>{
        const [x,z]=s.points[0];
        return <text key={s.name} x={x} y={z-16} fill="white" fontSize="33"
          transform={"rotate("+(i<4?39:-51)+" "+x+" "+z+")"}>{s.name}</text>;
      })}
    </svg>
    <div className="ww-action-row">
      <WorldButton selected={district} onPress={()=>update({spawn:"district"})}>Start on Logan</WorldButton>
      <WorldButton selected={!district} onPress={()=>update({spawn:"bridge"})}>Start on bridge</WorldButton>
    </div>
    <details><summary>Lane counts and street controls</summary>
      {streetSources.filter(s=>!s.deck).map(s=><label key={s.name}>{s.name}
        <select value={recipe.fourLanes.includes(s.name)?4:2} onChange={e=>update({fourLanes:e.target.value==="4"?
          [...recipe.fourLanes,s.name]:recipe.fourLanes.filter(n=>n!==s.name)})}>
          <option value="2">1 + 1</option><option value="4">2 + 2</option>
        </select>
      </label>)}
      <label>Local approach lamps<input type="checkbox" checked={recipe.lights} onChange={e=>update({lights:e.target.checked})}/></label>
      <label>Local stops and bars<input type="checkbox" checked={recipe.stops} onChange={e=>update({stops:e.target.checked})}/></label>
      <label>Bridge crest · {recipe.crest} m<input type="range" min="58" max="74" value={recipe.crest} onChange={e=>update({crest:Number(e.target.value)})}/></label>
      <WorldButton onPress={()=>update(streetDefaults)}>Reset estimates</WorldButton>
    </details>
    {typeof result==="string"?<p role="alert">{result}</p>:<>
      <p role="status">{result.junctions} junctions · {(result.audit.reduce((n,r)=>n+r.metres,0)/1000).toFixed(1)} km · maximum grade {(100*Math.max(...result.audit.map(r=>r.grade))).toFixed(1)}%</p>
      <details><summary>Silver Strand · {(strand.qa.coveredM/1000).toFixed(2)} km estimated</summary>
        <p>IB to Coronado · {strand.qa.forward} + {strand.qa.backward} lanes · peak grade {strand.qa.maxGradePct.toFixed(2)}% · {strand.gaps.length} gaps.</p>
        <p>Road files include the separate Strand profile and ground. One carriageway guides both directions. Dry underpasses still need review.</p>
      </details>
      <p>Creates a new local update draft for San Diego–Baja. Your current streets and Free Drive stay unchanged.</p>
      <div className="ww-action-row">
        <WorldButton className="ww-primary" onPress={()=>void run(create,"Building street draft…")}>Build editable streets</WorldButton>
        <WorldButton onPress={()=>void run(download,"Packing street files…")}>Export road files</WorldButton>
      </div>
    </>}
  </section>;
}
