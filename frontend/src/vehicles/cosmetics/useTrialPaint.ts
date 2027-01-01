import { isMiata } from "../miataBase";
import type { fitMiataBody, MiataBody } from "../tools/miataBody";
import { useMiataStyle } from "./useMiataStyle";
import { clearGarageValue, readGarageValue } from "../../net/garageCopyContext.ts";
import { useFinishVehicle, useGarageCopyKey } from "./useGarageCopyKey";
import { mountLicensePlate } from "./licensePlate";
import { usePlayerPlate } from "./usePlayerPlate";
import { hidePickupProps } from "./pickupEquipment";
import { crewEquipment, needsCrewEquipment } from "./crewEquipment";
import { loadTrialPreview } from "../../game/preview/loadTrialPreview";
import { portraitRevision } from "../../game/preview/familyPortrait";
import { assetAvailable } from "../../assets/runtimeAssets";
import { transportId, valleyId } from "./pickupPatrol";
import { mountValleyAppearance } from "../tools/valleyAppearance";
import { mountPickupPatrol } from "../tools/borderPatrol";
import { mountPatrolKit } from "../tools/patrolKit";
import { steadyPatrolLights } from "../tools/usePatrolBar";
import { usePatrolChoice } from "./usePatrolChoice";
import { editStreetFinish, useStreetLook } from "./useStreetParts";
import { type StreetLook } from "./streetParts";
import { Mesh } from "three";
import { useWrxRallyChoice } from "./useWrxRally";
import { rallyParts } from "./wrxRallyChoice";
import {useWindowTint} from "./useWindowTint";
import {WINDOW_TONES} from "../../game/preview/windowTones";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { create } from "zustand";
import type { Object3D } from "three";
import { useSocialStore } from "../../store/social/socialStore";
import { roadMetadata, stagingTestVehicle, workshopMetadata } from "../stagingTestVehicles";
import { applyTrialPaint, finishes, type TrialStyle } from "./trialFinish";

