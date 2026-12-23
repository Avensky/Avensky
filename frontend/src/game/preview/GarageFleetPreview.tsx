import {storageFor} from "./vehicleStorage";
import { useTrialPaint } from "../../vehicles/cosmetics/useTrialPaint";
import { trialDisplayScale } from "./workshopFraming";
import { hasCargoFit } from "../../vehicles/nitrousFits";
import { useKits } from "../../vehicles/nitrousInventory.ts";
import { usePatrolBar, steadyPatrolLights } from "../../vehicles/tools/usePatrolBar";
import { useFrame, useThree } from "@react-three/fiber";
import { capturePatrolPortrait } from "./patrolPortrait";
import { patrolId } from "./patrolPortraitStore";
import { useWorkPrint } from "../../vehicles/cosmetics/useWorkPrint";
import { useCabinLayout } from "../heroes/cabinLayout";
import { fitCabin } from "./cabinMount";
import { needsProjection, projectShowroomModel } from "./showroomProjection";
import { settleFleetPreview, useVehicleBrowsePreview } from "./vehicleBrowsePreviewStore";
import { usePreviewPaint } from "./usePreviewPaint";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Box3, Vector3, type Group } from "three";
import { prepareGaragePointLights } from "./garagePointLights";
import { loadTrialPreview } from "./loadTrialPreview";
import { disposeVehicleAsset } from "./disposeVehicleAsset";
import { prepareHarborRib } from "../../vehicles/harborRibModel";
import { prepareTrialSurfaces } from "../../vehicles/tools/trialSurfaces";
import centers from "./roadCenters.json";
import { roadMetadata, type StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { VehicleDragVolume } from "./PreviewTurntable";

export function GarageFleetPreview({ vehicle }: { vehicle: StagingTestVehicle }) {
  const illustrated = useVehicleBrowsePreview(state => state.fleetIllustration);
  const [scene, setScene] = useState<Group>();
  useEffect(() => {
    const controller = new AbortController();
    let owned: Group | undefined;
    const request = illustrated
      ? import("./fleetMiniature").then(({ fleetMiniature }) => {
          controller.signal.throwIfAborted();
          return fleetMiniature(vehicle);
        })
      : loadTrialPreview(vehicle.url, controller.signal);
    request.then(result => {
      if (controller.signal.aborted) return disposeVehicleAsset(result);
      owned = result;
      setScene(result);
    }, () => {
      if (!controller.signal.aborted) settleFleetPreview(vehicle, "failed");
    });
    return () => {
      controller.abort();
      if (owned) disposeVehicleAsset(owned);
    };
  }, [vehicle, illustrated]);
  return scene ? <TrialDisplay vehicle={vehicle} scene={scene} illustrated={illustrated} /> : null;
}

function TrialDisplay({ vehicle, scene, illustrated }: { vehicle: StagingTestVehicle; scene: Group; illustrated: boolean }) {
  const renderer = useThree(s=>s.gl), world = useThree(s=>s.scene);
  const painted = usePreviewPaint();
  useLayoutEffect(() => { if (painted) settleFleetPreview(vehicle, "ready"); }, [vehicle, painted]);

  const display = useMemo(() => {
    const model = !illustrated && vehicle.id === "stage-harbor-rib" ? prepareHarborRib(scene) : scene;
    // These centers were measured in scene coordinates alongside the portraits.
    // A new file digest always falls back to the exact geometry scan.
    const row = !illustrated ? roadMetadata.get(vehicle.id) : undefined;
    const center = row && (centers as Record<string, number[]>)[row.sha256];
    const bounds = row && center
      ? new Box3().setFromCenterAndSize(new Vector3().fromArray(center), new Vector3().fromArray(row.dimensions))
      : new Box3().setFromObject(model, true);
    const size = bounds.getSize(new Vector3());
    if (bounds.isEmpty() || !Number.isFinite(size.lengthSq()) || !size.lengthSq()) throw Error("Invalid model dimensions");
    // A tall mast or a wide wing must clear the pad throughout a turn.
    const diameter = Math.hypot(size.x, size.z);
    const scale = trialDisplayScale(diameter,size.y);
    const halfHeight = size.y * scale / 2;
    const showroomBounds = { radius: diameter * scale / 2, halfHeight, centerY: halfHeight };
    const offset = bounds.getCenter(new Vector3()).multiplyScalar(-scale);
    offset.y = -bounds.min.y * scale;
    return { model, scale, offset, bounds, showroomBounds };
  }, [scene, vehicle.id, illustrated]);
  const hologram = illustrated || storageFor(vehicle)!=="Garage" || display.scale < 1 || needsProjection(vehicle.dimensions);
  useLayoutEffect(() => {
    const restoreSurfaces = !illustrated && vehicle.motion === "ground"
      ? prepareTrialSurfaces(vehicle.id, display.model) : undefined;
    const restoreLighting = prepareGaragePointLights(display.model, "vehicle");
    const restoreProjection = hologram ? projectShowroomModel(display.model) : undefined;
    return () => {
      restoreProjection?.();
      restoreLighting();
      restoreSurfaces?.();
    };
  }, [display, hologram, illustrated, vehicle.id, vehicle.motion]);
  useEffect(()=>{
    if(!painted || illustrated || vehicle.id!==patrolId) return;
    const handle=requestAnimationFrame(()=>{
      // Keep the static fallback if the device cannot read the render target.
      void capturePatrolPortrait(renderer, display.model, world.environment).catch(()=>{});
    });
    return ()=>cancelAnimationFrame(handle);
  },[display,illustrated,painted,renderer,vehicle.id,world]);
  const inspecting = useVehicleBrowsePreview(s=>s.inspecting);
  useTrialPaint(display.model, illustrated ? "" : vehicle.id);
  useWorkPrint(display.model, illustrated || !inspecting ? "" : vehicle.id, true);
  const invalidate = useThree(s => s.invalidate);
  const patrol=usePatrolBar(display.model,illustrated?"":vehicle.id);
  useFrame(({clock})=>{
    patrol.current?.update(clock.elapsedTime,painted,steadyPatrolLights());
  });
  const bottleStyle = useKits(s => s[vehicle.id]?.style);
  const layout = useCabinLayout(s => s[vehicle.id]);
  useLayoutEffect(() => {
    if (illustrated || !hasCargoFit(vehicle.id)) return;
    const release = fitCabin(display.model, vehicle.id, [], layout, bottleStyle);
    invalidate();
    return release;
  }, [display, illustrated, vehicle.id, layout, invalidate, bottleStyle]);
  return <group rotation-y={vehicle.id === "stage-rescue-helicopter" ? -Math.PI / 2 : 0}>
    <group name="selection-vehicle-glb" userData={{ showroomBounds: display.showroomBounds }} scale={display.scale} position={display.offset} dispose={null}>
      <primitive object={display.model} />
      <VehicleDragVolume bounds={display.bounds}/>
    </group>
  </group>;
}
