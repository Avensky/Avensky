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
    <ol>{results.map(({report,error,label,time})=>{
      const cabin=report?.cabin;
      const pairs=(rows:number[][])=>rows.map(row=>row.join(" → ")).join(", ");
      return <li data-fleet-report={JSON.stringify(report)} key={label} style={{color:error?"#ffab94":"#95efda"}}>
        {label} · {error??"Checked"} · {time} ms
        {report && cabin && <>
          { ` · ${report.wheels} wheels · ${report.windows} panes · ${report.paintedParts} paintable parts · ${report.finishes} finishes`}
          <details>
            <summary>{report.exterior.review.length} optics flags · {cabin.glazingContacts.length} glass contacts · {cabin.rays} sightline tests</summary>
            {report.exterior.review.join(" · ") || "Verify vent inserts and beam response visually."}
            <p>{report.options.wheelSet?"Separate wheel mounts":"Factory wheels only"}
              {report.options.rallyFit!==undefined && (report.options.rallyFit?" · Paired lamp anchors found":" · Inspect front lamp mounting")}</p>
            <p>{report.registration.fitted} of {report.registration.candidates} plate candidates fit automatically.{report.registration.review && " Inspect the mount or baked lettering."}</p>
            <p>{cabin.exhaustParts.length ? "Check exhaust routing." : "No separate exhaust identified. Inspect merged parts."}</p>
            {cabin.glazingContacts.length>0 && <p>Cabin part touching glass · {pairs(cabin.glazingContacts)}</p>}
            {cabin.possibleExhaustConflicts.length>0 && <p>Exhaust bounds overlap · {pairs(cabin.possibleExhaustConflicts)}</p>}
            {!cabin.eyeAvailable && <p>Driver eye unavailable. Sightlines unverified.</p>}
            {cabin.possibleSightlineBlocks.length>0 && <p>Potential obstructions by part, target and sample · {pairs(cabin.possibleSightlineBlocks)}</p>}
            <p>{cabin.bottleCandidates.length} possible bottle mounts awaiting fit review</p>
          </details>
        </>}
      </li>;
    })}</ol>
  </main>;
}
