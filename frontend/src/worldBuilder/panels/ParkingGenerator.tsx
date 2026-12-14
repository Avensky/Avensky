import { useEffect, useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { attachParking } from "../generation/parkingPlacement";
import { deckColors, floorName, type ParkingRecipe } from "../generation/parkingStructure";
import { useBuilderStore } from "../state/builderStore";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import "./excavationTools.css";

// A side elevation keeps the garage levels legible where stacked lanes
// would hide each other in the ordinary overhead plan.
export function ParkingPicture({above,below}:ParkingRecipe) {
  const step=Math.min(33,144/(above+below)), street=30+(above-1)*step;
  return <svg role="img" aria-label={above+" above-ground levels and "+below+" basement levels"}
    viewBox={"0 0 300 "+(street+below*step+22)} width="100%" height="100%">
    <rect width="300" height="210" fill="#172b37"/>
    <rect y={street+4} width="300" height="180" fill="#372f30"/>
    <path d={"M0 "+(street+2)+"H300"} stroke="#89a68a" strokeWidth="3"/>
    {Array.from({length:above+below},(_,i)=>{
      const level=i-below, y=street-level*step, tint=deckColors[level+2];
      return <g key={level} transform={"translate(0 "+y+")"}>
        {level<above-1 && <>
          {[68,112,156,200].map(x=><rect key={x} x={x} y={-step} width="4" height={step} fill="#7d8e93"/>)}
          {[79,123,167].map(x=><path key={x} d={"M"+x+" "+(5-step)+"h23"} stroke="#ffebbb" strokeWidth="2"/>)}
          <path d={"M209 0 C303 0 303 "+(-step)+" 209 "+(-step)} fill="none" stroke="#95a7ab" strokeWidth="6"/>
          <path d={"M209 0 C303 0 303 "+(-step)+" 209 "+(-step)} fill="none" stroke={tint} strokeWidth="2"/>
        </>}
        <rect x="59" y="-2" width="155" height="5" fill={tint}/>
        <text x="50" y="3" fontWeight="700" fontSize="13" fill={tint} textAnchor="end">{floorName(level,above)}</text>
        <path d="M88 -4v-5l5 -1l4 -5h11l6 5l5 1v5Z" fill={level===above-1?"#ffc266":"#bdced3"}/>
        <circle cx="94" cy="-5" r="3" fill="#14252c"/><circle cx="113" cy="-5" r="3" fill="#14252c"/>
      </g>;
    })}
  </svg>;
}

export function ParkingGenerator({base,create,enter}:{
  base:WorldLayout;create:(recipe:ParkingRecipe)=>void;enter:(id:string)=>void;
}) {
  const [recipe,set]=useState<ParkingRecipe>({above:3,below:0});
  const [review,show]=useState<ReturnType<typeof attachParking>|null>(null);
  const [error,fail]=useState("");
  const root=useRef<HTMLDivElement>(null);
  const {above,below}=recipe;
  if (review && review.base!==base) {show(null);fail("Map changed. Preview the garage again.");}
  useEffect(()=>{
    if (!review) return;
    const cancel=(e:Event)=>{e.preventDefault();show(null);};
    useValleyPreview.setState({preview:review});
    const panel=root.current?.closest(".ww-panel-scroll");
    if (panel) panel.scrollTop=0;
    root.current?.querySelector<HTMLElement>('[aria-label="Cancel garage preview"]')?.focus({preventScroll:true});
    window.addEventListener("avenlab:cancel-authoring",cancel);
    return ()=>{
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if (useValleyPreview.getState().preview===review) useValleyPreview.setState({preview:null});
    };
  },[review]);
  const change=(r:ParkingRecipe)=>{fail("");set(r);};
  const preview=(index:number)=>{
    try {
      const result=attachParking(base,recipe,useBuilderStore.getState().doc?.surface.road_y??0,index);
      useLayoutStore.setState({placing:null,selected:null,view:"3d"});
      show(result);fail("");
    } catch(e) {fail(e instanceof Error?e.message:"No suitable site.");}
  };
  const apply=()=>{
    const state=useLayoutStore.getState();
    if (!review || state.doc!==review.base || useValleyPreview.getState().preview!==review) return;
    state.commit(review.doc,"Added Spiral Plaza and its driveway. Undo removes the garage.");
    show(null);enter(review.id);
  };
  return <div className="ww-route" ref={root}>
    <div style={{height:"clamp(110px,22vh,184px)"}}><ParkingPicture {...recipe}/></div>
    <div className="ww-route-summary" role="status"><strong>{(above+below)*32} spaces</strong>
      <span>{4*(above-1)} m roof · {above+below-1} spiral turns</span></div>
    {review ? <>
      <p className="ww-route-note">Road end {review.index+1} of {review.count} · X {Math.round(review.site.x)} · Z {Math.round(review.site.z)}. Review the driveway in 3D.</p>
      {review.count>1 && <div className="ww-route-actions">
        <WorldButton onPress={()=>preview((review.index+review.count-1)%review.count)}>Previous site</WorldButton>
        <WorldButton onPress={()=>preview((review.index+1)%review.count)}>Next site</WorldButton>
      </div>}
      <div className="ww-route-actions">
        <WorldButton label="Cancel garage preview" onPress={()=>show(null)}>Cancel</WorldButton>
        <WorldButton className="ww-primary" onPress={apply}>Add garage</WorldButton>
      </div>
    </> : <>
      <div className="ww-route-actions">
        <WorldButton selected={above===5 && !below} onPress={()=>change({above:5,below:0})}>Airport</WorldButton>
        <WorldButton selected={above===3 && below===2} onPress={()=>change({above:3,below:2})}>Downtown</WorldButton>
      </div>
      <div className="ww-route-field">Above ground · includes street and roof
        <div className="ww-route-curves">{[2,3,4,5].map(n=><WorldButton key={n} label={n+" above ground"} selected={n===above}
          onPress={()=>change({above:n,below})}>{n} levels</WorldButton>)}</div>
      </div>
      <div className="ww-route-field">Basements
        <div className="ww-route-presets">{[0,1,2].map(n=><WorldButton key={n} selected={n===below}
          onPress={()=>change({above,below:n})}>{["None","B1","B1 + B2"][n]}</WorldButton>)}</div>
      </div>
      <WorldButton className="ww-primary" onPress={()=>create(recipe)}>Create separate project</WorldButton>
      <WorldButton onPress={()=>preview(0)}>Preview at road end</WorldButton>
      <p className="ww-route-note">Join a clear, level road end on this map. Each floor has a two-way aisle. Reserve spaces in Free Drive.</p>
    </>}
    {error && <p role="alert" className="ww-route-error">{error}</p>}
  </div>;
}
