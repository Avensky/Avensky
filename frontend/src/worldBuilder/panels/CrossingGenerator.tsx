import { useEffect, useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { useValleyPreview } from "../state/excavationPreview";
import { useLayoutStore } from "../state/layoutStore";
import { crossingDefault, crossingProfile, landscapeCrossing, openCrossing, type CrossingRecipe } from "../generation/waterCrossings";
import "./excavationTools.css";

export function CrossingPicture({recipe=crossingDefault}:{recipe?:CrossingRecipe}) {
  const {deck,floor,bed,sea,up,down,half,portal}=crossingProfile(recipe);
  const line=(slope:typeof up)=>{
    const start=(half-slope.run-portal)*156/half;
    const side=Array.from({length:41},(_,i)=>[start-156+156*slope.run*i/40/half,-slope.at(slope.run*i/40)]);
    return [[-160,0],...side,...side.reverse().map(([x,y])=>[-x,y]),[160,0]].map(p=>p.join(",")).join(" ");
  };
  const highlight=(key:CrossingRecipe["start"])=>recipe.start===key?"#ffbd60":"#d3e3e0";
  return <svg viewBox="-160 -80 320 195" width="100%" height="100%" role="img" aria-label="Road profiles above and below the channel">
    <rect x="-160" y="-80" width="320" height="195" fill="#132a38"/>
    {recipe.shore!=="Open" && <g>
      <path d="M-160 0V-27Q-134 -59 -110 -27T-41 0M160 0V-20Q134 -56 102 -25T41 0" fill="#315950"/>
      {recipe.shore==="Wooded" ? [-147,-131,-115,-94,97,113,129,145].map((x,i)=>
        <path key={x} transform={`translate(${x} ${-5-(i%3)*4})`} d="M-8 0L0 -26L8 0Z" fill="#76a566"/>) :
        <path d="M-149 -2V-15H-129V-2 M-153 -15V-19H-125V-15 M126 -2V-14H150V-2 M133 -14V-24H138V-14" fill="#81b2ae"/>}
    </g>}
    <path d="M-160 0H-38V100H38V0H160V115H-160Z" fill="#304940"/>
    <rect x="-38" y={-sea} width="76" height={sea-bed} fill="#175875"/>
    <path d={`M-38 ${-sea}h76 M-38 ${-bed}h76`} stroke="#61b4c5" strokeWidth="2"/>
    <path d="M-18 22h36l-6 9h-22Z M-11 21v-7h12v7Z" fill="#a1c4cf" transform="translate(0 -14)"/>
    <path d={`M-38 0V${-deck}M38 0V${-deck}`} stroke="#638792" strokeWidth="4"/>
    {recipe.shore!=="Open" && <g>
      <path d="M-160 0V-27Q-134 -59 -110 -27T-41 0M160 0V-20Q134 -56 102 -25T41 0" fill="#315950"/>
      {recipe.shore==="Wooded" ? [-147,-131,-115,-94,97,113,129,145].map((x,i)=>
        <path key={x} transform={`translate(${x} ${-5-(i%3)*4})`} d="M-8 0L0 -26L8 0Z" fill="#76a566"/>) :
        <path d="M-149 -2V-15H-129V-2 M-153 -15V-19H-125V-15 M126 -2V-14H150V-2 M133 -14V-24H138V-14" fill="#81b2ae"/>}
    </g>}
    <path d="M-160 0H-38L-24 -29M160 0H38L24 -29" stroke={highlight("Lift")} fill="none" strokeWidth="3"/>
    <polyline points={line(up)} stroke={highlight("Overpass")} fill="none" strokeWidth="3"/>
    <polyline points={line(down)} stroke={highlight("Tunnel")} fill="none" strokeWidth="5"/>
    <g fill="#e9f4ef" fontSize="12" fontWeight="600" textAnchor="middle">
      <text y={-deck-9}>+{deck.toFixed(1)} m</text>
      <text y={-floor+16}>{floor.toFixed(1)} m</text>
      <text y="41">{recipe.depth} m</text>
    </g>
  </svg>;
}

export function CrossingGenerator({base,create,enter}:{
  base:WorldLayout;create:(recipe:CrossingRecipe)=>void;enter:(id:string)=>void;
}) {
  const [recipe,set]=useState(crossingDefault);
  const [review,show]=useState<{base:WorldLayout;doc:WorldLayout}|null>(null);
  const [error,fail]=useState("");
  const root=useRef<HTMLDivElement>(null);
  const shore=recipe.shore??"Marina";
  if(review && review.base!==base){show(null);fail("Map changed. Preview the shoreline again.");}
  useEffect(()=>{
    if(!review)return;
    const cancel=(e:Event)=>{e.preventDefault();show(null);};
    useValleyPreview.setState({preview:review});
    root.current?.querySelector("button")?.focus();
    window.addEventListener("avenlab:cancel-authoring",cancel);
    return ()=>{
      window.removeEventListener("avenlab:cancel-authoring",cancel);
      if(useValleyPreview.getState().preview===review)useValleyPreview.setState({preview:null});
    };
  },[review]);
  const preview=()=>{
    try{
      const doc=landscapeCrossing(base,shore);
      useLayoutStore.setState({placing:null,selected:null,view:"3d"});
      fail("");show({base,doc});
    }catch(e){fail(e instanceof Error?e.message:"Unable to preview the shoreline.");}
  };
  const apply=()=>{
    const state=useLayoutStore.getState();
    if(!review || state.doc!==review.base || useValleyPreview.getState().preview!==review)return;
    state.commit(review.doc,"Added the "+shore+" shoreline. Undo restores the original banks.");
    show(null);enter("waterfront");
  };
  if(review)return <div className="ww-route" ref={root}>
    <p className="ww-route-note">Review the {shore} shoreline in 3D. Your roads and start points stay in place.</p>
    <div className="ww-route-actions">
      <WorldButton label="Cancel shoreline preview" onPress={()=>show(null)}>Cancel</WorldButton>
      <WorldButton className="ww-primary" onPress={apply}>Apply shoreline</WorldButton>
    </div>
  </div>;
  const p=crossingProfile(recipe);
  function choices<K extends keyof CrossingRecipe>(title:string,key:K,values:CrossingRecipe[K][],unit=""){
    return <div className="ww-route-field">{title}<div className="ww-route-actions">
      {values.map(v=><WorldButton key={v} selected={recipe[key]===v} onPress={()=>{fail("");set({...recipe,[key]:v});}}>{v}{unit}</WorldButton>)}
    </div></div>;
  }
  return <div className="ww-route">
    <div style={{height:"clamp(125px,24vh,205px)"}}><CrossingPicture recipe={recipe}/></div>
    <div role="status" className="ww-route-summary"><strong>{p.clearance} m above water</strong>
      <span>{p.cover} m below bed · {p.down.run} m descent</span></div>
    {choices("Shoreline","shore",["Marina","Wooded","Open"])}
    <p className="ww-route-note">{shore==="Marina"?"Follow the west bank past the tunnel turn to the yacht docks.":
      shore==="Wooded"?"Rocky banks, meadows and pine ridges.":"Flat banks with room to build."}</p>
    {shore!=="Open" && openCrossing(base) && <>
      <WorldButton onPress={preview}>Preview shoreline</WorldButton>
      {error && <p role="alert">{error}</p>}
      <p className="ww-route-note">Preview on this map using its existing crossings. Settings below apply to new projects.</p>
    </>}
    {choices("Start on","start",["Lift","Overpass","Tunnel"])}
    {choices("Vessel height above water","airDraft",[41,60]," m")}
    {choices("Water depth","depth",[54,72]," m")}
    {choices("Maximum grade","grade",[6,8,10],"%")}
    <WorldButton className="ww-primary" onPress={()=>create(recipe)}>Create separate project</WorldButton>
    <p className="ww-route-note">The lift opens for tall vessels. Follow either bank road to the overpass or the tunnel. The diagram exaggerates height.</p>
  </div>;
}
