import { StreetBlockPilot } from "./StreetBlockPilot";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildDrivingMap } from "../../navigation/lanes/drivingLanes";
import { bindCircuit, layoutCircuit } from "../../navigation/lanes/quayCircuit";
import { driveLane, linePoints, pilotCourse, previewStep, startPilot } from "../../navigation/lanes/lanePilot";
import { parseLayout, type WorldLayout } from "../document/layoutDocument";
import { streetFrontage } from "../generation/streetFrontage";
import { layoutAction, useLayoutStore } from "../state/layoutStore";

type Lots = ReturnType<typeof streetFrontage> | null;
function Frontage({doc,draft,setDraft}:{doc:WorldLayout;draft:Lots;setDraft:(lots:Lots)=>void}) {
  const [reserve,setReserve]=useState(false);

  return <details><summary>Neighborhood frontage</summary>
    <label><input type="checkbox" checked={reserve} onChange={e=>{setReserve(e.target.checked);setDraft(null);}}/> Reserve first lot for a home</label>
    <button onClick={()=>setDraft(streetFrontage(doc,reserve))}>Find empty lots</button>
    {draft && <><p>{draft.length ? draft.length+" available lots" : "No clear, supported lots on these streets."}</p>
      {draft.length>0 && <button onClick={()=>layoutAction(()=>{
        if(useLayoutStore.getState().doc!==doc)return;
        useLayoutStore.getState().commit(parseLayout({...doc,objects:[...doc.objects,...draft]}),"Neighborhood added");
        setDraft(null);
      })}>Place neighborhood</button>}</>}
  </details>;
}

