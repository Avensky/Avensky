import { useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { create } from "zustand";
import type { Object3D } from "three";
import { useSocialStore } from "../../store/social/socialStore";
import { stagingTestVehicle,roadMetadata } from "../stagingTestVehicles";
import { installRunningGear,readRunningGear,wheelSeats,type RunningGear } from "./trialWheels";
import { mountRallyLamps,rallyBase } from "./rallyKit";

type Kit={gear?:RunningGear; lamps?:boolean};
type Status={seats:boolean; blocked:boolean};
const kits=create<Record<string,Kit>>(()=>({}));
const status=create<Record<string,Status|undefined>>(()=>({}));
const stock:Kit={};
function read(key:string,id:string):Kit {
  if(!key)return stock;
  try {
    const item=JSON.parse(localStorage.getItem(key)??"null");
    if(item)return {gear:readRunningGear(item.gear),lamps:id===rallyBase&&item.lamps===true};
  } catch { /* A blocked store still permits session edits. */ }
  return stock;
}
export function useKitChoice(id:string) {
  const owner=useSocialStore(s=>s.view?.profile.id??s.profileOwner);
  const key=owner&&roadMetadata.has(id)?"avensky.roadKit.1."+owner+"."+id:"";
  const initial=useMemo(()=>read(key,id),[key,id]);
  const kit=kits(s=>s[key]??initial);
  const fit=status(s=>s[key]);
  function save(next:Kit){
    if(!key)return;
    kits.setState({[key]:next});
    try{
      if(next.gear||next.lamps)localStorage.setItem(key,JSON.stringify(next));
      else localStorage.removeItem(key);
    }catch{ /* Session only. */ }
  }
  return {kit,fit,save,key};
}
export function useTrialKit(root:Object3D,id:string,rolling?:Object3D){
  const {kit,key}=useKitChoice(id);
  const invalidate=useThree(s=>s.invalidate);
  const lamps=useRef<ReturnType<typeof mountRallyLamps>>(undefined);
  useLayoutEffect(()=>{
    if(!key)return;
    const car=stagingTestVehicle(id);
    if(!car || car.motion!=="ground")return;
    const seats=wheelSeats(rolling??root,car);
    const release=seats&&kit.gear?installRunningGear(seats,kit.gear):undefined;
    const set=kit.lamps?mountRallyLamps(root,id):undefined;
    lamps.current=set;
    if(!rolling){
      set?.setLights(true);
      status.setState({[key]:{seats:!!seats,blocked:!!kit.lamps&&!set}});
    }
    invalidate();
    return ()=>{
      if(!rolling)status.setState({[key]:undefined});
      lamps.current=undefined;set?.dispose();release?.();
    };
  },[key,kit,id,root,rolling,invalidate]);
  return lamps;
}
