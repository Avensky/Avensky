import { frameRim, previewWheelDetail } from "./previewWheelDetail";
import { prepareParkedTires } from "../../vehicles/tools/packedRoadWheels.ts";
import { fitMiataBody } from "../../vehicles/tools/miataBody";
import { fitMiataCabin } from "../../vehicles/tools/miataCabin";
import { isMiata } from "../../vehicles/miataBase";
import { isElectraGlide } from "../../vehicles/electraFleet";
import { bindKickstand } from "../../vehicles/tools/electraKickstand";
import { mountAmbulanceRoadLamps } from "../../vehicles/emergency/ambulanceRoadLamps";
import { isEmsVan } from "../../vehicles/emergency/emergencyLenses";
import municipalModels from "../../../scripts/staging-municipal-previews.json" with { type: "json" };
import { inspectionBeams } from "../../vehicles/ems/beams";
import { reviewBeamMounts } from "../../vehicles/tools/reviewLamps";
import { mountVehicleBeacons } from "../../vehicles/ems/optics";
import { emergencyFrame } from "../../vehicles/emergency/emergencySignals";
import { equipmentBounds } from "../../vehicles/tools/cargoEquipment";
import { useEquipmentPreview } from "./useEquipmentPreview";
import { fitParkedPandem, pandemId } from "../../vehicles/tools/pandemWheels";
import { model3Upgrade } from "../../vehicles/model3Upgrade";
import { fitWreckerPaint } from "../../vehicles/tools/wreckerPaint";
import { fitWreckerBumper } from "../../vehicles/tools/wreckerBumper";
import { fitWreckerLamps } from "../../vehicles/tools/wreckerLamps";
import { mountRecoveryBar } from "../../vehicles/tools/wreckerBar";
import truckPreviews from "../../../scripts/staging-truck-previews.json" with { type: "json" };
import { buildLabel, fleetFamilyLabel } from "../../vehicles/fleetFamilies";
import { bajaDetail, isTrophyTruck, trophyFit } from "../../vehicles/tacomaBaja";
import { fitBajaCoilovers } from "../../vehicles/tools/bajaWheels";
import { suspensionRig } from "./suspensionRig";
import { observeSuspension, suspensionView } from "./suspensionPreview";
import { prepareWorkshopHubs } from "../../vehicles/tools/workshopHubs";
import { fitWheelWells } from "../../vehicles/tools/wheelWell";
import {cabinPower, wheelExposure} from "./fleetLighting";
import {garageAlloy} from "./garageAlloy";
import {inspectionHood} from "../../vehicles/engine/inspectionHood";
import {enginePose,trialEngine} from "../../vehicles/engine/enginePose";
import {buildHardware} from "../../vehicles/engine/engineHardware";
import {vehicleDetailViews} from "./vehicleDetailViews";
import {storageFor} from "./vehicleStorage";
import { useRallyEquipment } from "../../vehicles/cosmetics/useRallyEquipment";
import { useStreetPickup } from "../../vehicles/cosmetics/useStreetPickup";
import { useTrialPaint } from "../../vehicles/cosmetics/useTrialPaint";
import { trialDisplayScale } from "./workshopFraming";
import { stagingModelScale } from "../../vehicles/stagingModelScale";
import { hasCargoFit } from "../../vehicles/nitrousFits";
import { useKits } from "../../vehicles/nitrousInventory.ts";
import { usePatrolBar, steadyPatrolLights } from "../../vehicles/tools/usePatrolBar";
import { useFrame, useThree } from "@react-three/fiber";
import { capturePatrolPortrait, fleetPortraitReady } from "./patrolPortrait";
import { patrolId, usePatrolPortrait } from "./patrolPortraitStore";
import { useWorkPrint } from "../../vehicles/cosmetics/useWorkPrint";
import { useCabinLayout } from "../heroes/cabinLayout";
import { fitCabin } from "./cabinMount";
import { needsProjection, projectShowroomModel } from "./showroomProjection";
import { settleFleetPreview, useVehicleBrowsePreview } from "./vehicleBrowsePreviewStore";
import { usePreviewPaint } from "./usePreviewPaint";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box3, Vector3, type Group } from "three";
import { prepareGaragePointLights } from "./garagePointLights";
import { loadTrialPreview } from "./loadTrialPreview";
import { disposeVehicleAsset } from "./disposeVehicleAsset";
import { prepareHarborRib } from "../../vehicles/harborRibModel";
import { useGarageDiagnostics } from "./garageDiagnosticsStore";
import { SERVICE_BRAKE_LAMP } from "../../vehicles/tools/roadLensData";
import { fitFleetPopups } from "../../vehicles/tools/fleetPopups";
import { prepareReviewLampDraw } from "../../vehicles/tools/reviewLampDraw";
import { VehicleFlags } from "../../store/input/protocol/inputMasks";
import { prepareTrialSurfaces } from "../../vehicles/tools/trialSurfaces";
import { BusCabin } from "../../vehicles/bus/BusCabin";
import { busId } from "../../net/busSnapshot";
import centers from "./roadCenters.json";
import { roadMetadata, workshopMetadata, type StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { VehicleDragVolume } from "./PreviewTurntable";

async function loadInspection(vehicle: StagingTestVehicle, signal: AbortSignal) {
  const upgrade = model3Upgrade(vehicle) ?? bajaDetail(vehicle);
  if (upgrade) {
    try {
      return await loadTrialPreview(upgrade.url, signal, upgrade.sha256);
    } catch {
      signal.throwIfAborted();
    }
  }
  return loadTrialPreview(vehicle.url, signal);
}

export function GarageFleetPreview({ vehicle }: { vehicle: StagingTestVehicle }) {
  const illustrated = useVehicleBrowsePreview(state => state.fleetIllustration);
  const [loaded, setLoaded] = useState<{vehicle:StagingTestVehicle;illustrated:boolean;scene:Group}>();
  useEffect(() => {
    const controller = new AbortController();
    let owned: Group | undefined;
    const request = illustrated
      ? import("./fleetMiniature").then(({ fleetMiniature }) => {
          controller.signal.throwIfAborted();
          return fleetMiniature(vehicle);
        })
      : loadInspection(vehicle, controller.signal);
    request.then(result => {
      if (controller.signal.aborted) return disposeVehicleAsset(result);
      // The turntable owns this new scene. Set its parked attitude before
      // React measures its bounds or publishes it to preview consumers.
      if (!illustrated && isElectraGlide(vehicle.id)) {
        const stand = bindKickstand(result);
        if (stand) {
          stand.setProgress(1);
          result.rotation.set(stand.parked.pitchRad, 0, stand.parked.rollRad);
          result.position.y = stand.parked.heightM;
        }
      }
      owned = result;
      setLoaded({vehicle,illustrated,scene:result});
    }, () => {
      if (!controller.signal.aborted) settleFleetPreview(vehicle, "failed");
    });
    return () => {
      controller.abort();
      if (owned) disposeVehicleAsset(owned);
    };
  }, [vehicle, illustrated]);
  // Never publish a previous selection's geometry under the incoming vehicle ID.
  return loaded?.vehicle===vehicle && loaded.illustrated===illustrated ? <TrialDisplay vehicle={vehicle} scene={loaded.scene} illustrated={illustrated} /> : null;
}

function TrialDisplay({ vehicle, scene, illustrated }: { vehicle: StagingTestVehicle; scene: Group; illustrated: boolean }) {
  const renderer = useThree(s=>s.gl), world = useThree(s=>s.scene);
  const painted = usePreviewPaint();

  // Reserve the full lift arc only in the equipment inspector. Keep the
  // stowed truck at normal size in the picker and in its portrait.
  const liftRoom = useVehicleBrowsePreview(s => s.inspecting && vehicle.id === "review-fire-engine");
  const display = useMemo(() => {
    const model = !illustrated && vehicle.id === "stage-harbor-rib" ? prepareHarborRib(scene) : scene;
    const archiveSupra = !illustrated && vehicle.id === "stage-supra-1998";
    if (!illustrated) prepareParkedTires(model,vehicle.id);
    if (archiveSupra) prepareWorkshopHubs(model, "supra-1998");
    // These centers were measured in scene coordinates alongside the portraits.
    // A new file digest always falls back to the exact geometry scan.
    const row = !illustrated && !archiveSupra ? roadMetadata.get(vehicle.id) : undefined;
    const trophy = !!row && isTrophyTruck(vehicle.id, model);
    const center = trophy ? trophyFit.center : row && (centers as Record<string, number[]>)[row.sha256];
    // The truck loader verifies the digest before parsing the model. The
    // fitted municipal meshes are centered on the ground in game metres.
    const fixed = !illustrated && municipalModels.find(r => r.id === vehicle.id && r.url === vehicle.url);
    const bounds = fixed
      ? new Box3().setFromCenterAndSize(new Vector3(0, fixed.dimensions[1] / 2, 0), new Vector3().fromArray(fixed.dimensions))
      : row && center
      ? new Box3().setFromCenterAndSize(new Vector3().fromArray(center), new Vector3().fromArray(trophy ? trophyFit.dimensions : row.dimensions))
      : new Box3().setFromObject(model, true);
    const envelope = illustrated || (fixed && !liftRoom) ? bounds : equipmentBounds(bounds, vehicle.id);
    const size = envelope.getSize(new Vector3());
    if (bounds.isEmpty() || !Number.isFinite(size.lengthSq()) || !size.lengthSq()) throw Error("Invalid model dimensions");
    // A tall mast or a wide wing must clear the pad throughout a turn.
    const diameter = Math.hypot(size.x, size.z);
    // Reduced illustrations are already built from world dimensions.
    const modelScale = illustrated ? 1 : stagingModelScale(vehicle.id);
    const framingScale = trialDisplayScale(diameter * modelScale,size.y * modelScale);
    const scale = modelScale * framingScale;
    const halfHeight = size.y * scale / 2;
    const showroomBounds = { radius: diameter * scale / 2, halfHeight, centerY: halfHeight };
    const offset = envelope.getCenter(new Vector3()).multiplyScalar(-scale);
    offset.y = -bounds.min.y * scale;
    return { model, scale, framingScale, modelScale, offset, bounds, showroomBounds, archiveSupra, trophy };
  }, [scene, vehicle.id, vehicle.url, illustrated, liftRoom]);
  useLayoutEffect(() => {
    if (!painted) return;
    // A failed No. 27 download can still display the older donor. Keep its
    // original name and length unless the suspended trophy rig is present.
    settleFleetPreview(vehicle, "ready", display.trophy ? {
      name: fleetFamilyLabel(vehicle.id) + " · " + buildLabel(vehicle.id),
      length: trophyFit.dimensions[2],
    } : undefined);
  }, [vehicle, painted, display.trophy]);
  const road=roadMetadata.get(vehicle.id);
  const pickup=workshopMetadata.has(vehicle.id);
  const view=useVehicleBrowsePreview(s=>s.inspecting?s.inspectionView:"Exterior");
  const cabin=useRef({value:0});
  useLayoutEffect(()=>{
    cabin.current.value=view==="Exterior" && vehicle.id!=="review-wrangler-adventure-rubicon" ? 1 : 0;
  },[view,vehicle.id]);
  const hologram = illustrated || storageFor(vehicle)!=="Garage" || display.framingScale < 1 || needsProjection(vehicle.dimensions);
  const invalidate = useThree(s => s.invalidate);
  // Keep the measured light overlay separate from the original showroom
  // meshes. Paint, inspection and disposal operate on the source alone.
  const lampMount = useRef<Group>(null);
  const beamDraw = useRef<ReturnType<typeof inspectionBeams>>(undefined);
  const bodyKit = useRef<ReturnType<typeof fitMiataBody>>(undefined);
  const cabinRig = useRef<ReturnType<typeof fitMiataCabin>>(undefined);
  const popups = useRef<ReturnType<typeof fitFleetPopups>>(undefined);
  const lampDraw = useRef<ReturnType<typeof prepareReviewLampDraw>>(undefined);
  const test = useGarageDiagnostics(s => s.tests[vehicle.id]);
  const signal = test?.signal === "left" ? VehicleFlags.BLINKER_LEFT :
    test?.signal === "right" ? VehicleFlags.BLINKER_RIGHT : test?.signal === "hazards" ? VehicleFlags.HAZARDS : 0;
  const mask = (test?.lights === "off" ? 0 : VehicleFlags.HEADLIGHTS) | signal;
  const cluster = (test?.brake ? SERVICE_BRAKE_LAMP : 0) | (test?.lights === "high" ? 8 : 0);
  useLayoutEffect(() => {
    const mount = lampMount.current;
    if (illustrated || (!road && !pickup && !display.archiveSupra && vehicle.id !== patrolId) || !mount) return;
    const lights = prepareReviewLampDraw(vehicle.id, display.model);
    if (!lights) return;
    lampDraw.current = lights;
    mount.add(lights.mesh);
    const socket = isEmsVan(vehicle.id) && reviewBeamMounts.get(vehicle.id)?.[0];
    const beams = socket ? inspectionBeams(vehicle.id, socket, display.bounds.min.y) : undefined;
    beamDraw.current = beams;
    if (beams) mount.add(beams.mesh);
    invalidate();
    return () => {
      beamDraw.current = undefined;
      beams?.dispose();
      lampDraw.current = undefined;
      mount.remove(lights.mesh);
      lights.dispose();
      invalidate();
    };
  }, [display, illustrated, road, pickup, vehicle.id, invalidate]);
  const suspension = useRef<ReturnType<typeof suspensionRig>>(null);
  useLayoutEffect(() => {
    if (!display.archiveSupra) return;
    const restore = fitWheelWells(display.model, "supra-1998");
    const rig = suspension.current = suspensionRig(display.model, undefined, display.modelScale);
    const refresh = () => {
      rig?.set(suspensionView(vehicle.id).stance);
      invalidate();
    };
    refresh();
    rig?.step(0, true);
    const unsubscribe = observeSuspension(refresh);
    return () => {
      unsubscribe();
      rig?.reset();
      suspension.current = null;
      restore?.();
    };
  }, [display, vehicle.id, invalidate]);
  const amber = useRef<ReturnType<typeof mountRecoveryBar>>(undefined);
  useLayoutEffect(() => {
    const restoreWheels = !illustrated && vehicle.id === pandemId ? fitParkedPandem(display.model) : undefined;
    const restoreBaja = display.trophy ? fitBajaCoilovers(display.model) : undefined;
    const restoreSurfaces = !illustrated && vehicle.motion === "ground"
      ? prepareTrialSurfaces(vehicle.id, display.model) : undefined;
    popups.current = illustrated ? undefined : fitFleetPopups(vehicle.id, display.model, invalidate);
    if (popups.current && isMiata(vehicle.id)) {
      cabinRig.current = fitMiataCabin(vehicle.id, display.model);
      bodyKit.current = fitMiataBody(display.model);
    }
    const restoreAlloy = !illustrated ? garageAlloy(display.model,vehicle,road && road.kind!=="Motorcycle" ? cabin.current : undefined) : undefined;
    const red = !illustrated && vehicle.id === "review-w09-wrecker";
    const recovery = red || (!illustrated && vehicle.id === "review-w09-trx-recovery");
    const paint = recovery ? fitWreckerPaint(display.model) : undefined;
    const bumper = red ? fitWreckerBumper(display.model) : undefined;
    const headlights = red ? fitWreckerLamps(display.model) : undefined;
    const bar = recovery ? mountRecoveryBar(display.model) : undefined;
    amber.current = bar;
    const restoreLighting = prepareGaragePointLights(display.model, "vehicle");
    const restoreProjection = hologram ? projectShowroomModel(display.model) : undefined;
    return () => {
      restoreProjection?.();
      restoreLighting();
      amber.current = undefined;
      bar?.dispose();
      headlights?.();
      bumper?.();
      paint?.();
      restoreAlloy?.();
      bodyKit.current?.dispose();
      bodyKit.current = undefined;
      cabinRig.current?.dispose();
      cabinRig.current = undefined;
      popups.current?.dispose();
      popups.current = undefined;
      restoreSurfaces?.();
      restoreBaja?.();
      restoreWheels?.();
    };
  }, [display, hologram, illustrated, vehicle, road, cabin, invalidate]);
  const details=useMemo<ReturnType<typeof vehicleDetailViews> | undefined>(()=>{
    if(vehicle.motion!=="ground")return;
    if(!road && !pickup && !display.archiveSupra) {
      return illustrated ? undefined : previewWheelDetail(vehicle.id, display.model);
    }
    const views=vehicleDetailViews(display.bounds,display.bounds,vehicle.id);
    const shot=views.wheel;
    if(shot){
      const fit = display.trophy ? trophyFit : vehicle;
      shot.at.set(-fit.frontTrack/2,fit.wheelRadius,fit.frontAxle).divideScalar(display.modelScale);
      // The parked pickup keeps its original sockets before the driving
      // rig centers the chassis around the physics origin.
      if (pickup) {
        const socket = display.model.getObjectByName("Tire_Empty_Front_Right");
        if (socket?.parent === display.model) shot.at.copy(socket.position);
      }
      views.wheel=frameRim(shot.at, fit.wheelRadius/display.modelScale);
    }
    return views;
  },[display,road,pickup,vehicle,illustrated]);
  const inspecting = useVehicleBrowsePreview(s=>s.inspecting);
  const passengerStanding = useVehicleBrowsePreview(s=>s.busPassengerStanding);
  const paintId = illustrated ? "" : vehicle.id;
  const plateLight = useRef(false);
  const portraitKey = useTrialPaint(display.model, paintId, isMiata(paintId) ? plateLight : undefined, undefined, true, bodyKit);
  useStreetPickup(display.model, paintId, portraitKey);
  const rally = useRallyEquipment(display.model, illustrated ? "" : vehicle.id, undefined, view === "Engine");
  useLayoutEffect(() => {
    plateLight.current = Boolean((mask & VehicleFlags.HEADLIGHTS) || (cluster & 8));
    lampDraw.current?.update(mask, cluster, 0, test?.reverse);
    beamDraw.current?.update(inspecting && Boolean(mask & VehicleFlags.HEADLIGHTS), Boolean(cluster & 8));
    rally.current?.setLights(Boolean(mask & VehicleFlags.HEADLIGHTS));
    invalidate();
  }, [mask, cluster, test, rally, view, display, vehicle.id, illustrated, road, pickup, inspecting, invalidate]);
  useEffect(()=>{
    // A private add-on can finish after the base truck. Do not cache the
    // intermediate frame as the player's completed equipment selection.
    if(!portraitKey || !fleetPortraitReady({id:vehicle.id,inspecting,painted,illustrated,view,
      existing:!!road || display.archiveSupra || isElectraGlide(vehicle.id) || vehicle.id===patrolId ||
        truckPreviews.some(truck => truck.id===vehicle.id && truck.url===vehicle.url)})) return;
    const capture=new AbortController();
    // The first read can coincide with a busy render target. Retry once
    // while still inspecting this exact model, never after leaving it.
    let handle: number;
    const request = async (retry: boolean) => {
      try {
        await capturePatrolPortrait(renderer, display.model, world.environment, vehicle.id, portraitKey, capture.signal);
      } catch { /* Keep the static portrait if readback is unavailable. */ }
      if (!retry || capture.signal.aborted) return;
      const cache = usePatrolPortrait.getState();
      if (cache.keys[vehicle.id] !== portraitKey || !cache.fleet[vehicle.id])
        handle = window.setTimeout(() => void request(false), 900);
    };
    handle = window.setTimeout(() => void request(true), 420);
    return ()=>{capture.abort();window.clearTimeout(handle);};
  },[display,illustrated,painted,renderer,vehicle.id,world,road,view,portraitKey,inspecting,vehicle.url]);
  useWorkPrint(display.model, illustrated || !inspecting ? "" : vehicle.id, true);
  useLayoutEffect(()=>{
    if(!road || view!=="Engine" || !trialEngine(vehicle.id))return;
    const pose=enginePose(vehicle.id,display.bounds,false);
    const close=inspectionHood(display.model,pose);
    const kit=buildHardware("factory","bay",false,false,vehicle.id);
    kit.root.position.copy(pose.center);
    kit.root.scale.setScalar(pose.scale);
    if(pose.rear)kit.root.rotation.y=Math.PI;
    display.model.add(kit.root);
    const canvas=renderer.domElement;
    canvas.setAttribute("data-engine-bay",vehicle.id+":"+kit.root.userData.layout);
    invalidate();
    return ()=>{canvas.removeAttribute("data-engine-bay");kit.dispose();close();invalidate();};
  },[display,road,view,vehicle.id,invalidate,renderer]);
  useEquipmentPreview(display.model, inspecting && !illustrated && view === "Exterior" ? vehicle.id : "");
  const patrol=usePatrolBar(display.model,illustrated?"":vehicle.id);
  // Silent showroom demonstration only. Driving signals must come from the
  // authoritative room, never this local preview clock.
  const ambulanceRoad=useRef<ReturnType<typeof mountAmbulanceRoadLamps>>(undefined);
  useLayoutEffect(()=>{
    if(illustrated)return;
    const lamps=mountAmbulanceRoadLamps(display.model,vehicle.id);
    ambulanceRoad.current=lamps;
    return ()=>{lamps?.dispose();ambulanceRoad.current=undefined;};
  },[display,vehicle.id,illustrated]);
  const emergency=useRef<ReturnType<typeof mountVehicleBeacons>>(undefined);
  useLayoutEffect(()=>{
    if(illustrated)return;
    const lenses=mountVehicleBeacons(display.model,vehicle.id);
    emergency.current=lenses;
    if(lenses)invalidate();
    return ()=>{lenses?.dispose();emergency.current=undefined;};
  },[display,vehicle.id,illustrated,invalidate]);
  useFrame(({clock}, delta)=>{
    if (popups.current?.step(delta, mask, cluster, 0, lampDraw.current?.popupPower)) invalidate();
    cabinRig.current?.signals(mask, clock.elapsedTime);
    // The Miata's front bulbs and dashboard arrows live on the model
    // itself. Keep both blinking when the exterior overlay is hidden.
    if (signal && (view === "Exterior" || cabinRig.current) && lampDraw.current) {
      lampDraw.current.update(mask, cluster, clock.elapsedTime, test?.reverse);
      invalidate();
    }
    if (suspension.current?.step(delta)) invalidate();
    if(ambulanceRoad.current?.update(painted && inspecting && view==="Exterior" ? VehicleFlags.HEADLIGHTS : 0,0,clock.elapsedTime))invalidate();
    if(emergency.current){
      const now=clock.elapsedTime*1000;
      const steady=steadyPatrolLights();
      const show=painted && inspecting && view==="Exterior" && (!isEmsVan(vehicle.id) || test?.beacons!==false);
      const frame=emergencyFrame(show?{mode:"lights",changedAtMs:0,receivedAtMs:now}:null,now,steady);
      if(emergency.current.update(frame) || (show && !steady))invalidate();
    }
    if (patrol.current?.update(clock.elapsedTime,painted,steadyPatrolLights())) invalidate();
    if (amber.current && painted) {
      const steady = steadyPatrolLights();
      amber.current.update(clock.elapsedTime, steady);
      if (!steady) invalidate();
    }
  });
  const bottleStyle = useKits(s => s[vehicle.id]?.style);
  const layout = useCabinLayout(s => s[vehicle.id]);
  useLayoutEffect(() => {
    if (illustrated || !hasCargoFit(vehicle.id)) return;
    const release = fitCabin(display.model, vehicle.id, [], layout, bottleStyle);
    invalidate();
    return release;
  }, [display, illustrated, vehicle.id, layout, invalidate, bottleStyle]);
  const exposure=wheelExposure(vehicle.id);
  const rimPower=exposure==="bright"?1.65:exposure==="dark"?4.4:3;
  const lamp=display.bounds.getCenter(new Vector3());
  lamp.y=display.bounds.max.y-.29;
  if(view==="Engine" && details?.induction)lamp.copy(details.induction.at).add(new Vector3(-.23,.98,.2));
  if(view==="Rims" && details?.wheel)lamp.copy(details.wheel.at).add(new Vector3(-.9,.45,.18));
  return <group rotation-y={vehicle.id === "stage-rescue-helicopter" ? -Math.PI / 2 : 0}>
    <group name="selection-vehicle-glb" userData={{ model:vehicle.id,details,showroomBounds: display.showroomBounds }} scale={display.scale} position={display.offset} dispose={null}>
      {(road && road.kind!=="Motorcycle" || (pickup || (!road && !display.archiveSupra && details?.wheel)) && view==="Rims") && <pointLight position={lamp} intensity={view==="Engine"?8:view==="Rims"?rimPower:cabinPower(vehicle.id)} distance={2.4} color="#fff5ea"/>}
      <primitive object={display.model} />
      {!illustrated && inspecting && vehicle.id === busId && <BusCabin preview previewStanding={passengerStanding}/>}
      {!illustrated && (road || pickup || display.archiveSupra || vehicle.id === patrolId) && <group ref={lampMount} visible={view === "Exterior"} />}
      <VehicleDragVolume bounds={display.bounds}/>
    </group>
  </group>;
}
