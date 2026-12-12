import { useState } from "react";
import { initialFinish, materials, paintable, paintFaces, validFinish, type Finish, type Faces } from "../document/roomFinishes";
import type { LayoutObject, WorldLayout } from "../document/layoutDocument";
import { layoutAction, useLayoutStore } from "../state/layoutStore";

const storageKey="avensky.room-finishes.v1";
function saved():Finish[]{
  try {
    const data=JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(data)?data.filter(validFinish).slice(0,12):[];
  } catch { return []; }
}
function label(item:LayoutObject, side:keyof Faces){
  return item.piece==="wall" ? side==="front"?"Front (+Z)":"Back (−Z)" : side==="front"?"Floor (top)":"Ceiling (underside)";
}
export function RoomPaint({doc,item}:{doc:WorldLayout;item:LayoutObject}){
  const [face,setFace]=useState<keyof Faces>(item.piece==="ceiling"?"back":"front");
  const [palette,setPalette]=useState(saved);
  const [notice,setNotice]=useState("");
  const [others,setOthers]=useState<Record<string,keyof Faces>>({});
  const finish=item.finishes?.[face] ?? {...initialFinish,tint:item.color};
  const candidates=doc.objects.filter(o=>o.id!==item.id && paintable(o) && !o.locked);
  function apply(value?:Finish,batch=false){
    const targets=new Map<string,keyof Faces>();
    if(batch) for(const o of candidates) if(Object.hasOwn(others,o.id)) targets.set(o.id,others[o.id]);
    targets.set(item.id,face);
    layoutAction(()=>useLayoutStore.getState().commit(paintFaces(doc,targets,value),"Updated "+targets.size+" surface(s)"));
  }
  function save(next:Finish[]){
    try { localStorage.setItem(storageKey,JSON.stringify(next));setPalette(next);setNotice("Palette saved on this device."); }
    catch { setNotice("This browser could not save the palette."); }
  }
  return <fieldset disabled={item.locked} style={{minWidth:0,display:"grid",gap:8}}>
    <legend>Surface paint</legend>
    <label>Side <select value={face} onChange={e=>setFace(e.target.value as keyof Faces)}>
      {(["front","back"] as const).map(side=><option key={side} value={side}>{label(item,side)}</option>)}
    </select></label>
    <label>Finish <select value={finish.material} onChange={e=>apply({...finish,material:e.target.value as Finish["material"],tint:item.finishes?.[face]?finish.tint:"#ffffff"})}>
      {materials.map(m=><option key={m} value={m}>{m}</option>)}
    </select></label>
    <label>Tint <input type="color" value={finish.tint} onChange={e=>apply({...finish,tint:e.target.value})}/></label>
    {([["scale","Repeat (m)",.25,8,.25],["angle","Rotation (°)",0,360,15],["roughness","Roughness",0,1,.05]] as const).map(([key,title,min,max,step])=>
      <label key={key}>{title} · {finish[key]}<br/><input type="range" min={min} max={max} step={step} value={finish[key]}
        onChange={e=>apply({...finish,[key]:Number(e.target.value)})}/></label>)}
    <button type="button" onClick={()=>apply()}>Reset this side</button>
    <button type="button" onClick={()=>save([finish,...palette].slice(0,12))}>Save finish</button>
    {notice && <small role="status">{notice}</small>}
    {palette.map((f,i)=><div key={i}>
      <button type="button" onClick={()=>apply(f)} style={{borderLeft:"10px solid "+f.tint}}>{f.material} · {f.tint}</button>
      <button type="button" aria-label={"Remove finish "+(i+1)} onClick={()=>save(palette.filter((_,j)=>j!==i))}>×</button>
    </div>)}
    <details><summary>Copy from another surface</summary>
      {candidates.map(o=><div key={o.id}>{(["front","back"] as const).map(side=>
        <button key={side} type="button" onClick={()=>apply(o.finishes?.[side] ?? {...initialFinish,tint:o.color})}>{o.name} · {label(o,side)}</button>)}</div>)}
    </details>
    <details><summary>Paint a room</summary>
      <p>Choose the inward side of each additional panel.</p>
      {candidates.map(o=><label key={o.id} style={{display:"block"}}>{o.name}
        <select value={Object.hasOwn(others,o.id)?others[o.id]:""} onChange={e=>{
          const next={...others};
          if(e.target.value) Object.defineProperty(next,o.id,{value:e.target.value,enumerable:true,configurable:true});
          else delete next[o.id];
          setOthers(next);
        }}><option value="">Skip</option><option value="front">{label(o,"front")}</option><option value="back">{label(o,"back")}</option></select>
      </label>)}
      <button type="button" onClick={()=>apply(finish,true)}>Apply to chosen surfaces</button>
    </details>
  </fieldset>;
}
