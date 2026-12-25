import type { WorldLayout } from "../document/layoutDocument";
import { useState } from "react";
import { flatExample, palmConcept, streetBlock, sampleRoadReturns, readSections } from "../generation/streetBlockPilot";

function save(name:string, data:unknown) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const a=document.createElement("a");
  a.href=url;
  a.download=name+".json";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

const fields = [
  ["lanes","Lanes each way",1,4,1],["laneWidth","Lane width",2.5,4.5,.05],
  ["bikeWidth","Cycle width",1,4,.1],["buffer","Buffer",.2,3,.0001],
  ["divider","Separator",.2,3,.0001],["walk","Sidewalk",1,6,.001],
  ["spacing","Fixture spacing",8,40,1]
] as const;

export function StreetBlockPilot({mapId,place}:{mapId:string;place?:(layout:WorldLayout)=>void}) {
  const [opt,setOpt]=useState(palmConcept);
  const [csv,setCsv]=useState(flatExample);
  const [clip,setClip]=useState("");
  const [offset,setOffset]=useState("0");
  const [source,setSource]=useState("");
  const [preview,setPreview]=useState<ReturnType<typeof streetBlock> & {sampled?:ReturnType<typeof sampleRoadReturns>}>();
  const [error,setError]=useState("");
  function reset() { setPreview(undefined); setError(""); }
  function generate() {
    try {
      if((clip.trim() || csv!==flatExample) && !source.trim()) throw Error("Describe the input source and vertical frame first.");
      const sampled=clip.trim()?sampleRoadReturns(clip,
        readSections(csv,offset).map(row=>row.x),opt.lanes*opt.laneWidth):undefined;
      setPreview({...streetBlock(mapId,opt,sampled?.csv??csv,offset),sampled});
      setError("");
    } catch(e) { setPreview(undefined); setError(String(e)); }
  }
  return <details>
    <summary>Palm Avenue · block study</summary>
    <p>9th → 10th · local metres. Historical lanes and proposed cycle buffers. Flat 120 m example, unverified dimensions.</p>
    {fields.map(([key,label,min,max,step])=><label key={key}>{label}
      <input style={{width:"6em"}} type="number" min={min} max={max} step={step}
        value={Number.isNaN(opt[key])?"":opt[key]} onChange={e=>{
          setOpt({...opt,[key]:e.target.valueAsNumber});reset();
        }}/>
    </label>)}
    <label><input type="checkbox" checked={opt.planting} onChange={e=>{
      setOpt({...opt,planting:e.target.checked});reset();
    }}/> Street trees</label>
    <label>Source, date and datum
      <input value={source} placeholder="Synthetic example" onChange={e=>{setSource(e.target.value);reset();}}/>
    </label>
    <p>Station east, north motor edge Y, crown Y, south motor edge Y. Metres, no header.</p>
    <textarea aria-label="Street section rows" style={{width:"100%",boxSizing:"border-box"}} rows={4}
      value={csv} onChange={e=>{if(csv===flatExample)setOffset("");setCsv(e.target.value);reset();}}/>
    <details><summary>Sample pavement returns</summary>
      <p>Optional local clip. Each line is east station, south offset, source height in metres. Uses the stations above and replaces their heights. Only paste filtered pavement points.</p>
      <textarea aria-label="Pavement returns" rows={4} maxLength={2000000} style={{width:"100%",boxSizing:"border-box"}}
        value={clip} onChange={e=>{if(!clip)setOffset("");setClip(e.target.value);reset();}}/>
    </details>
    <label>Signed offset (m)<input type="number" step="any" value={offset}
      onChange={e=>{setOffset(e.target.value);reset();}}/></label>
    <button onClick={generate}>Build local preview</button>
    {error && <p role="alert">{error}</p>}
    {preview && <>
      {preview.sampled && <p>{preview.sampled.samples.length*3} return clusters accepted. Inspect counts and spread in the audit.</p>}
      <p>{preview.length} m long · {(preview.edge*2).toFixed(2)} m overall · {preview.layout.objects.length} pieces</p>
      <svg role="img" aria-label="Section plan, north at top. White separators protect green bike lanes."
        style={{height:"auto"}} viewBox={[-2,-preview.edge-1,64,2*preview.edge+2].join(" ")}>
        <rect y={-preview.edge} width="60" height={preview.edge*2} fill="#d4cabb"/>
        <rect y={-preview.curb-2.4} width="60" height={2*preview.curb+4.8} fill="#739154"/>
        <rect y={-preview.curb} width="60" height={2*preview.curb} fill="#238778"/>
        <rect y={-preview.half-opt.buffer} width="60" height={2*(preview.half+opt.buffer)} fill="#909693"/>
        <rect y={-preview.half} width="60" height={2*preview.half} fill="#414953"/>
        <path d="M0 0H60" stroke="#ffc344" strokeWidth=".28"/>
        {[-1,1].map(side=><g key={side}>
          <path d={"M0 "+side*(preview.half+opt.buffer/2)+"h60"} stroke="#fff" strokeWidth={opt.divider}/>
          {Array.from({length:opt.lanes-1},(_,i)=><path key={i} d={"M0 "+side*(i+1)*opt.laneWidth+"h60"}
            stroke="#fff" strokeWidth=".16" strokeDasharray="3 4"/>)}
        </g>)}
      </svg>
      <p>{preview.report.filter(r=>r.residual===null).length} missed samples · peak authoring error {Math.max(...preview.report.map(r=>Math.abs(r.residual??0))).toFixed(5)} m</p>
      {!preview.apron && <p>9th Street omitted. The first section is banked and requires a fitted junction.</p>}
      <p>Local study only. Inspect in a disposable draft via Import layout JSON. Leave saved routes untouched. Junction turns and bike routing are unconnected.</p>
      {place && <button onClick={()=>place(preview.layout)}>Place in empty draft</button>}
      <button onClick={()=>save("palm-block-study",preview.layout)}>Export editor layout</button>
      <button onClick={()=>save("palm-block-audit",{mapId,opt,csv:preview.sampled?.csv??csv,samples:preview.sampled?.samples,offset,source:source||"synthetic",report:preview.report})}>Export section audit</button>
    </>}
  </details>;
}
