import { useEffect, useRef, useState, type ReactNode } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { LayoutScopeBounds, WorldLayout } from "../document/layoutDocument";
import { placeLandscape, sides } from "../generation/landscapePlacement";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { useBuilderStore } from "../state/builderStore";

type Review=ReturnType<typeof placeLandscape>;
function PlacementPlan({area,previous}:Review) {
  const width=(b:LayoutScopeBounds)=>b.max[0]-b.min[0], depth=(b:LayoutScopeBounds)=>b.max[2]-b.min[2];
  const x=Math.min(area.min[0],previous?.min[0]??Infinity), z=Math.min(area.min[2],previous?.min[2]??Infinity);
  const w=Math.max(area.max[0],previous?.max[0]??-Infinity)-x, h=Math.max(area.max[2],previous?.max[2]??-Infinity)-z;
  return <svg width="100%" height="112" role="img" aria-label="Current map in gray and new district in the theme color"
    viewBox={[x-12,z-12,w+24,h+24].join(" ")}>
    {previous && <rect x={previous.min[0]} y={previous.min[2]} width={width(previous)} height={depth(previous)} fill="#768590"/>}
    <rect x={area.min[0]} y={area.min[2]} width={width(area)} height={depth(area)} fill="var(--app-accent)"/>
  </svg>;
}

export function LandscapePlacement({base,name,generate,enter,children,disabled=false}:{
  base:WorldLayout;name:string;generate:()=>WorldLayout;enter:(id:string)=>void;children:ReactNode;disabled?:boolean;
}) {
  const [review,set]=useState<Review|null>(null), [error,fail]=useState("");
  const [side,choose]=useState<typeof sides[number]>("North");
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
    const scroll=panel.current?.closest(".ww-panel-scroll");
    if (scroll) scroll.scrollTop=0;
    panel.current?.querySelector<HTMLElement>('[aria-label="Cancel landscape"]')?.focus({preventScroll:true});
    return ()=>{
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if(useValleyPreview.getState().preview===review) useValleyPreview.setState({preview:null});
    };
  },[review]);
  const preview=(direction:typeof sides[number])=>{
    try {
      const result=placeLandscape(base,generate(),direction,useBuilderStore.getState().doc);
      useLayoutStore.setState({placing:null,view:"3d"});
      useValleyPreview.setState({preview:result});
      choose(direction);set(result);fail("");
    } catch(e) {fail(e instanceof Error ? e.message : "Cannot add this landscape.");}
  };
  const apply=()=>{
    const state=useLayoutStore.getState();
    if (!review || state.doc!==review.base) {reset();fail("Map changed. Preview again.");return;}
    state.commit(review.doc,"Added "+name+" to "+base.title+". Undo removes the district.");
    reset();enter(review.id);
  };
  return <div className="ww-landscape" ref={panel}>
    {review ? <>
      <strong>{name} → {base.title}</strong>
      <PlacementPlan {...review}/>
      {review.previous && <div className="ww-card-grid">{sides.map(s=>
        <WorldButton key={s} selected={side===s} onPress={()=>preview(s)}>{s}</WorldButton>)}</div>}
      <p role="status" className="ww-note">Highlighted district · {review.doc.objects.length-base.objects.length} new pieces.
        {review.previous ? " Connect the roads separately." : " Centered on the empty map."} One undo removes the addition.</p>
      {review.omitted>0 && <p className="ww-note">Skipped {review.omitted} incoming trees and rocks to fit the map budget.</p>}
      {review.doc.repeat!==base.repeat && <p className="ww-note">This makes the map a single district without repeating tiles.</p>}
      {!review.live && <p role="alert">This fits a local draft but exceeds live test limits. Use a smaller project for live testing.</p>}
      <div className="ww-card-grid">
        <WorldButton label="Cancel landscape" onPress={reset}>Cancel</WorldButton>
        <WorldButton className="ww-primary" onPress={apply}>Add {name}</WorldButton>
      </div>
    </> : <>
      <WorldButton className="ww-primary" disabled={disabled} onPress={()=>preview(side)}>Add to this map</WorldButton>
      <p className="ww-note">Preview a new district in {base.title} before adding it.</p>
    </>}
    {error && <p role="alert">{error}</p>}
    <div hidden={!!review}>{children}</div>
  </div>;
}
