import {useEffect,useRef,useState} from "react";
import {assetAvailable,assetReleaseId,assetUrl} from "../../assets/runtimeAssets";
import {normalizedRoad,roadMetadata} from "../../vehicles/stagingTestVehicles";
import {loadTrialPreview} from "./loadTrialPreview";
import {disposeVehicleAsset} from "./disposeVehicleAsset";
import {checkRoadModel} from "./fleetCheck";

export default function FleetCheckPage(){
  const controller=useRef<AbortController|null>(null);
  const [results,setResults]=useState<{label:string;error?:string;time:number}[]>([]);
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
      for(const vehicle of normalizedRoad){
        if(task.signal.aborted)break;
        setStatus(vehicle.label);
        const start=performance.now();
        let error:string|undefined;
        try{
          const row=roadMetadata.get(vehicle.id)!;
          if(!assetAvailable(vehicle.url)||slots.has(row.index)||row.index>=42)throw Error("Missing model or duplicate portrait");
          slots.add(row.index);
          const model=await loadTrialPreview(vehicle.url,task.signal,row.sha256);
          try{checkRoadModel(model,vehicle);}finally{disposeVehicleAsset(model);}
        }catch(e){if(task.signal.aborted)break;error=String(e);}
        const time=Math.round(performance.now()-start);
        setResults(prev=>[...prev,{label:vehicle.label,error,time}]);
      }
      setStatus(task.signal.aborted?"Stopped":"Complete");
    }catch(e){setStatus(String(e));}
    finally{controller.current=null;setRunning(false);}
  }
  const passed=results.filter(r=>!r.error).length;
  return <main style={{position:"fixed",inset:0,overflow:"auto",background:"#0c141d",color:"white",padding:"5vh 8vw",font:"16px/1.65 system-ui",userSelect:"text",zIndex:10000}}>
    <h1 style={{fontSize:28}}>Avensky · Staging fleet</h1>
    <p>Check the released files, portraits, platform fit, wheel hubs, window tint and four paint finishes. No driving or profile changes.</p>
    <p>Downloads up to {Math.ceil([...roadMetadata.values()].reduce((n,v)=>n+v.size,0)/1e6)} MB. One model at a time.</p>
    <button type="button" style={{background:"#95efda",color:"#0c141d",padding:"8px 18px",borderRadius:6,cursor:"pointer"}} onClick={()=>running?controller.current?.abort():void run()}>{running?"Stop":"Run fleet check"}</button>
    <p role="status">{status} · {passed} of {normalizedRoad.length} passed · {results.length-passed} failed</p>
    <p>Portrait sheet · {atlas}</p>
    <progress value={results.length} max={normalizedRoad.length}/>
    <p><small>Release {assetReleaseId}</small></p>
    <ol>{results.map(r=><li key={r.label} style={{color:r.error?"#ffab94":"#95efda"}}>{r.label} · {r.error??"Passed"} · {r.time} ms</li>)}</ol>
  </main>;
}
