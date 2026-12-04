import { useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { LayoutObject,WorldLayout } from "../document/layoutDocument";
import type { PassRecipe } from "../generation/mountainPass";
import { appendTransport,roadSocket } from "../generation/transport";
import { modelAsset,modelSolid,transportAssets } from "../models/modelCatalog";
import { installTransport,useTransportKit } from "../models/transportArt";
import { layoutAction,useLayoutStore } from "../state/layoutStore";

export function TransportInstaller() {
  const {kit,busy,message}=useTransportKit();
  return <>
    <p className="ww-note" role="status">{message || (busy?"Checking geometry…":kit?"Local geometry installed":"Structural preview · install geometry on this device for close views")}</p>
    {kit?<WorldButton disabled={busy} onPress={()=>void installTransport(null)}>Remove local geometry</WorldButton>:
      <label className="ww-field"><span>Avensky-Structures.zip</span>
        <input type="file" accept=".zip" disabled={busy} onChange={e=>{
          const file=e.target.files?.[0];
          if(file) void installTransport(file);
          e.target.value="";
        }}/></label>}
  </>;
}

export function SnapTransport({doc,item,focus}:{doc:WorldLayout;item:LayoutObject;focus:()=>void}) {
  const [deck,setDeck]=useState(0),[start,setStart]=useState(false),[reverse,setReverse]=useState(false);
  const [index,setIndex]=useState(0);
  const paths=item.model && modelAsset(item.model.asset)?.paths;
  if(!item.model || !item.solid || !paths || !modelSolid("floor",item.model)) return null;
  const socket=roadSocket(item,!start,deck);
  const options=transportAssets.flatMap(asset=>asset.paths?.flatMap((path,i)=>
    Math.abs(path.width-socket.width)<.025?[{asset,i}]:[])??[]);
  const next=options[index]??options[0];
  return <>
    <h3>Connect a piece · {socket.width.toFixed(2)} m</h3>
    <div className="ww-card-grid">
      {paths.length>1 && paths.map((_,i)=><WorldButton key={i} selected={deck===i} onPress={()=>{setDeck(i);setIndex(0);}}>{i?"Upper road":"Lower road"}</WorldButton>)}
      <WorldButton onPress={()=>setStart(!start)}>{start?"From start":"From end"}</WorldButton>
      <WorldButton selected={reverse} onPress={()=>setReverse(!reverse)}>{reverse?"Reversed":"Forward"}</WorldButton>
    </div>
    {next?<><p className="ww-note">{next.asset.collection} · {next.asset.label}{next.asset.paths!.length>1?(next.i?" · upper":" · lower"):""}</p>
      <div className="ww-card-grid">
        <WorldButton onPress={()=>setIndex((index+options.length-1)%options.length)}>Previous</WorldButton>
        <WorldButton onPress={()=>setIndex((index+1)%options.length)}>Next</WorldButton>
      </div>
      <WorldButton onPress={()=>layoutAction(()=>{
        const updated=appendTransport(doc,item,next.asset.id,deck,start,reverse,next.i);
        const store=useLayoutStore.getState();
        store.commit(updated,"Connected "+next.asset.label);
        store.select(updated.objects.at(-1)!.id);
        focus();
      })}>Snap to road</WorldButton></>:<p className="ww-note">No matching road width. Reset scale or build a transition.</p>}
  </>;
}

export function PassGenerator({create}:{create:(recipe:PassRecipe)=>void}) {
  const [biome,setBiome]=useState<PassRecipe["biome"]>("forest"),[levels,setLevels]=useState<1|2>(2);
  const [flicker,setFlicker]=useState(false),[seed,setSeed]=useState(41);
  return <>
    <p className="ww-note">Garage → 240 m bridge → 255 m tunnel → city crossing</p>
    <div className="ww-card-grid">
      <WorldButton onPress={()=>setSeed((seed+1)>>>0)}>Seed {seed} · Next</WorldButton>
      {(["forest","hills","desert"] as const).map((b,i)=><WorldButton key={b} selected={b===biome}
        onPress={()=>setBiome(b)}>{["Forested peaks","Rolling hills","Desert ridges"][i]}</WorldButton>)}
    </div>
    <h3>Parking</h3>
    <div className="ww-card-grid">
      <WorldButton selected={levels===1} onPress={()=>setLevels(1)}>32 spaces</WorldButton>
      <WorldButton selected={levels===2} onPress={()=>setLevels(2)}>64 · Two decks</WorldButton>
    </div>
    <WorldButton selected={flicker} onPress={()=>setFlicker(!flicker)}>{flicker?"Gentle flicker":"Steady lights"}</WorldButton>
    <WorldButton onPress={()=>create({seed,biome,levels,flicker})}>Create separate project</WorldButton>
    <TransportInstaller/>
  </>;
}