export const factory: TrialStyle = {color:"",finish:"Gloss"};
const usePaint = create<Record<string,TrialStyle>>(()=>({}));
export const paintable = (id: string) => id === "stage-supra-1998" || roadMetadata.has(id) || workshopMetadata.has(id);
function read(key:string) {
  try {
    const value = JSON.parse(readGarageValue(key,true) ?? "null");
    if (/^#[a-f0-9]{6}$/i.test(value?.color) && Object.hasOwn(finishes,value.finish)) return value as TrialStyle;
  } catch { /* Session-only if storage is unavailable. */ }
  return factory;
}
export function useChoice(id:string, preview=false) {
  const owner = useSocialStore(s=>s.view?.profile.id ?? s.profileOwner);
  const review = typeof window!=="undefined" && new URLSearchParams(window.location.search).has("vehicle-review");
  const vehicle = useFinishVehicle(id,review);
  const street = useStreetLook(vehicle,preview);
  const key = useGarageCopyKey(review ? "" : vehicle, !paintable(id) ? "" : review ? "avensky.trialPaint.preview."+vehicle :
    owner ? "avensky.trialPaint.1."+owner+"."+vehicle : "");
  const initial = useMemo(()=>key ? read(key) : factory,[key]);
  const choice = usePaint(s=>s[key] ?? initial);
  function change(next:TrialStyle) {
    if (!key || editStreetFinish(vehicle,{paint:next})) return;
    usePaint.setState({[key]:next});
    try {
      if (next.color) localStorage.setItem(key,JSON.stringify(next));
      else clearGarageValue(key);
    } catch { /* Keep the session choice. */ }
  }
  const miata = useMiataStyle(id,key);
  return {choice:street?.paint ?? choice,change,key,street,miata};
}

function usePortraitKey(id:string, key:string, choice:TrialStyle, tone:string, patrol:boolean, body:MiataBody, street?:StreetLook) {
  const rally = useWrxRallyChoice(id);
  const parts = rallyParts.filter(part => rally.choice[part]);
  return JSON.stringify([portraitRevision(id),key,choice.color,choice.finish,tone,...parts,...(patrol ? ["patrol"] : []),...(street ? [street.parts] : []),
    ...(isMiata(id) ? ["mx5",body.roadster,body.cleanDeck] : [])]);
}

export function useTrialPortraitKey(id:string) {
  const {choice,key,street,miata}=useChoice(id);
  const {tone}=useWindowTint(id);
  return usePortraitKey(id,key,choice,street?.tone ?? tone,usePatrolChoice(id).fitted,miata.body,street);
}

// The garage, parked rig and local driver can coexist. Decode this optional
// pack once, and leave a failed request retryable on the next selection.
let policeSource:Promise<Object3D> | undefined;
function useCrewEquipment(selected:boolean) {
  const [source,setSource]=useState<Object3D>();
  useEffect(()=>{
    if (!selected || source || !assetAvailable(crewEquipment.url)) return;
    let current=true;
    policeSource ??= loadTrialPreview(crewEquipment.url,AbortSignal.timeout(30000),crewEquipment.sha256)
      .catch(error=>{ policeSource=undefined; throw error; });
    void policeSource.then(scene=>{ if (current) setSource(scene); },
      ()=>{ /* Other slots stay available if the optional pack fails. */ });
    return ()=>{current=false;};
  },[selected,source]);
  return selected ? source : undefined;
}

export function useTrialPaint(root:Object3D,id:string,lights?:RefObject<boolean>,
  remote?: { model: string; entityId: string }, preview=false, bodyKit?: RefObject<ReturnType<typeof fitMiataBody>>) {
  const {fitted}=usePatrolChoice(id);
  const kit=useRef<ReturnType<typeof mountPatrolKit>>(undefined);
  const invalidate=useThree(s=>s.invalidate);
  const {choice,key,street,miata}=useChoice(id,preview);
  const {tone:savedTone}=useWindowTint(id);
  const tone=street?.tone ?? savedTone;
  const patrol=street?.parts.patrol;
  const police=needsCrewEquipment(id,patrol);
  const equipment=useCrewEquipment(police);
  const removed=street?.parts.removed;
  const registration=usePlayerPlate(remote?.entityId);
  const model=remote?.model ?? id;
  const plate=useRef<ReturnType<typeof mountLicensePlate>>(undefined);
  useLayoutEffect(()=>{
    const road = roadMetadata.get(model);
    const vehicle = stagingTestVehicle(model);
    const trialRoad = road ? road.kind !== "Motorcycle" : workshopMetadata.has(model) ||
      !!vehicle && vehicle.motion === "ground" && !vehicle.transform && model !== "stage-zbl-excavator";
    const fitted = mountLicensePlate(root, model === "stage-supra-1998" ? "supra-1998" : model,
      { plateText:registration }, trialRoad);
    if (!fitted) return;
    plate.current=fitted;
    invalidate();
    return ()=>{
      fitted.dispose();
      plate.current=undefined;
    };
  },[root,model,registration,invalidate]);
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
  },[root,id,tone,invalidate]);
  useLayoutEffect(()=>{
    if (!paintable(id)) return;
    const restore=choice.color ? applyTrialPaint(root,id,choice) : undefined;
    const restoreProps=removed && hidePickupProps(root,id,removed);
    // Fit each service vehicle’s decals over the selected finish, including the stock shell.
    const active=id===valleyId || id===transportId ? mountValleyAppearance(root,patrol,id===transportId) :
      fitted ? mountPatrolKit(root,id,!!choice.color) :
      patrol ? mountPickupPatrol(root,id,patrol,equipment) : undefined;
    kit.current=active;
    invalidate();
    return ()=>{
      kit.current=undefined;
      active?.dispose();
      restoreProps?.();
      restore?.();
    };
  },[root,id,choice,invalidate,fitted,patrol,removed,equipment]);
  // A hologram or steering-rig remount can replace the fitted shell even
  // when the saved parts have not changed. set() skips an unchanged fit.
  useLayoutEffect(()=>{
    if (bodyKit?.current?.set(miata.body)) invalidate();
  });
  useFrame(({clock})=>{
    plate.current?.setNight(lights?.current ?? true);
    // Parked pickups stay idle. A driven truck also checks for detached guard mounts.
    if (patrol && ((!patrol.lightbar && !patrol.guard) || (!preview && !lights))) return;
    if (kit.current?.update(clock.elapsedTime,lights?.current ?? true,steadyPatrolLights()) && !lights)
      invalidate();
  });
  const portraitKey=usePortraitKey(id,key,choice,tone,fitted,miata.body,street);
  return police && !equipment ? "" : portraitKey;
}

