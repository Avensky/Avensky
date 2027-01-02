import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, Group } from "three";
import { parkedVehiclePlacement } from "./garagePlacement";
import { GARAGE_BAY_LIMIT } from "./garageServiceLayout";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { bajaDetail, isTrophyTruck, trophyFit } from "../../vehicles/tacomaBaja";
import { fitBajaCoilovers } from "../../vehicles/tools/bajaWheels";
import { normalizedWheels } from "../../vehicles/tools/normalizedWheels";
import { prepareTrialSurfaces } from "../../vehicles/tools/trialSurfaces";
import { useStreetPickup } from "../../vehicles/cosmetics/useStreetPickup";
import { useTrialPaint } from "../../vehicles/cosmetics/useTrialPaint";
import { useWorkPrint } from "../../vehicles/cosmetics/useWorkPrint";
import { disposeVehicleAsset } from "./disposeVehicleAsset";
import { loadTrialPreview } from "./loadTrialPreview";
import { garageParkingPose } from "./garageParkingCamera";
import type { CarFootprint } from "./garageParkingPhysics";
import { PreviewContactShadow } from "./PreviewContactShadow";
import { LoadingGarageVehicle } from "./GarageVehicleLoading";
import { GarageMaterialization } from "./GarageMaterialization";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";

type Props={vehicle:StagingTestVehicle;onFootprint?:(size:CarFootprint)=>void};

// Work on an owned copy. Splitting the axles on the cached driving GLB would
// leave the first world frame without wheels after leaving the shutter.
function preparePickup(vehicle:StagingTestVehicle, shell:Group) {
  const trophy=isTrophyTruck(vehicle.id,shell);
  if (vehicle.motion!=="ground" || (vehicle.id==="review-tacoma-baja"&&!trophy))
    throw Error("Could not verify the garage pickup.");
  if (trophy) fitBajaCoilovers(shell);
  const axles=new Group();
  const wheels=normalizedWheels(shell,vehicle,axles);
  if(wheels.length!==4) throw Error("Could not align the pickup wheels.");
  const group=new Group();
  group.add(shell,axles);
  const bounds=new Box3().setFromObject(group,true);
  const { offset, footprint } = parkedVehiclePlacement(bounds);
  if (footprint.width > GARAGE_BAY_LIMIT.width || footprint.height > GARAGE_BAY_LIMIT.height ||
      footprint.length > GARAGE_BAY_LIMIT.length) throw Error("Pickup does not fit the garage bay.");
  group.position.fromArray(offset);
  return {group,shell,axles,wheels,radius:trophy?trophyFit.wheelRadius:vehicle.wheelRadius,footprint};
}

type Pickup=ReturnType<typeof preparePickup>;
function PickupRig({vehicle,onFootprint,rig}:Props & {rig:Pickup}) {
  const progress=useRef(0);
  const reduced=usePreferencesStore(s=>s.reducedMotion);
  const previous=useRef({ ...garageParkingPose });
  const invalidate=useThree(s=>s.invalidate);
  const {shell,axles,footprint}=rig;
  useLayoutEffect(()=>prepareTrialSurfaces(vehicle.id,shell,axles),[vehicle.id,shell,axles]);
  const paintKey = useTrialPaint(shell, vehicle.id);
  useStreetPickup(shell, vehicle.id, paintKey, axles);
  useWorkPrint(shell,vehicle.id,true);
  useLayoutEffect(()=>{
    previous.current={...garageParkingPose};
    onFootprint?.(footprint);
    invalidate();
  },[onFootprint,footprint,invalidate]);
  useFrame((_,dt)=>{
    if (progress.current<1) {
      progress.current=reduced ? 1 : Math.min(1,progress.current+Math.min(.07,dt)*1.3);
      invalidate();
    }
    if (!onFootprint) return;
    const p=garageParkingPose, last=previous.current;
    const distance=(p.x-last.x)*Math.sin(p.yaw)+(p.z-last.z)*Math.cos(p.yaw);
    const yaw=p.yaw-last.yaw;
    const wheelAngle=Math.abs(distance)>.00001?Math.atan(3.27*Math.sin(yaw)/distance):0;
    for (const wheel of rig.wheels) {
      if (wheel.definition.steers) wheel.pivot.rotation.set(0,Math.max(-.61,Math.min(.61,wheelAngle)),0);
      if (Math.abs(distance)<1) wheel.spin.rotateX(distance/rig.radius);
    }
    Object.assign(last,p);
  },-.7);
  return <group name="garage-parked-vehicle" userData={{model:vehicle.id,tier:"full"}}>
    <primitive object={rig.group} dispose={null}/>
    <GarageMaterialization subject="vehicle" progress={progress} footprint={[footprint.width,footprint.length]} offset={[0,0]} active={!reduced}/>
    <PreviewContactShadow footprint={[footprint.width,footprint.length]}/>
  </group>;
}

export default function ParkedPickup(props:Props) {
  const {vehicle}=props;
  const [result,setResult]=useState<Pickup|Error>();
  useEffect(()=>{
    const controller=new AbortController();
    const upgrade=bajaDetail(vehicle);
    let owned:Group|undefined;
    void loadTrialPreview(upgrade?.url??vehicle.url,controller.signal,upgrade?.sha256).then(shell=>{
      if(controller.signal.aborted){disposeVehicleAsset(shell);return;}
      owned=shell;
      const rig=preparePickup(vehicle,shell);
      owned=rig.group;
      setResult(rig);
    }).catch(error=>{if(!controller.signal.aborted)setResult(error instanceof Error?error:Error("Pickup unavailable"));});
    return ()=>{controller.abort();if(owned)disposeVehicleAsset(owned);};
  },[vehicle]);
  if(result instanceof Error)throw result;
  return result?<PickupRig {...props} rig={result}/>:<LoadingGarageVehicle/>;
}
