import { useMemo } from "react";
import { Box3, Vector3 } from "three";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { prepareHarborRib } from "../../vehicles/harborRibModel";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { VehicleDragVolume } from "./PreviewTurntable";

export function GarageFleetPreview({ vehicle }: { vehicle: StagingTestVehicle }) {
  const { scene } = useAssetGLTF(vehicle.url, "/draco/");
  const display = useMemo(() => {
    const model = vehicle.id === "stage-harbor-rib" ? prepareHarborRib(scene) : scene.clone(true);
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    const scale = 4.6 / Math.max(size.x, size.z, size.y, 0.001);
    const offset = bounds.getCenter(new Vector3()).multiplyScalar(-scale);
    offset.y = -bounds.min.y * scale;
    return { model, scale, offset, bounds };
  }, [scene, vehicle.id]);
  return <group scale={display.scale} position={display.offset} dispose={null}>
    <primitive object={display.model} />
    <VehicleDragVolume bounds={display.bounds}/>
  </group>;
}
