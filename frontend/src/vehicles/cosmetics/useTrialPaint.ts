import {useKitChoice} from "./useTrialKit";
import { Mesh } from "three";
import {useWindowTint} from "./useWindowTint";
import {WINDOW_TONES} from "../../game/preview/windowTones";
import { useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { create } from "zustand";
import type { Object3D } from "three";
import { useSocialStore } from "../../store/social/socialStore";
import { roadMetadata } from "../stagingTestVehicles";
import { applyTrialPaint, finishes, type TrialStyle } from "./trialFinish";

export const factory: TrialStyle = {color:"",finish:"Gloss"};
const usePaint = create<Record<string,TrialStyle>>(()=>({}));
function read(key:string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (/^#[a-f0-9]{6}$/i.test(value?.color) && Object.hasOwn(finishes,value.finish)) return value as TrialStyle;
  } catch { /* Session-only if storage is unavailable. */ }
  return factory;
}
export function useChoice(id:string) {
  const owner = useSocialStore(s=>s.view?.profile.id ?? s.profileOwner);
  const key = owner && roadMetadata.has(id) ? "avensky.trialPaint.1."+owner+"."+id : "";
  const initial = useMemo(()=>key ? read(key) : factory,[key]);
  const choice = usePaint(s=>s[key] ?? initial);
  function change(next:TrialStyle) {
    if (!key) return;
    usePaint.setState({[key]:next});
    try {
      if (next.color) localStorage.setItem(key,JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch { /* Keep the session choice. */ }
  }
  return {choice,change,key};
}

function portraitKey(key:string, choice:TrialStyle, tone:string) {
  return JSON.stringify([key,choice.color,choice.finish,choice.design??"",tone]);
}

export function useTrialPortraitKey(id:string) {
  const {choice,key}=useChoice(id);
  const {tone}=useWindowTint(id);
  const {kit}=useKitChoice(id);
  return portraitKey(key,choice,tone)+JSON.stringify(kit);
}

export function useTrialPaint(root:Object3D,id:string) {
  const invalidate=useThree(s=>s.invalidate);
  const {choice,key}=useChoice(id);
  const {tone}=useWindowTint(id);
  useLayoutEffect(()=>{
    if (!id) return;
    const profile=WINDOW_TONES[tone];
    root.traverse(node=>{
      if (!(node instanceof Mesh)) return;
      for (const m of Array.isArray(node.material)?node.material:[node.material]) {
        if (m.userData.cabinWindow) {
          m.color.set(profile.color);
          m.opacity=profile.opacity;
        }
      }
    });
    invalidate();
  },[root,id,tone]);
  useLayoutEffect(()=>{
    if (!roadMetadata.has(id)) return;
    const restore=choice.color ? applyTrialPaint(root,id,choice) : undefined;
    invalidate();
    return restore;
  },[root,id,choice,invalidate]);
  const {kit}=useKitChoice(id);
  return portraitKey(key,choice,tone)+JSON.stringify(kit);
}

