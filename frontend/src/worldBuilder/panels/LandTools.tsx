import { useEffect, useMemo, useRef, useState } from "react";
import { buildDrivingMap } from "../../navigation/lanes/drivingLanes";
import { WorldButton } from "../components/WorldEditorChrome";
import { footprint, type V3, type WorldLayout } from "../document/layoutDocument";
import { addScopeMembers } from "../document/layoutScopes";
import { autoRoad, autoTrolley, roadSurvey, type Pin } from "../generation/autoRoad";
import type { RoadSection } from "../generation/autoStructures";
import { addGrass, grassStyles, isGrass } from "../generation/grass";
import { elevationLines, landSurvey } from "../generation/landSurvey";
import { isWaterRegion } from "../generation/waterRegions";
import { useBuilderStore } from "../state/builderStore";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import "./excavationTools.css";

const routeColors={Road:"#5eedda",Bridge:"#6abbff",Viaduct:"#fdbd6c",Tunnel:"#d3a2ff"};
type Review = {base:WorldLayout; doc:WorldLayout; sections?:RoadSection[]; points?:V3[]; summary:string; unchecked?:number};
const pin = ([x,,z]:V3):Pin=>[x,z];

function SurveyPlan({base,start,end,points,sections,width,move,trolley}:{
  base:WorldLayout;trolley:boolean;start:Pin;end?:Pin;points?:V3[];sections?:RoadSection[];width:number;move?:(p:Pin)=>void;
}) {
  const [local,zoom]=useState(false);
  const press=useRef<{id:number;x:number;z:number}|null>(null);
  const map=useMemo(()=>{
    const graph=buildDrivingMap(base.objects);
    const {segments,sockets}=roadSurvey(graph);
    const tracks=trolley ? roadSurvey(graph,"trolley") : null;
    const fills=base.objects.filter(o=>o.terrain || isWaterRegion(o) || isGrass(o) || o.piece==="coastal-building");
    const extents=base.objects.flatMap(o=>footprint(o));
    const xs=extents.map(p=>p[0]),zs=extents.map(p=>p[1]);
    return {lines:elevationLines(base.objects),height:landSurvey(base.objects),roads:segments.map(([a,b])=>"M"+pin(a)+"L"+pin(b)).join(""),
      sites:fills.map(o=><polygon key={o.id} points={footprint(o).join(" ")}
        fill={isWaterRegion(o)?"#285b78":o.terrain?o.color:isGrass(o)?"#a4cd52":"#917e6c"} opacity=".62"/>),
      tracks:tracks?.segments.map(([a,b])=>"M"+pin(a)+"L"+pin(b)).join(""),
      sockets:tracks?.sockets??sockets,xs,zs};
  },[base,trolley]);
  const route=points?.map(pin) ?? (end?[start,end]:[start]);
  const xs=route.map(p=>p[0]), zs=route.map(p=>p[1]);
  if (!local && move) {xs.push(...map.xs);zs.push(...map.zs);}
  const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...zs), bottom=Math.max(...zs);
  const size=Math.max(160,right-left+80,(bottom-top+80)*1.5), unit=size/300;
  const view=[(left+right-size)/2,(top+bottom-size/1.5)/2,size,size/1.5];
  const elevations=route.length===1?[map.height(...start)]:
    points?[points[0][1],points.at(-1)![1]]:[map.height(...start),map.height(...end!)];
  return <>
    <svg aria-label="Terrain and roads" role="img" viewBox={view.join(" ")}
      style={{width:"100%",aspectRatio:"3 / 2",background:"#15252c",touchAction:"manipulation",cursor:move?"crosshair":"default"}}
      onPointerDown={e=>{
        // A touch release on Cancel can dispatch a synthetic click to the
        // freshly revealed map. Accept only taps that began on this plan.
        press.current=move && e.button===0 ? {id:e.pointerId,x:e.clientX,z:e.clientY} : null;
      }}
      onPointerCancel={()=>{press.current=null;}}
      onPointerUp={move?e=>{
        const down=press.current;
        press.current=null;
        if (down?.id!==e.pointerId || Math.hypot(down.x-e.clientX,down.z-e.clientY)>6) return;
        const transform=e.currentTarget.getScreenCTM();
        if (!transform) return;
        const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
        move([Math.round(p.x),Math.round(p.y)]);
      }:undefined}>
      {map.sites}
      {map.lines && <path d={map.lines} fill="none" stroke="#dae6b7" strokeWidth={.8*unit} opacity=".42"/>}
      <path d={map.roads} stroke="#c0d0d5" strokeWidth={2*unit} fill="none"/>
      {map.tracks && <path d={map.tracks} stroke="#6bd9ba" strokeWidth={2*unit} fill="none"/>}
      {end && map.sockets.map(({point:[x,,z]},i)=><circle key={i} cx={x} cy={z} r={3*unit} fill="#68e4cb"/>)}
      {end ? <polyline points={route.join(" ")} fill="none" stroke="#5eedda" strokeWidth={3*unit}
        strokeDasharray={points?undefined:5*unit}/> :
        <circle cx={start[0]} cy={start[1]} r={width/2} fill="#abdc55" fillOpacity=".6" stroke="#e5ffc4" strokeWidth={unit}/>}
      {sections?.map(({kind,start,end})=><polyline key={start} points={route.slice(start,end+1).join(" ")}
        fill="none" stroke={routeColors[kind]} strokeWidth={4*unit} strokeLinejoin="round"/>)}
      {[route[0],...(end?[route.at(-1)!]:[])].map(([x,z],i)=>
        <circle key={i} cx={x} cy={z} r={5*unit} fill={i?"#ffbf55":"white"} stroke="#163446" strokeWidth={1.5*unit}/>)}
    </svg>
    {elevations.every(y=>y!==undefined) && <div className="ww-route-summary">
      <span>Height {elevations.map(y=>y!.toFixed(1)+" m").join(" → ")}</span>
      {map.lines && <span>Contours every 5 m</span>}
    </div>}
    {sections && <div className="ww-route-summary">
      {Array.from(new Set(sections.map(s=>s.kind))).map(kind=>
        <span key={kind}><span aria-hidden="true" style={{color:routeColors[kind]}}>● </span>
          {trolley && kind==="Road"?"Surface track":kind} {Math.round(sections.reduce((sum,s)=>sum+(s.kind===kind?s.length:0),0))} m</span>)}
    </div>}
    {move && <WorldButton onPress={()=>zoom(!local)}>{local?"Show whole map":"Zoom to pins"}</WorldButton>}
  </>;
}

