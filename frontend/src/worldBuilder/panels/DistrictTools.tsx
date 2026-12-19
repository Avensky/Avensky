import { useEffect, useMemo, useState } from "react";
import { buildDrivingMap } from "../../navigation/lanes/drivingLanes";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { scopeChildren, scopeObjects } from "../document/layoutScopes";
import { linkDistricts } from "../generation/districtLink";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { activeWorldProjectId, useWorldProjectStore } from "../state/worldProjectStore";

export function LinkSummary({link,origin}:{link:ReturnType<typeof linkDistricts>;origin?:string}) {
  return <div role="status">
    <strong>{link.curved?"Curved":"Straight"} · {link.length} m{origin && " to "+origin}</strong>
    {link.excavation && <p role="alert">{link.excavation.kind} · {link.excavation.length} m · Reshapes {link.excavation.count} mountain segment(s). Undo restores them.</p>}
    <p className="ww-note">{link.crossing ? "Water crossing" : "Land route"} · Both directions checked</p>
  </div>;
}

export function RoadPlan({doc,highlight,check=false}:{doc:WorldLayout;highlight?:string;check?:boolean}) {
  const plan=useMemo(()=>{
    const {lanes,junctions}=buildDrivingMap(doc.objects);
    if(!junctions.length) return null;
    const ids=new Set(doc.groups?.find(g=>g.id===highlight)?.objectIds);
    const x=junctions.map(p=>p.x),z=junctions.map(p=>p.z);
    const minX=Math.min(...x)-25,minZ=Math.min(...z)-25;
    const view=[minX,minZ,Math.max(...x)-minX+25,Math.max(...z)-minZ+25].join(" ");
    const paths=["","",""];
    const owners=new Map<string,string>();
    for(const g of scopeChildren(doc,null)) for(const o of scopeObjects(doc,g.id,{recursive:true})) owners.set(o.id,g.id);
    const districts=new Set<string>(),connected=new Set<string>();
    for (const l of lanes) {
      if(l.mode!=="road") continue;
      const owner=owners.get(l.road);
      if(owner) {
        districts.add(owner);
        if(l.next.some(i=>owners.get(lanes[i].road) && owners.get(lanes[i].road)!==owner)) connected.add(owner);
      }
      const a=junctions[l.from],b=junctions[l.to];
      const layer=ids.has(l.road)?2:l.road.startsWith("link-")?1:0;
      paths[layer]+="M"+a.x+" "+a.z+"L"+b.x+" "+b.z;
    }
    const isolated=scopeChildren(doc,null).filter(g=>districts.has(g.id)&&!connected.has(g.id)).map(g=>g.name);
    return {paths,view,isolated,count:districts.size,lanes:lanes.filter(l=>l.mode==="road").length};
  },[doc,highlight]);
  if(!plan) return <p className="ww-note">No roads yet. Generate a district or place a road.</p>;
  return <div className="ww-road-plan">
    <svg role="img" aria-label="District roads and connections" viewBox={plan.view}>
      {plan.paths.map((d,i)=><path key={i} d={d} stroke={["#c4d4da","#55d5af","var(--app-accent)"][i]} strokeWidth={[1.6,2.5,3.5][i]} fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
    </svg>
    {check && <><strong>{plan.count} districts with roads · {plan.lanes} directed lanes</strong>
      {plan.count>1 && plan.isolated.length>0 && <p className="ww-note">No direct exit to another district · {plan.isolated.join(", ")}</p>}
      <p className="ww-note">{doc.objects.length} / 2,048 pieces for live tests</p></>}
  </div>;
}

export function ConnectDistricts({base,initial,enter}:{base:WorldLayout;initial?:string;enter:(id:string)=>void}) {
  const districts=scopeChildren(base,null);
  const [fromChoice,setFrom]=useState(initial);
  const [toChoice,setTo]=useState<string>();
  const from=districts.find(d=>d.id===fromChoice)?.id ?? districts[0]?.id;
  const to=districts.find(d=>d.id===toChoice && d.id!==from)?.id ?? districts.find(d=>d.id!==from)?.id;
  const selectionRevision=useWorldProjectStore(s=>s.selectionRevision);
  const [review,set]=useState<(ReturnType<typeof linkDistricts> & {selectionRevision:number})|null>(null);
  const [error,fail]=useState("");
  if (review && (review.base!==base || review.selectionRevision!==selectionRevision)) {set(null);fail("Map changed. Preview again.");}
  useEffect(()=>{
    if (!review) return;
    const cancel=(e:Event)=>{e.preventDefault();set(null);};
    window.addEventListener("avenlab:cancel-authoring",cancel);
    useValleyPreview.setState({preview:review});
    return ()=>{
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if(useValleyPreview.getState().preview===review) useValleyPreview.setState({preview:null});
    };
  },[review]);
  const preview=()=>{
    if (!from || !to) return;
    const state=useLayoutStore.getState();
    if (state.doc!==base || state.projectId!==activeWorldProjectId(base.map_id) ||
        selectionRevision!==useWorldProjectStore.getState().selectionRevision) {
      fail("Project changed. Wait for the map to load and preview again.");
      return;
    }
    try {
      const result=linkDistricts(base,from,to);
      useLayoutStore.setState({placing:null,view:"3d"});
      set({...result,selectionRevision});fail("");
    } catch(e) {fail(e instanceof Error?e.message:"Could not connect these districts.");}
  };
  const apply=()=>{
    const state=useLayoutStore.getState();
    if (!review || state.doc!==review.base || useValleyPreview.getState().preview!==review ||
        review.selectionRevision!==useWorldProjectStore.getState().selectionRevision ||
        state.projectId!==activeWorldProjectId(review.base.map_id)) return;
    state.commit(review.doc,"Road link added. Undo removes the whole connection.");
    set(null);enter(review.id);
  };
  return <>
    <RoadPlan doc={review?.doc??base} highlight={review?.id}/>
    {review ? <>
      <LinkSummary link={review}/>
      {review.doc.objects.length>2048 && <p role="alert">This link exceeds the live test piece limit.</p>}
      <div className="ww-card-grid"><WorldButton onPress={()=>set(null)}>Cancel</WorldButton>
        <WorldButton className="ww-primary" onPress={apply}>Add road link</WorldButton></div>
    </> : <>
      {["From","To"].map((label,i)=><div key={label}><h3>{label}</h3><div className="ww-card-grid">
        {districts.map(d=><WorldButton key={d.id} selected={(i?to:from)===d.id} disabled={!!i && d.id===from}
          label={label+" "+d.name} onPress={()=>{
            fail("");
            if(i) setTo(d.id);
            else {setFrom(d.id);if(d.id===to) setTo(from);}
          }}>{d.name}</WorldButton>)}
      </div></div>)}
      <WorldButton className="ww-primary" disabled={!from || !to || from===to} onPress={preview}>Preview road link</WorldButton>
      {error && <p role="alert">{error}</p>}
    </>}
  </>;
}
