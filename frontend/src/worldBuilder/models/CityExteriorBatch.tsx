import { useLayoutEffect, useRef } from "react";
import { InstancedMesh, Object3D } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { cityExteriorMaterial, exterior, farExteriorMaterial } from "./cityExteriorGeometry";
import { modelAsset } from "./modelCatalog";
import { useCityShell } from "./cityShellArt";

export function CityExteriorBatch({items, middle, onSelect}: {
  items: LayoutObject[]; middle: boolean; onSelect?: (id: string) => void;
}) {
  const model = items[0].model!, asset = modelAsset(model.asset)!;
  const complete = Object.values(model.visible).every(Boolean);
  const authored = useCityShell(complete ? asset.lods[0].sha256 : undefined, middle);
  const fallback = useCityShell(complete && asset.fallbackAsset && !authored ? modelAsset(asset.fallbackAsset)?.lods[0].sha256 : undefined, middle);
  const shell = authored ?? fallback;
  const geometry = shell?.geometry ?? exterior(asset, model.visible, !middle);
  const material = shell?.material ?? (middle ? cityExteriorMaterial(false) : farExteriorMaterial(asset));
  const ref = useRef<InstancedMesh>(null);
  const capacity = 2 ** Math.ceil(Math.log2(items.length));
  useLayoutEffect(() => {
    const mesh = ref.current!;
    return () => { mesh.dispose(); };
  }, [geometry, material, capacity]);
  useLayoutEffect(() => {
    const mesh = ref.current!, transform = new Object3D();
    items.forEach((item,index) => {
      transform.position.fromArray(item.position); transform.scale.fromArray(item.size);
      transform.rotation.y = item.yaw * Math.PI / 180;
      transform.updateMatrix(); mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
  }, [items, geometry, material, capacity]);
  return <instancedMesh ref={ref} args={[geometry,material,capacity]} dispose={null} receiveShadow={middle}
    name={`${middle ? "District" : "Skyline"} · ${asset.label}`}
    onClick={onSelect ? e => {
      if (e.button === 0 && e.delta < 5 && e.instanceId !== undefined) {
        e.stopPropagation(); onSelect(items[e.instanceId].id);
      }
    } : undefined}/>;
}