export function TransportInspector({doc}:{doc:WorldLayout}) {
  const graph=useMemo(()=>buildDrivingMap(doc.objects),[doc.objects]);
  const itinerary=useMemo(()=>layoutCircuit(doc),[doc]);
  const track=useMemo(()=>itinerary?bindCircuit(graph,doc.objects,itinerary):null,[graph,doc.objects,itinerary]);
  const [paced,setPaced]=useState(false);
  const course=useMemo(()=>track?pilotCourse(track,paced):null,[track,paced]);
  const [layer,setLayer]=useState("all"), [running,setRunning]=useState(false), [report,setReport]=useState("");
  const [level,setLevel]=useState("all");
  const [draft,setDraft]=useState<Lots>(null);
  const marker=useRef<SVGPathElement>(null);
  const readout=useRef<HTMLSpanElement>(null);
  const [previewDocument, setPreviewDocument] = useState(doc);
  if (previewDocument !== doc) {
    setPreviewDocument(doc);
    setRunning(false);
    setReport("");
    setDraft(null);
  }
  useEffect(()=>{
    if(!course || !running || !marker.current) return;
    const car=startPilot(course), pin=marker.current;
    let metres=0, time=0, last=0, frame=0, peak=0, nextUpdate=0, pending=0;
    function tick(now:number) {
      const elapsed=last?Math.min((now-last)/1000,.1):0; last=now;
      // Four times simulation speed while fixed small steps keep the preview reproducible.
      pending+=elapsed*4;
      const dt=1/60;
      while(pending>=dt) {
        pending-=dt;
        const ctrl=driveLane(course!,car,metres);metres=ctrl.metres;time+=dt;
        if(ctrl.finished || time>240) {
          const result = ctrl.finished ? "Lap complete · "+time.toFixed(1)+" s" : "Driver stopped before the finish";
          setReport(course!.pace ? result+" · "+Math.round(peak*3.6)+" km/h peak" : result);
          setRunning(false);return;
        }
        previewStep(car,ctrl,dt);
        peak=Math.max(peak,car.speed);
      }
      if(readout.current && now>=nextUpdate) {
        readout.current.textContent=Math.round(car.speed*3.6)+" km/h · "+Math.round(metres)+" m";
        nextUpdate=now+100;
      }
      pin.setAttribute("transform",`translate(${car.x} ${car.z}) rotate(${-car.yaw*180/Math.PI})`);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(frame);
  },[course,running]);
  const paths=useMemo(()=>{
    const result:{road:string[];trolley:string[];arrows:string[]}={road:[],trolley:[],arrows:[]};
    for(const l of graph.lanes) {
      if(layer!=="all" && layer!==l.mode)continue;
      const low=Math.min(l.start.y,l.end.y),high=Math.max(l.start.y,l.end.y);
      if((level==="above" && high<1) || (level==="below" && low>-1) || (level==="street" && (low>1 || high< -1)))continue;
      if(l.mode==="road" && l.length>12) {
        const dx=(l.end.x-l.start.x)/l.length,dz=(l.end.z-l.start.z)/l.length;
        const x=(l.start.x+l.end.x)/2,z=(l.start.z+l.end.z)/2;
        result.arrows.push(`M${x-dx*2-dz*1.2} ${z-dz*2+dx*1.2}l${dx*4+dz*1.2} ${dz*4-dx*1.2}l${-dx*4+dz*1.2} ${-dz*4-dx*1.2}`);
      }
      result[l.mode].push(`M${l.start.x} ${l.start.z}L${l.end.x} ${l.end.z}`);
    }
    return result;
  },[graph,layer,level]);
  const extent=useMemo(()=>{
    const xs=graph.junctions.map(p=>p.x),zs=graph.junctions.map(p=>p.z);
    if(!xs.length)return "0 0 100 100";
    const left=Math.min(...xs)-10,top=Math.min(...zs)-10;
    return [left,top,Math.max(20,Math.max(...xs)-left+10),Math.max(20,Math.max(...zs)-top+10)].join(" ");
  },[graph]);
  function download() {
    const url=URL.createObjectURL(new Blob([JSON.stringify({map_id:doc.map_id,...graph,circuits:track?[track]:[]})],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=doc.map_id+"-lanes.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="le-inspector-content le-transport">
    <h3>{itinerary?.name??"Transport map"}</h3>
    <label>Show <select value={layer} onChange={e=>{setRunning(false);setLayer(e.target.value);}}><option value="all">All routes</option><option value="road">Road lanes</option><option value="trolley">Trolley track</option></select></label>
    <label>Elevation <select value={level} onChange={e=>{setRunning(false);setLevel(e.target.value);}}><option value="all">All levels</option><option value="street">Street · ±1 m</option><option value="above">Above street</option><option value="below">Below street</option></select></label>
    {graph.lanes.length>0 && <svg viewBox={extent} role="img" aria-label="Directed road lanes, trolley tracks and circuit">
      <path d={paths.road.join("")} fill="none" stroke="#96b2c7" strokeWidth="1.25"/>
      <path d={paths.arrows.join("")} fill="none" stroke="#c2d7e6" strokeWidth="1"/>
      <path d={paths.trolley.join("")} fill="none" stroke="#6bd9ba" strokeWidth="3"/>
      {track && layer!=="trolley" && level!=="above" && level!=="below" && <><polyline points={linePoints(track.points)} fill="none" stroke={course?.pace?"#6fe2c2":"#edb767"} vectorEffect="non-scaling-stroke" strokeWidth="2"/>
        {course?.pace && <path d={course.pace.braking} fill="none" stroke="#ff715f" vectorEffect="non-scaling-stroke" strokeWidth="3" strokeLinecap="round"/>}
        <circle cx={track.points[0].x} cy={track.points[0].z} r="7" fill="#fff"/></>}
      {draft && level!=="above" && level!=="below" && draft.map(o=><rect key={o.id}
        x={-o.size[0]/2} y={-o.size[2]/2} width={o.size[0]} height={o.size[2]}
        transform={`translate(${o.position[0]} ${o.position[2]}) rotate(${-o.yaw})`}
        fill={o.piece==="housing-plot"?"#efba67":"#83b793"}><title>{o.name}</title></rect>)}
      {running && layer!=="trolley" && level!=="above" && level!=="below" && <path ref={marker} d="M0 18l-13 -29 13 6 13 -6z" fill="white" stroke="#111c28" strokeWidth="3"/>}
    </svg>}
    <p>{graph.lanes.length} directed lanes{track && " · "+(track.metres/1000).toFixed(2)+" km"}</p>
    {course && <label>Test pace <select value={paced?"fast":"standard"} onChange={e=>{
      setPaced(e.target.value==="fast");setRunning(false);setReport("");setLayer("road");setLevel("all");
    }}><option value="standard">Standard</option><option value="fast">Fast lap</option></select></label>}
    {course?.pace && layer!=="trolley" && level!=="above" && level!=="below" && <p className="le-pace-key">Braking zones · Dry preview</p>}
    {running && course?.pace && <span className="le-pace-speed" ref={readout}/>}
    {course && <button aria-pressed={running} onClick={()=>{setReport("");setLayer("road");setLevel("all");setRunning(!running);}}>{running?"Stop test driver":"Run test lap"}</button>}
    {!track && itinerary && <p role="status">Circuit disconnected. Check the starting grid, roads, tunnels and bridges.</p>}
    {report && <output aria-live="polite">{report}</output>}
    <a href="/previews/binational-atlas.html" target="_blank" rel="noreferrer">San Diego–Baja regional atlas</a>
    <a href="/previews/freeway-atlas.html" target="_blank" rel="noreferrer">San Diego freeway atlas</a>
    <button disabled={!graph.lanes.length} onClick={download}>Export lane map</button>
    <StreetBlockPilot key={doc.map_id} mapId={doc.map_id}
      place={doc.base==="replace" && !doc.objects.length && !doc.spawns?.length && !doc.groups?.length && !doc.valley && !doc.tornadoRoute && !doc.repeat
        ? layout=>layoutAction(()=>{
          const state=useLayoutStore.getState();
          if(state.doc===doc) state.commit({...doc,ground:false,objects:layout.objects},"Block study placed. Undo to remove.");
        }) : undefined}/>
    <Frontage doc={doc} draft={draft} setDraft={setDraft}/>
  </div>;
}
