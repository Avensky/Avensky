import { clearGarageValue, readGarageValue } from "../../net/garageCopyContext.ts";
import { useGarageCopyKey } from "./useGarageCopyKey";
import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { Object3D } from "three";
import { create } from "zustand";
import { useSocialStore } from "../../store/social/socialStore";
import { garageWrap } from "./garageStyles";
import { acquireGaragePrint } from "./garageWrap";
import { printCrop } from "./printCrop";
import { supportsWorkPrint, workPanels } from "./workPanel";
import { applyWorkPrint } from "./workPrint";

type Choice = { art:string; crop:string };
type Report = { id:string; sides:number; failed:boolean };
const usePrints=create<{ choices:Record<string,Choice>; report?:Report }>(()=>({choices:{}}));
const blank={art:"",crop:"centerpiece"};
function read(key:string) {
  try {
    const value=JSON.parse(readGarageValue(key,true) ?? "null");
    if(garageWrap(value?.art) && printCrop(value.crop)!=="factory")return value as Choice;
  } catch { /* Storage may be disabled. */ }
  return blank;
}

// Trial vehicles don't have account loadout slots. Scope local graphics to
// the current player and vehicle. Never send trial ids through hero saves.
function useChoice(id:string){
  const owner=useSocialStore(s=>s.view?.profile.id??s.profileOwner);
  const key=useGarageCopyKey(id,owner && supportsWorkPrint(id) ? "avensky.workPrint.1."+owner+"."+id : "");
  const stored=useMemo(()=>key ? read(key) : blank,[key]);
  const choice=usePrints(s=>s.choices[key]??stored);
  function change(next:Choice){
    if(!key)return;
    usePrints.setState(s=>({choices:{...s.choices,[key]:next}}));
    try {
      if(next.art)localStorage.setItem(key,JSON.stringify(next));
      else clearGarageValue(key);
    } catch { /* Retain the session selection. */ }
  }
  return {choice, change};
}

export function useWorkControls(id:string) {
  const report=usePrints(s=>s.report?.id===id?s.report:undefined);
  return {...useChoice(id),report};
}

export function useWorkPrint(root:Object3D,id:string,preview:boolean) {
  const invalidate=useThree(s=>s.invalidate);
  const {choice:{art,crop}}=useChoice(id);
  const enabled=supportsWorkPrint(id) && (preview || !!art);
  // Inspect after the trial surface repairs. Reuse the geometry fit while
  // the player switches images and shapes.
  const fitted=useRef<ReturnType<typeof workPanels>>([]);
  useLayoutEffect(()=>{
    fitted.current=enabled ? workPanels(root,id) : [];
    return ()=>{ fitted.current=[]; };
  },[enabled,root,id]);
  useLayoutEffect(()=>{
    if(!enabled)return;
    const panels=fitted.current;
    const report={id,sides:panels.length,failed:false};
    if(preview)usePrints.setState({report});
    let active=true, release:(()=>void)|undefined;
    const design=garageWrap(art);
    const handle=panels.length && design ? acquireGaragePrint(design.url) : undefined;
    void handle?.image.then(texture=>{
      if(!active)return;
      release=applyWorkPrint(panels,texture,art,crop);
      invalidate();
    },()=>{
      if(active && preview)usePrints.setState({report:{...report,failed:true}});
    });
    return ()=>{
      active=false;
      if(preview && usePrints.getState().report?.id===id)usePrints.setState({report:undefined});
      release?.();
      handle?.release();
      invalidate();
    };
  },[enabled,root,id,art,crop,invalidate,preview]);
}
