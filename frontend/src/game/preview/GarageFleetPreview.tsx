import { useMemo } from "react";
import { Box3, Vector3 } from "three";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { VehicleDragVolume } from "./PreviewTurntable";

export function GarageFleetPreview({ url }: { url: string }) {
  const { scene } = useAssetGLTF(url, false);
  const display = useMemo(() => {
    const model = scene.clone(true);
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    const scale = 4.6 / Math.max(size.x, size.z, size.y, 0.001);
    const offset = bounds.getCenter(new Vector3()).multiplyScalar(-scale);
    offset.y = -bounds.min.y * scale;
    return { model, scale, offset, bounds };
  }, [scene]);
  return <group scale={display.scale} position={display.offset} dispose={null}>
    <primitive object={display.model} />
    <VehicleDragVolume bounds={display.bounds}/>
  </group>;
}
