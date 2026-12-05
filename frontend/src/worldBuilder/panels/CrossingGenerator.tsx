import { useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { crossingDefault, crossingProfile, type CrossingRecipe } from "../generation/waterCrossings";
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
    <path d="M-160 0H-38V100H38V0H160V115H-160Z" fill="#304940"/>
    <rect x="-38" y={-sea} width="76" height={sea-bed} fill="#175875"/>
    <path d={`M-38 ${-sea}h76 M-38 ${-bed}h76`} stroke="#61b4c5" strokeWidth="2"/>
    <path d="M-18 22h36l-6 9h-22Z M-11 21v-7h12v7Z" fill="#a1c4cf" transform="translate(0 -14)"/>
    <path d={`M-38 0V${-deck}M38 0V${-deck}`} stroke="#638792" strokeWidth="4"/>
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

export function CrossingGenerator({create}:{create:(recipe:CrossingRecipe)=>void}) {
  const [recipe,set]=useState(crossingDefault);
  const p=crossingProfile(recipe);
  function choices<K extends keyof CrossingRecipe>(title:string,key:K,values:CrossingRecipe[K][],unit=""){
    return <div className="ww-route-field">{title}<div className="ww-route-actions">
      {values.map(v=><WorldButton key={v} selected={recipe[key]===v} onPress={()=>set({...recipe,[key]:v})}>{v}{unit}</WorldButton>)}
    </div></div>;
  }
  return <div className="ww-route">
    <div style={{height:"clamp(125px,24vh,205px)"}}><CrossingPicture recipe={recipe}/></div>
    <div role="status" className="ww-route-summary"><strong>{p.clearance} m above water</strong>
      <span>{p.cover} m below bed · {p.down.run} m descent</span></div>
    {choices("Start on","start",["Lift","Overpass","Tunnel"])}
    {choices("Vessel height above water","airDraft",[41,60]," m")}
    {choices("Water depth","depth",[54,72]," m")}
    {choices("Maximum grade","grade",[6,8,10],"%")}
    <WorldButton className="ww-primary" onPress={()=>create(recipe)}>Create separate project</WorldButton>
    <p className="ww-route-note">The lift opens for tall vessels. Follow either bank road to the overpass or the tunnel. The diagram exaggerates height.</p>
  </div>;
}
