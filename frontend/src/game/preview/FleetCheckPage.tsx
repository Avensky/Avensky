import {useEffect,useRef,useState} from "react";
import {assetAvailable,assetReleaseId,assetUrl} from "../../assets/runtimeAssets";
import {normalizedRoad,roadMetadata} from "../../vehicles/stagingTestVehicles";
import {loadTrialPreview} from "./loadTrialPreview";
import {disposeVehicleAsset} from "./disposeVehicleAsset";
import {checkRoadModel} from "./fleetCheck";

export default function FleetCheckPage(){
  const id=new URLSearchParams(location.search).get("fleet-check");
  const vehicles=id ? normalizedRoad.filter(v=>v.id===id) : normalizedRoad;
  const controller=useRef<AbortController|null>(null);
  const [results,setResults]=useState<{label:string;error?:string;time:number;report?:ReturnType<typeof checkRoadModel>}[]>([]);
  const [status,setStatus]=useState("Ready");
  const [atlas,setAtlas]=useState("Unchecked");
  const [running,setRunning]=useState(false);
  useEffect(()=>{document.getElementById("startup-screen")?.remove();return ()=>controller.current?.abort();},[]);
  async function run(){
    if(controller.current)return;
    const task=new AbortController();
    controller.current=task;
    setRunning(true);setResults([]);
    try{
      try {
      const image=new Image();
      image.src=assetUrl("/textures/vehicles/normalized-portraits.webp");
      await image.decode();
      if(image.naturalWidth!==2304||image.naturalHeight!==1575)throw Error("Portrait sheet dimensions");
      setAtlas("Verified");
      } catch(e){setAtlas(String(e));}
      const slots=new Set<number>();
      for(const vehicle of vehicles){
        if(task.signal.aborted)break;
        setStatus(vehicle.label);
        const start=performance.now();
        let error:string|undefined;
        let report:ReturnType<typeof checkRoadModel>|undefined;
        try{
          const row=roadMetadata.get(vehicle.id)!;
          if(!assetAvailable(vehicle.url)||slots.has(row.index)||row.index>=42)throw Error("Missing model or duplicate portrait");
          slots.add(row.index);
          const model=await loadTrialPreview(vehicle.url,task.signal,row.sha256);
          try{
            report=checkRoadModel(model,vehicle);
            if(report.exterior.regressions.length)error=report.exterior.regressions.join(", ");
          }finally{disposeVehicleAsset(model);}
        }catch(e){if(task.signal.aborted)break;error=String(e);}
        const time=Math.round(performance.now()-start);
        setResults(prev=>[...prev,{label:vehicle.label,error,time,report}]);
      }
      setStatus(!vehicles.length?"Unknown vehicle":task.signal.aborted?"Stopped":"Complete");
    }catch(e){setStatus(String(e));}
    finally{controller.current=null;setRunning(false);}
  }
  const passed=results.filter(r=>!r.error).length;
  return <main style={{position:"fixed",inset:0,overflow:"auto",background:"#0c141d",color:"white",padding:"5vh 8vw",font:"16px/1.65 system-ui",userSelect:"text",zIndex:10000}}>
    <h1 style={{fontSize:28}}>Avensky · Staging fleet</h1>
    <p>Check the released files, portraits, platform fit, wheel hubs, window tint, lamp covers, mirrors, reflectors, vent masks and four paint finishes. No driving or profile changes.</p>
    <p>Downloads up to {Math.ceil(vehicles.reduce((n,v)=>n+(roadMetadata.get(v.id)?.size??0),0)/1e6)} MB. One model at a time.</p>
    <button type="button" style={{background:"#95efda",color:"#0c141d",padding:"8px 18px",borderRadius:6,cursor:"pointer"}} onClick={()=>running?controller.current?.abort():void run()}>{running?"Stop":"Run fleet check"}</button>
    <p role="status">{status} · {passed} of {vehicles.length} passed structural checks · {results.length-passed} failed</p>
    <p data-atlas={atlas}>Portrait sheet · {atlas}</p>
    <progress value={results.length} max={normalizedRoad.length}/>
    <p><small>Release {assetReleaseId}</small></p>
    <ol>{results.map(r=><li data-fleet-report={JSON.stringify(r.report)} key={r.label} style={{color:r.error?"#ffab94":"#95efda"}}>{r.label} · {r.error??"Checked"} · {r.time} ms{r.report && ` · ${r.report.wheels} wheels · ${r.report.windows} panes · ${r.report.paintedParts} paintable parts · ${r.report.finishes} finishes · ${r.report.exterior.review.length} optics flags`}{r.report && <details><summary>Exterior review</summary>{r.report.exterior.review.join(" · ") || "No automatic flags. Verify sightlines, vent inserts, exhaust routing and beam response visually."}</details>}</li>)}</ol>
  </main>;
}
