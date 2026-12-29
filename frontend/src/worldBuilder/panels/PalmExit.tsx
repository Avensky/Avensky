import { useMemo, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { buildPalmExit, palmExitCaption, palmExitDefaults } from "../roads/palmExit.ts";
import { checkLiveDistrict } from "../generation/liveDistrict.ts";
import { lakeMap } from "../generation/lakeAster.ts";
import { createWorldProject } from "../state/builderActions";
import "./realStreets.css";

export default function PalmExit({run}:{run:(work:()=>Promise<unknown>, label:string)=>Promise<void>}) {
  const [recipe,change]=useState(palmExitDefaults);
  const result=useMemo(()=>{
    try {
      const out=buildPalmExit(recipe);
      checkLiveDistrict(out.layout,palmExitCaption);
      return out;
    } catch(error) {return error instanceof Error?error.message:"Unable to build Exit 5A.";}
  },[recipe]);
  const create=async()=>{
    if(typeof result==="string") return;
    const {layout}=result;
    await createWorldProject({name:layout.title,layout,source:lakeMap(layout,palmExitCaption),template:"palm-exit-5a"});
  };
  const selected=recipe.outside?1:0;
  return <section className="ww-real-streets" aria-label="Palm Avenue exit builder">
    <h3>{palmExitCaption}</h3>
    <p>1:1 street draft · Start on I-5 South. Stay in the highlighted lane and turn right at the signal toward Imperial Beach. The left pocket ends at the signal.</p>
    {typeof result==="string"?<p role="alert">{result}</p>:<>
      <svg viewBox="6636 13900 485 850" role="img" aria-label="Southbound freeway and both turns onto westbound Palm">
        {result.sector.inventory.flatMap(s=>s.lanes.map(lane=>
          <polyline key={lane.id} points={lane.points.map(([x,,z])=>x+","+z).join(" ")}
            fill="none" stroke="#77999e" strokeWidth="3.1"/>))}
        {result.paths.map(({name,points},i)=><polyline key={name} points={points.map(([x,,z])=>x+","+z).join(" ")}
          fill="none" stroke={i===selected?"#ffc870":"#62d4cc"} strokeWidth="3.5"/>)}
        <g fill="#e5ecef" fontSize="28">
          <text x="6960" y="14025" textAnchor="end">I-5 South ↓</text>
          <text x="6950" y="14330" textAnchor="end">Exit 5A</text>
          <text x="6660" y="14614">← Palm West</text>
        </g>
        <circle cx={result.layout.spawns![0].position[0]} cy={result.layout.spawns![0].position[2]} r="9" fill="#ffc870"/>
      </svg>
      <p>{Math.round(result.paths[selected].metres)} m · peak grade {(100*result.paths[selected].maxGrade).toFixed(1)}% · lane widths and heights estimated</p>
    </>}
    <div className="ww-action-row">
      <WorldButton selected={recipe.outside} onPress={()=>change({...recipe,outside:true})}>Outside right</WorldButton>
      <WorldButton selected={!recipe.outside} onPress={()=>change({...recipe,outside:false})}>Inside right</WorldButton>
    </div>
    <label>Rise {recipe.rise} m<input type="range" min="9" max="11.5" step=".25" value={recipe.rise}
      onChange={e=>change({...recipe,rise:+e.target.value})}/></label>
    <label>Turn radius {recipe.radius} m<input type="range" min="24" max="36" value={recipe.radius}
      onChange={e=>change({...recipe,radius:+e.target.value})}/></label>
    <WorldButton className="ww-primary" disabled={typeof result==="string"} onPress={()=>void run(create,"Building Exit 5A…")}>Build Exit 5A draft</WorldButton>
    <p>Use Test &amp; Save for an editor drive. This partial junction stays in a local update draft. Keep the complete shared world installed.</p>
  </section>;
}
