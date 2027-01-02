import { harborId, harborPatrol } from "../coastalEquipment";
import { clearGarageValue, readGarageValue } from "../../net/garageCopyContext.ts";
import { useGarageCopyKey } from "./useGarageCopyKey";
import { useMemo } from "react";
import { create } from "zustand";
import { stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useSocialStore } from "../../store/social/socialStore";
import { patrolKits } from "../tools/patrolKit";

const useKits = create<Record<string,boolean>>(()=>({}));

export function usePatrolChoice(id:string) {
  const owner=useSocialStore(s=>s.view?.profile.id ?? s.profileOwner);
  const kit=id===harborId ? harborPatrol : patrolKits.get(id);
  const key=useGarageCopyKey(id,owner && kit ? "avensky.patrol.1."+JSON.stringify([owner,id]) : "");
  const initial=useMemo(()=>{
    if(!kit) return false;
    if(!key && stagingAssetsEnabled && typeof window!=="undefined"){
      const query=new URLSearchParams(window.location.search);
      return query.get("vehicle-review")===id && query.get("patrol")==="1";
    }
    try { return !!key && readGarageValue(key,true)==="1"; }
    catch { return false; }
  },[id,key,kit]);
  const fitted=useKits(s=>s[key] ?? initial);
  function change(next:boolean){
    if(!key)return;
    useKits.setState({[key]:next});
    try {
      if (next) localStorage.setItem(key,"1");
      else clearGarageValue(key);
    } catch { /* Keep the session choice when storage is unavailable. */ }
  }
  return {kit,key,fitted,change};
}
