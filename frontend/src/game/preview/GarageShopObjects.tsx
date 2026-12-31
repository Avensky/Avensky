import { Suspense } from "react";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { shopAvailable, useShopObject } from "./useShopObject";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { GARAGE_WORK_LIGHT_CODE, isShopId, shopModel, type ShopModel } from "./garageShop";
import type { GarageRoomLayout } from "./garageServiceLayout";

function WorkLight() {
  const level = usePreferencesStore(state => state.garageEffects.workBrightness);
  return <pointLight name="workshop-task-light" position={[0, 1.92, .30]} color="#ffe4c2" intensity={65 * level} distance={6.5} />;
}

function ShopObject({ model, light }: { model: ShopModel; light: boolean }) {
  const instance = useShopObject(model);
  return <><primitive object={instance} dispose={null}/>{light && <WorkLight/>}</>;
}

export function GarageCatalogObject({ model, light = false }: { model: ShopModel; light?: boolean }) {
  // An unavailable prop remains visible, selectable and removable on another device.
  const marker = <mesh position-y={model.size[1] / 2}>
    <boxGeometry args={model.size}/><meshStandardMaterial color="#a68659" wireframe/>
  </mesh>;
  if (!shopAvailable(model)) return marker;
  return <AssetBoundary resetKey={model.url} fallback={marker}>
    <Suspense fallback={marker}><ShopObject model={model} light={light}/></Suspense>
  </AssetBoundary>;
}

export function GarageShopObjects({ extras }: Pick<GarageRoomLayout, "extras">) {
  if (!extras) return null;
  // Keep one powered shop lamp even when a layout contains decorative copies.
  const lamp = Object.keys(extras).sort().find(id => isShopId(id) && shopModel(id).code === GARAGE_WORK_LIGHT_CODE);
  return <>{Object.entries(extras).map(([id, pose]) => {
    if (!isShopId(id) || !pose) return null;
    return <group key={id} name={id} position={[pose.x, 0, pose.z]} rotation-y={pose.yaw}>
      <GarageCatalogObject model={shopModel(id)} light={id === lamp}/>
    </group>;
  })}</>;
}