export function LandTools({base,grass,trolley=false}:{base:WorldLayout;grass:boolean;trolley?:boolean}) {
  const [start,setStart]=useState(()=>pin(useLayoutStore.getState().cursor));
  const [end,setEnd]=useState<Pin>(()=>[start[0],start[1]+120]);
  const [exit,select]=useState(false), [turns,force]=useState(false), [snap,toggle]=useState(true);
  const [style,choose]=useState<keyof typeof grassStyles>("meadow"), [lush,density]=useState(true), [width,resize]=useState(24);
  const [review,set]=useState<Review|null>(null), [error,fail]=useState(""), [notice,report]=useState("");
  const root=useRef<HTMLDivElement>(null);
  const active=review?.base===base?review:null;
  const point=exit?end:start;
  const move=(p:Pin)=>{fail("");report("");if (exit) setEnd(p); else setStart(p);};
  const action=grass?"grass":trolley?"trolley track":"road";
  if (review && review.base!==base) {set(null);fail("Map changed. Preview again.");}
  useEffect(()=>{
    if (!review) return;
    const cancel=(e:Event)=>{e.preventDefault();set(null);};
    window.addEventListener("avenlab:cancel-authoring",cancel);
    useValleyPreview.setState({preview:review});
    const panel=root.current?.closest(".ww-panel-scroll");
    if (panel) panel.scrollTop=0;
    root.current?.querySelector<HTMLElement>('[aria-label="Cancel preview"]')?.focus({preventScroll:true});
    return ()=>{
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if (useValleyPreview.getState().preview===review) useValleyPreview.setState({preview:null});
    };
  },[review]);
  const preview=()=>{
    fail("");report("");
    try {
      const floor=useBuilderStore.getState().doc?.surface.road_y??0;
      const result=grass?addGrass(base,start,floor,width,style,lush):trolley?autoTrolley(base,start,end,floor,snap):autoRoad(base,start,end,floor,turns,snap);
      const ids=new Set(base.objects.map(o=>o.id));
      const scope=useWorldEditorNavigation.getState().scopeId;
      const doc=addScopeMembers(result.doc,scope??null,result.doc.objects.filter(o=>!ids.has(o.id)).map(o=>o.id));
      useLayoutStore.setState({placing:null,selected:null,view:"3d"});
      set("count" in result ? {base,doc,summary:result.count+" tufts · "+width+" m · visual cover only"} :
        {base,doc,points:result.points,sections:result.sections,unchecked:result.uncheckedAssets,
          summary:[result.style,Math.round(result.length)+" m",result.peak.toFixed(1)+"% peak grade",
            result.changed+(result.changed===1?" landform cut":" landforms cut"),
            ...(result.clearedScenery?[result.clearedScenery+" trees or rocks cleared"]:[])].join(" · ")});
    } catch(e) {fail(e instanceof Error?e.message:"Preview failed.");}
  };
  const apply=()=>{
    const state=useLayoutStore.getState();
    if (!active || state.doc!==active.base || useValleyPreview.getState().preview!==active) return;
    state.commit(active.doc,"Added "+action+". Undo restores the previous landscape.");
    if (active.points) {
      const next=pin(active.points.at(-1)!);
      setStart(next);setEnd([next[0]+end[0]-start[0],next[1]+end[1]-start[1]]);select(true);
    }
    set(null);report(grass?"Grass added. Move the brush to plant another patch.":trolley?"Track added. Extend from the gold exit.":"Road added. The exit is now the next start.");
  };
  return <div ref={root} className="ww-route">
    {active ? <>
      <p className="ww-route-note" role="status">{active.summary}</p>
      <div className="ww-route-actions">
        <WorldButton label="Cancel preview" onPress={()=>set(null)}>Cancel</WorldButton>
        <WorldButton className="ww-primary" onPress={apply}>Add {action}</WorldButton>
      </div>
      {!!active.unchecked && <p className="ww-route-warning">Check clearances around imported models in 3D.</p>}
      {active.doc.objects.length>2048 && <p className="ww-route-warning">Local draft exceeds the live limit of 2,048 objects.</p>}
    </> : <>
      {notice && <p role="status">{notice}</p>}
      {!grass && <div className="ww-route-actions">
        <WorldButton selected={!exit} onPress={()=>select(false)}>Start · white</WorldButton>
        <WorldButton selected={exit} onPress={()=>select(true)}>End · gold</WorldButton>
      </div>}
      <p className="ww-route-note">{grass?"Tap to plant a round patch. The surface keeps its existing grip.":trolley?"Set pins 48–384 m apart. Green dots mark track ends. Allow long approaches for road crossings. Maximum grade 6%.":"Set pins 48–384 m apart. Green dots mark open ends. The survey fits bends, bridges, viaducts and tunnels to the terrain."}</p>
    </>}
    <SurveyPlan trolley={trolley} base={base} start={start} end={grass?undefined:end} points={active?.points} sections={active?.sections} width={width}
      move={active?undefined:p=>{move(p);if (!grass) select(true);}}/>
    {!active && <>
      {([0,1] as const).map(i=>{
        const label=(grass?"Brush":exit?"End":"Start")+(i?" Z":" X");
        const update=(n:number)=>move(i?[point[0],n]:[n,point[1]]);
        return <div className="ww-route-field" key={label}><span>{label} (m)</span><div className="ww-route-stepper">
          <WorldButton label={"Decrease "+label} onPress={()=>update(point[i]-4)}>−</WorldButton>
          <input key={point[i]} aria-label={label} type="number" defaultValue={point[i]} step="any"
            onKeyDown={e=>{if (e.key==="Enter") e.currentTarget.blur();}}
            onBlur={e=>{if (Number.isFinite(e.target.valueAsNumber)) update(e.target.valueAsNumber);else e.target.value=String(point[i]);}}/>
          <WorldButton label={"Increase "+label} onPress={()=>update(point[i]+4)}>+</WorldButton>
        </div></div>;
      })}
      <WorldButton onPress={()=>move(pin(useLayoutStore.getState().cursor))}>Use construction cursor</WorldButton>
      {grass ? <>
        <div className="ww-route-presets">{([12,24,48]).map(n=><WorldButton key={n} selected={n===width} onPress={()=>resize(n)}>{n} m</WorldButton>)}</div>
        <div className="ww-route-presets">{(Object.keys(grassStyles) as (keyof typeof grassStyles)[]).map(k=>
          <WorldButton key={k} label={grassStyles[k].label} selected={style===k} onPress={()=>choose(k)}><span aria-hidden="true" style={{color:grassStyles[k].color}}>● </span>{grassStyles[k].label}</WorldButton>)}</div>
        <WorldButton selected={lush} onPress={()=>density(!lush)}>{lush?"Dense grass":"Light grass"}</WorldButton>
      </> : <div className="ww-route-actions">
        {!trolley && <><WorldButton selected={!turns} onPress={()=>force(false)}>Auto route</WorldButton>
        <WorldButton selected={turns} onPress={()=>force(true)}>Hairpins only</WorldButton></>}
        <WorldButton selected={snap} onPress={()=>toggle(!snap)}>{snap?"Snap · 6 m":"Snap off"}</WorldButton>
      </div>}
      {error && <p className="ww-route-error" role="alert">{error}</p>}
      <WorldButton className="ww-primary" onPress={preview}>Preview {action}</WorldButton>
    </>}
  </div>;
}
