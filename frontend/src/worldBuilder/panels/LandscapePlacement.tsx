import { useEffect, useRef, useState, type ReactNode } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { scopePath } from "../document/layoutScopes";
import { sides } from "../generation/landscapePlacement";
import { previewChunk, readChunkPlan, type ChunkRecipe, type ChunkPlan } from "../generation/chunkPlan";
import { waterfrontNames } from "../generation/waterfrontDistrict";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { LinkSummary, RoadPlan } from "./DistrictTools";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useBuilderStore } from "../state/builderStore";

type Review=ReturnType<typeof previewChunk>;

function chunkName(recipe: ChunkRecipe) {
  switch (recipe.kind) {
    case "city": return "City grid";
    case "lake": return "Lake Aster";
    case "river": return "River Valley";
    case "pond": return recipe.style === "duck" ? "Duck Pond" : "Park Pond";
    case "waterfront": return waterfrontNames[recipe.style];
  }
}

export function CityChunk({base,enter,importPlan=false}:{base:WorldLayout;enter:(id:string)=>void;importPlan?:boolean}) {
  const [blocks,size]=useState<2|3>(2), [seed,change]=useState(17);
  const [text,edit]=useState(JSON.stringify({version:1,recipe:{kind:"city",seed:17,blocks:2},anchor:null,side:"North",connect:true},null,2));
  const [input,setInput]=useState<ChunkPlan|null>(null),[error,fail]=useState("");
  if (importPlan && !input) return <>
    <label className="ww-field"><span>Chunk plan · JSON</span><textarea rows={10} maxLength={8192} value={text} onChange={e=>edit(e.target.value)}/></label>
    <WorldButton className="ww-primary" onPress={()=>{try {setInput(readChunkPlan(text));fail("");} catch(e){fail(e instanceof Error?e.message:"Invalid plan.");}}}>Load plan</WorldButton>
    {error && <p role="alert">{error}</p>}
  </>;
  const recipe: ChunkRecipe = input?.recipe ?? {kind:"city",blocks,seed};
  return <LandscapePlacement base={base} enter={enter} name={chunkName(recipe)} recipe={recipe} initial={input}>
    {input ? <WorldButton onPress={()=>setInput(null)}>Edit plan</WorldButton> : <>
      <h3>City blocks</h3><div className="ww-card-grid">{([2,3] as const).map(n=><WorldButton key={n} selected={blocks===n} onPress={()=>size(n)}>{n} × {n}</WorldButton>)}</div>
      <WorldButton onPress={()=>change((seed+1)>>>0)}>Next seed · {seed}</WorldButton>
      <p className="ww-note">{blocks*blocks} editable blocks · {blocks*blocks*2} buildings · two-way streets</p>
    </>}
  </LandscapePlacement>;
}

