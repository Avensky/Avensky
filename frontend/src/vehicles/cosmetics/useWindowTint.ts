import { clearGarageValue, readGarageValue } from "../../net/garageCopyContext.ts";
import { useFinishVehicle, useGarageCopyKey } from "./useGarageCopyKey";
import { editStreetFinish, useStreetLook } from "./useStreetParts";
import { useMemo } from "react";
import { create } from "zustand";
import { useSocialStore } from "../../store/social/socialStore";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES, type WindowTone } from "../../game/preview/windowTones";

const useTints = create<Record<string,WindowTone>>(()=>({}));

// Device preferences are scoped to the signed-in profile, including in the local car.
export function useWindowTint(model?: string) {
  const owner = useSocialStore(s=>s.view?.profile.id ?? s.profileOwner);
  const review = typeof window!=="undefined" && new URLSearchParams(window.location.search).has("vehicle-review");
  const vehicle = useFinishVehicle(model ?? "",review);
  const street = useStreetLook(vehicle,false);
  const key = useGarageCopyKey(review ? "" : vehicle, review && vehicle ? "avensky.tint.preview."+vehicle :
    owner && vehicle ? "avensky.tint.1."+JSON.stringify([owner,vehicle]) : "");
  const initial = useMemo(()=>{
    try {
      const value = key && readGarageValue(key,true);
      if (value && Object.hasOwn(WINDOW_TONES,value)) return value as WindowTone;
    } catch { /* Storage-denied browsers keep changes for the session. */ }
    return DEFAULT_WINDOW_TONE;
  },[key]);
  const tone = useTints(s=>s[key] ?? initial);
  function save(next:WindowTone) {
    if (!key || !Object.hasOwn(WINDOW_TONES,next) || editStreetFinish(vehicle,{tone:next})) return;
    useTints.setState({[key]:next});
    try {
      if (next===DEFAULT_WINDOW_TONE) clearGarageValue(key);
      else localStorage.setItem(key,next);
    } catch { /* Session only. */ }
  }
  return {tone:street?.tone ?? tone,save,enabled:Boolean(key)};
}
