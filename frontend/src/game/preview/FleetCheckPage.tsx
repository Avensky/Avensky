import {ae86Edition} from "../../vehicles/ae86Installed";
import {bajaDetail} from "../../vehicles/tacomaBaja";
import {useEffect,useRef,useState} from "react";
import {assetAvailable,assetReleaseId,assetUrl} from "../../assets/runtimeAssets";
import {normalizedRoad,roadMetadata,workshopMetadata,workshopTrucks,stagingTestVehicles} from "../../vehicles/stagingTestVehicles";
import {rosterPortraitPath,VEHICLE_PORTRAIT} from "./vehiclePortraitFrame";
import {loadTrialPreview} from "./loadTrialPreview";
import {disposeVehicleAsset} from "./disposeVehicleAsset";
import {checkRoadModel,reserveFleetPortrait} from "./fleetCheck";
import {checkAmbulanceRelease} from "./ambulanceReleaseCheck";
import {AMBULANCE_ID} from "../../vehicles/emergency/emergencyLenses";
import ambulancePin from "../../../scripts/staging-ems-ambulance.json" with {type:"json"};

export default function FleetCheckPage(){
  const id=new URLSearchParams(location.search).get("fleet-check");
  const ambulance=id===AMBULANCE_ID;
  const vehicles=ambulance ? stagingTestVehicles.filter(v=>v.id===id) : id==="work-pickups" ? workshopTrucks
    : [...normalizedRoad,...workshopTrucks].filter(v=>!ae86Edition(v.id) && (!id || v.id===id));
  const controller=useRef<AbortController|null>(null);
  const [results,setResults]=useState<{label:string;error?:string;time:number;report?:ReturnType<typeof checkRoadModel>|ReturnType<typeof checkAmbulanceRelease>}[]>([]);
  const [status,setStatus]=useState("Ready");
  const [portraits,setPortraits]=useState(0);
  const [running,setRunning]=useState(false);
  useEffect(()=>{document.getElementById("startup-screen")?.remove();return ()=>controller.current?.abort();},[]);
  async function run(){
    if(controller.current)return;
    const task=new AbortController();
    controller.current=task;
    setRunning(true);setResults([]);setPortraits(0);
    try{
      const paths=new Set<string>();
      for(const vehicle of vehicles){
        if(task.signal.aborted)break;
        setStatus(vehicle.label);
        const start=performance.now();
        let error:string|undefined;
        let report:ReturnType<typeof checkRoadModel>|ReturnType<typeof checkAmbulanceRelease>|undefined;
        try{
          const path=rosterPortraitPath(vehicle.id);
          if(!assetAvailable(path))throw Error("Missing released portrait");
          const image=new Image();
          image.src=assetUrl(path);
          await image.decode();
          task.signal.throwIfAborted();
          if(image.naturalWidth!==VEHICLE_PORTRAIT.width || image.naturalHeight!==VEHICLE_PORTRAIT.height)
            throw Error("Incorrect portrait dimensions");
          setPortraits(count=>count+1);
        }catch(e){
          if(task.signal.aborted)break;
          error=String(e);
        }
        // Continue the model and repair checks even if the card is unavailable.
        try{
          if(ambulance){
            const pin=ambulancePin[vehicle.url as keyof typeof ambulancePin];
            if(!pin||!assetAvailable(vehicle.url))throw Error("Missing admitted ambulance release");
            const model=await loadTrialPreview(vehicle.url,task.signal,pin.sha256);
            try{report=checkAmbulanceRelease(model,vehicle);}finally{disposeVehicleAsset(model);}
          }else{
            if (!assetAvailable(vehicle.url)) throw Error("Missing released model");
            const row = reserveFleetPortrait(vehicle.id, paths);
            const selected=bajaDetail(vehicle) ?? row;
            const model=await loadTrialPreview(selected.url,task.signal,selected.sha256);
            try{report=checkRoadModel(model,vehicle);}finally{disposeVehicleAsset(model);}
          }
        }catch(e){if(task.signal.aborted)break;error=[error,String(e)].filter(Boolean).join(" · ");}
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
    <p>{ambulance?"Check the released EMS model, repaired doors, player plate and brand tags, mounted wheels and lamp phases. No driving, sound playback or profile changes.":"Check the released files, portraits, platform fit, wheel hubs, window tint and four paint finishes. No driving or profile changes."}</p>
    <p>Downloads up to {ambulance?3:Math.ceil(vehicles.reduce((n,v)=>n+(bajaDetail(v)?.size??workshopMetadata.get(v.id)?.size??roadMetadata.get(v.id)?.size??0),0)/1e6)} MB. One model at a time.</p>
    <button type="button" style={{background:"#95efda",color:"#0c141d",padding:"8px 18px",borderRadius:6,cursor:"pointer"}} onClick={()=>running?controller.current?.abort():void run()}>{running?"Stop":"Run fleet check"}</button>
    <p role="status">{status} · {passed} of {vehicles.length} passed · {results.length-passed} failed</p>
    <p data-roster-check={vehicles.length && portraits===vehicles.length ? "Verified" : "Incomplete"}>Factory portraits · {portraits} of {vehicles.length} verified</p>
    <progress value={results.length} max={vehicles.length || 1}/>
    <p><small>Release {assetReleaseId}</small></p>
    <ol>{results.map(r=><li data-fleet-report={JSON.stringify(r.report)} key={r.label} style={{color:r.error?"#ffab94":"#95efda"}}>{r.label}{r.report && "trophy" in r.report && r.report.trophy && " No. 27"} · {r.error??"Passed"} · {r.time} ms{r.report && ("doors" in r.report ? ` · ${r.report.wheels} wheels · ${r.report.doors} doors · ${r.report.plates} plate tags · ${r.report.roadLamps} road lamps · ${r.report.emergencyLamps} emergency lenses` : ` · ${r.report.wheels} wheels · ${r.report.windows} glass group${r.report.windows===1?'':'s'} · ${r.report.paintedParts} paint group${r.report.paintedParts===1?'':'s'} · ${r.report.finishes} finishes${r.report.optics ? " · Headlights and brake lenses verified" : ""}`)}</li>)}</ol>
  </main>;
}