export function LandscapePlacement({base,name,recipe,enter,children,disabled=false,initial,childrenBeforeAction=false}:{
  base:WorldLayout;name:string;recipe:ChunkRecipe;initial?:ChunkPlan|null;enter:(id:string)=>void;children:ReactNode;
  disabled?:boolean;childrenBeforeAction?:boolean;
}) {
  const [review,set]=useState<Review|null>(null), [error,fail]=useState("");
  const current=useWorldEditorNavigation(s=>s.scopeId);
  const anchor=initial ? initial.anchor : current && base.groups?.some(g=>g.id===current) ? scopePath(base,current)[0]?.id??null : null;
  const origin=base.groups?.find(g=>anchor?g.id===anchor:g.kind==="district");
  const [side,choose]=useState<typeof sides[number]>(initial?.side??"North");
  const [connect,toggle]=useState(initial?.connect??true);
  const plan:ChunkPlan={version:1,recipe,side,anchor,connect};
  const panel=useRef<HTMLDivElement>(null);
  const reset=()=>{set(null);fail("");useValleyPreview.setState({preview:null});};
  // Discard stale controls before paint. Effect cleanup releases the old scene preview.
  if (review && review.base!==base) {
    set(null);
    fail("Map changed. Preview the addition again.");
  }
  useEffect(()=>{
    if (!review) return;
    const cancel=(event:Event)=>{event.preventDefault();reset();};
    window.addEventListener("avenlab:cancel-authoring",cancel);
    return ()=>{
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if(useValleyPreview.getState().preview===review) useValleyPreview.setState({preview:null});
    };
  },[review]);
  const showing=!!review;
  useEffect(()=>{
    if(!showing) return;
    const scroll=panel.current?.closest(".ww-panel-scroll");
    if (scroll) scroll.scrollTop=0;
    panel.current?.querySelector<HTMLElement>('[aria-label="Cancel landscape"]')?.focus({preventScroll:true});
  },[showing]);
  const preview=(direction:typeof sides[number],link=connect)=>{
    try {
      const result=previewChunk(base,{...plan,side:direction,connect:link},useBuilderStore.getState().doc);
      useLayoutStore.setState({placing:null,view:"3d"});
      useValleyPreview.setState({preview:result});
      choose(direction);toggle(link);set(result);fail("");
    } catch(e) {reset();fail(e instanceof Error ? e.message : "Cannot add this landscape.");}
  };
  const apply=()=>{
    const state=useLayoutStore.getState();
    if (!review || state.doc!==review.base) {reset();fail("Map changed. Preview again.");return;}
    state.commit(review.doc,"Added "+name+" to "+base.title+". Undo removes the district.");
    reset();enter(review.id);
  };
  return <div className="ww-landscape" ref={panel}>
    {childrenBeforeAction && <div hidden={!!review}>{children}</div>}
    {review ? <>
      <strong>{name} → {base.title}</strong>
      <RoadPlan doc={review.doc} highlight={review.link?.id}/>
      {review.previous && <div className="ww-card-grid">{sides.map(s=>
        <WorldButton key={s} selected={side===s} onPress={()=>preview(s)}>{s}</WorldButton>)}</div>}
      {origin && <div className="ww-card-grid">
        <WorldButton selected={connect} onPress={()=>preview(side,true)}>Auto link</WorldButton>
        <WorldButton selected={!connect} onPress={()=>preview(side,false)}>Separate</WorldButton>
      </div>}
      {review.link && <LinkSummary link={review.link} origin={origin?.name}/>}
      {review.reason && <p role="alert">{review.reason} Choose Separate to continue without a road.</p>}
      <p role="status" className="ww-note"> {review.doc.objects.length-base.objects.length} new pieces.
        {!review.previous && " Centered on the empty map."} One undo removes the addition.</p>
      {review.moorings && <p className="ww-note">{review.moorings.docks} docks · {review.moorings.slipBoats} occupied slips{review.moorings.sideTies > 0 && ` · ${review.moorings.sideTies} ${review.moorings.sideTies === 1 ? "boat" : "boats"} alongside`}</p>}
      {review.omitted>0 && <p className="ww-note">Skipped {review.omitted} incoming trees and rocks for clearance or map limits.</p>}
      {review.doc.repeat!==base.repeat && <p className="ww-note">This makes the map a single district without repeating tiles.</p>}
      {!review.live && <p role="alert">This fits a local draft but exceeds live test limits. Use a smaller project for live testing.</p>}
      <div className="ww-card-grid">
        <WorldButton label="Cancel landscape" onPress={reset}>Cancel</WorldButton>
        <WorldButton className="ww-primary" disabled={!!review.reason} onPress={apply}>Add {name}</WorldButton>
      </div>
    </> : <>
      <WorldButton className="ww-primary" disabled={disabled} onPress={()=>preview(side)}>Add to this map</WorldButton>
      <p className="ww-note">Grow from {origin?.name??base.title}. Review before adding.</p>
    </>}
    {error && <p role="alert">{error}</p>}
    {!review && error && <div className="ww-card-grid">{sides.map(s=>
      <WorldButton key={s} disabled={disabled} onPress={()=>preview(s)}>{s}</WorldButton>)}</div>}
    {review && <details><summary>Reusable chunk plan</summary><textarea readOnly rows={6} aria-label="Reusable chunk plan" value={JSON.stringify(plan,null,2)} onFocus={e=>e.target.select()}/></details>}
    {!childrenBeforeAction && <div hidden={!!review}>{children}</div>}
  </div>;
}

export function CityPicture() {
  return <svg viewBox="0 0 240 180" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">
    <rect width="240" height="180" fill="#344449"/>
    <g transform="translate(120 81) scale(1 .63) rotate(38)">
      {[-105,-35,35,105].map(x=><path key={x} d={"M"+x+" -235v470M-235 "+x+"h470"} strokeDasharray="6 5" stroke="#e2c787" strokeWidth="1.7"/>)}
      {Array.from({length:25},(_,i)=>{
        const x=(i%5-2)*70,z=(Math.floor(i/5)-2)*70,h=12+(i*17)%36;
        return <g key={i} transform={"translate("+x+" "+z+")"}>
          <rect x="-27" y="-27" width="54" height="54" fill="#839078"/>
          <path fill="#7f7062" d={"M-17 20h34l-"+h+" -"+h+"h-34Z"}/>
          <path fill="#515759" d={"M17 20v-40l-"+h+" -"+h+"v40Z"}/>
          <rect x={-17-h} y={-20-h} width="34" height="40" fill={i%3?"#d9c9ac":"#9fb5b9"}/>
          <rect x={-12-h} y={-15-h} width="24" height="30" fill={i%3?"#b8aa91":"#819da6"}/>
        </g>;
      })}
    </g>
  </svg>;
}
