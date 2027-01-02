import { harborId, strandId } from "../coastalEquipment";
import { mountLifeguardKit } from "../tools/lifeguardKit";
import { mountHarborPatrolKit } from "../tools/harborPatrolKit";
import { isMiata } from "../miataBase";
import type { fitMiataBody, MiataBody } from "../tools/miataBody";
import { useMiataStyle } from "./useMiataStyle";
import { clearGarageValue, readGarageValue } from "../../net/garageCopyContext.ts";
import { useFinishVehicle, useGarageCopyKey } from "./useGarageCopyKey";
import { mountLicensePlate } from "./licensePlate";
import { usePlayerPlate } from "./usePlayerPlate";
import { hidePickupProps } from "./pickupEquipment";
import { crewEquipment } from "./crewEquipment";
import { createCrewLoader, useCrewEquipment } from "./crewEquipmentLoader";
import { loadTrialPreview } from "../../game/preview/loadTrialPreview";
import { assetAvailable } from "../../assets/runtimeAssets";
import { mountCentennialBed } from "../tools/centennialBed";
import { centennialPatrolId, transportId, valleyId } from "./pickupPatrol";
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
import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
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
  return JSON.stringify([key,choice.color,choice.finish,tone,...parts,...(patrol ? ["patrol"] : []),...(street ? [street.parts] : []),
    ...(isMiata(id) ? ["mx5",body.roadster,body.cleanDeck] : [])]);
}

const crewLoader=createCrewLoader(assetAvailable(crewEquipment.url)
  ? signal=>loadTrialPreview(crewEquipment.url,signal,crewEquipment.sha256) : undefined);

export function useTrialPortraitKey(id:string) {
  const {choice,key,street,miata}=useChoice(id);
  const {tone}=useWindowTint(id);
  const portrait=usePortraitKey(id,key,choice,street?.tone ?? tone,usePatrolChoice(id).fitted,miata.body,street);
  return useCrewEquipment(crewLoader,id,street?.parts.patrol,portrait).key;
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
  const portraitKey=usePortraitKey(id,key,choice,tone,fitted,miata.body,street);
  const {scene:equipment,key:readyKey}=useCrewEquipment(crewLoader,id,patrol,portraitKey,key);
  const removed=street?.parts.removed;
  const openBed=id===centennialPatrolId && street?.parts.openBed;
  const registration=usePlayerPlate(remote?.entityId);
  const model=remote?.model ?? id;
  useLayoutEffect(()=>{
    if (model===centennialPatrolId) return mountCentennialBed(root);
  },[root,model]);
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
    if (!paintable(id) && id!==harborId && model!==strandId) return;
    const restore=choice.color ? applyTrialPaint(root,id,choice) : undefined;
    const camper=id===centennialPatrolId && root.getObjectByName("CEN_Camper");
    // Stow the rack as a unit before fitting patrol lights to the bare cab.
    // The saved rack and spare choices survive refitting the shell.
    if (camper) camper.visible=!openBed;
    const restoreProps=camper && openBed ? hidePickupProps(root,id,[...(removed ?? []),"rack"]) :
      removed && hidePickupProps(root,id,removed);
    // Fit each service vehicle’s decals over the selected finish, including the stock shell.
    const active=model===strandId ? mountLifeguardKit(root,{
      board:!removed?.includes("board"), cans:!removed?.includes("cans"),
    }) : id===harborId ? (fitted ? mountHarborPatrolKit(root) : undefined) :
      id===valleyId || id===transportId ? mountValleyAppearance(root,patrol,id===transportId) :
      fitted ? mountPatrolKit(root,id,!!choice.color) :
      patrol ? mountPickupPatrol(root,id,patrol,equipment) : undefined;
    kit.current=active;
    invalidate();
    return ()=>{
      kit.current=undefined;
      active?.dispose();
      restoreProps?.();
      if (camper) camper.visible=true;
      restore?.();
    };
  },[root,id,model,choice,invalidate,fitted,patrol,removed,equipment,openBed]);
  // A hologram or steering-rig remount can replace the fitted shell even
  // when the saved parts have not changed. set() skips an unchanged fit.
  useLayoutEffect(()=>{
    if (bodyKit?.current?.set(miata.body)) invalidate();
  });
  useFrame(({clock})=>{
    plate.current?.setNight(lights?.current ?? true);
    // Parked pickups stay idle. A driven truck also checks for detached guard mounts.
    if (patrol && ((!patrol.lightbar && !patrol.guard) || (!preview && !lights))) return;
    if (kit.current?.update(clock.elapsedTime,lights?.current ?? true,steadyPatrolLights()) && (preview || !lights))
      invalidate();
  });
  return readyKey;
}
