import { useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { parcelBlocks, parcelDefault, streetsX, streetsZ, type ParcelRecipe } from "../generation/cityParcels";
import { streetX } from "../generation/exchangeAlignment";
import { terrainOutline } from "../document/terrainGrid";
import { parcelFiles, useParcelPack } from "../scene/parcelPack";
import { useEditorPreferences } from "../state/editorPreferences";
import "./excavationTools.css";

export function ParcelPicture({recipe=parcelDefault,labels=false}:{recipe?:ParcelRecipe;labels?:boolean}) {
  const blocks=parcelBlocks(recipe);
  const diag=recipe.diagonal,west=diag?-277:-227,width=131-west;
  return <svg viewBox={west+" -434 "+width+" 242"} width="100%" height="100%" role="img"
    aria-label={diag?"Arcade Boulevard with diagonal sidewalks and infill":"Seven blocks with a southern road to Civic Center"}>
    <rect x={west} y="-434" width={width} height="242" fill="#1b303b"/>
    <g stroke="#9aaeb9" strokeWidth="10" fill="none" strokeLinecap="square">
      {streetsX.map((x,i)=><line key={x} x1={streetX(i,-416,diag)} y1="-416" x2={streetX(i,-244,diag)} y2="-244"
        stroke={diag && i===1?"#ffbe5b":undefined}/>)}
      {streetsZ.map(z=><path key={z} d={"M"+streetX(0,z,diag)+" "+z+"H"+(z===-330?"0M42 -330H110":"110")}/>)}
      <path d="M0 -244V-206" stroke="#ffbe5b"/>
    </g>
    {blocks.map(({id,pad,buildings})=>{
      const [x,,z]=pad.position,w=pad.size[0]/2,d=pad.size[2]/2;
      const corners=pad.terrain?terrainOutline(pad):[[x-w,z-d],[x+w,z-d],[x+w,z+d],[x-w,z+d]];
      return <g key={id}>
      <polygon points={corners.join(" ")} fill="#52656a"/>
      {recipe.furnished && [0,1].map(i=><line key={i}
        x1={corners[i][0]+(i?-1.35:1.35)} y1={z-d+2} x2={corners[3-i][0]+(i?-1.35:1.35)} y2={z+d-2}
        stroke="#9fce78" strokeWidth="3.5" strokeLinecap="round" strokeDasharray=".1 14"/>)}
      {buildings.map(o=><g key={o.id} transform={"translate("+o.position[0]+" "+o.position[2]+") rotate("+(-o.yaw)+")"}>
        {o.parts.filter(p=>p.solid!==false).map((p,k)=><rect key={k}
          x={(p.position[0]-p.size[0]/2)*o.size[0]} y={(p.position[2]-p.size[2]/2)*o.size[2]}
          width={p.size[0]*o.size[0]} height={p.size[2]*o.size[2]} fill={o.piece==="parcel-shop" || o.piece==="parcel-infill"?o.color:"#75c4b9"}/>)}
      </g>)}
    </g>})}
    {labels && <g fontWeight="bold" fontSize="13" fill="#e8f4f3">
      <text x="-209" y="-212">Civic Center</text><path d="M-8 -215H8L0 -202Z" fill="#ffbe5b"/>
      <circle cx="0" cy={recipe.start==="street"?-278:-210} r="6" fill="#ffbe5b" stroke="#142931" strokeWidth="2"/>
    </g>}
  </svg>;
}

export function ParcelGenerator({create}:{create:(recipe:ParcelRecipe)=>void}) {
  const [choices,set]=useState(parcelDefault);
  const input=useRef<HTMLInputElement>(null);
  const {files,walls}=useParcelPack();
  const recipe={...choices,split:!files || !!files[5]};
  const [busy,check]=useState(false),[error,report]=useState("");
  const low=useEditorPreferences(s=>s.detail==="low");
  async function load(file:File){
    check(true);report("");
    try{useParcelPack.setState({files:await parcelFiles(file)});}
    catch(e){report(e instanceof Error?e.message:"Could not load the parcel pack.");}
    finally{check(false);}
  }
  return <div className="ww-route">
    <div style={{height:"clamp(134px,27vh,231px)"}}><ParcelPicture recipe={recipe} labels/></div>
    <div className="ww-route-summary"><strong>{recipe.split?7:5} building units</strong><span>{4*recipe.shops} shops · {32*(recipe.below+1)} bays</span></div>
    <div className="ww-route-field">Street layout
      <div className="ww-route-actions">
        <WorldButton selected={!recipe.diagonal} onPress={()=>set({...recipe,diagonal:false})}>Grid</WorldButton>
        <WorldButton selected={!!recipe.diagonal} onPress={()=>set({...recipe,diagonal:true})}>Diagonal</WorldButton>
      </div>
      {recipe.diagonal && <span>Arcade Boulevard · 17° · 15 extra buildings</span>}
    </div>
    <div className="ww-route-field">Storefronts
      <div className="ww-route-actions">{([2,3,4] as const).map(shops=>
        <WorldButton key={shops} selected={recipe.shops===shops} onPress={()=>set({...recipe,shops})}>{4*shops} shops</WorldButton>)}</div>
      <div className="ww-route-actions">
        <WorldButton onPress={()=>set({...recipe,seed:(recipe.seed-1)>>>0})}>Previous mix</WorldButton>
        <WorldButton onPress={()=>set({...recipe,seed:(recipe.seed+1)>>>0})}>Next mix</WorldButton>
      </div>
    </div>
    <div className="ww-route-field">Start · Mix {recipe.seed}
      <div className="ww-route-actions">
        <WorldButton selected={recipe.start==="street"} onPress={()=>set({...recipe,start:"street"})}>Exchange</WorldButton>
        <WorldButton selected={recipe.start==="garage"} onPress={()=>set({...recipe,start:"garage"})}>Basement</WorldButton>
      </div>
    </div>
    <div className="ww-route-field">Civic Center parking
      <div className="ww-route-actions">{([1,2] as const).map(below=>
        <WorldButton key={below} selected={recipe.below===below} onPress={()=>set({...recipe,below})}>{below===1?"B1":"B1 + B2"}</WorldButton>)}</div>
    </div>
    <div className="ww-route-field">Sidewalks
      <div className="ww-route-actions">
        <WorldButton selected={!!recipe.furnished} onPress={()=>set({...recipe,furnished:true})}>Furnished</WorldButton>
        <WorldButton selected={!recipe.furnished} onPress={()=>set({...recipe,furnished:false})}>Clear</WorldButton>
      </div>
    </div>
    <div className="ww-route-field">Optional local buildings
      <input hidden type="file" accept=".zip" ref={input} aria-label="Exchange parcel pack" onChange={e=>{
        const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void load(file);
      }}/>
      <WorldButton disabled={busy} onPress={()=>input.current?.click()}>{busy?"Checking files…":files?"Change parcel ZIP":"Load parcel ZIP"}</WorldButton>
      {files && <div className="ww-route-actions">
        <WorldButton selected={walls} onPress={()=>useParcelPack.setState({walls:!walls})}>Inset walls</WorldButton>
        <WorldButton disabled={busy} onPress={()=>{useParcelPack.setState({files:null});report("");}}>Remove pack</WorldButton>
      </div>}
      <span role="status">{error || (files?(recipe.split?"Seven units ready · This tab only":"Original five groups · This tab only"):"Load Exchange-Streets.zip for seven units or Exchange-Parcels.zip for five. Reattach after refresh.")}</span>
      {files && low && <WorldButton onPress={()=>useEditorPreferences.getState().setDetail("auto")}>Enable model detail</WorldButton>}
    </div>
    <WorldButton className="ww-primary" disabled={busy} onPress={()=>create(recipe)}>Create separate project</WorldButton>
    <p className="ww-route-note">{recipe.split?"Crown and Flatiron each have two movable sections.":"The original pack keeps Crown and Flatiron joined."} The gold road leads to the garage.</p>
  </div>;
}
