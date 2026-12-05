import { Suspense } from "react";
import { shopAvailable, useShopObject } from "./useShopObject";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { isShopId, shopModel, type ShopModel } from "./garageShop";
import type { GarageRoomLayout } from "./garageServiceLayout";

function ShopObject({ model }: { model: ShopModel }) {
  const instance = useShopObject(model);
  return <primitive object={instance} dispose={null}/>;
}

export function GarageShopObjects({ extras }: Pick<GarageRoomLayout, "extras">) {
  if (!extras) return null;
  return <>{Object.entries(extras).map(([id, pose]) => {
    if (!isShopId(id) || !pose) return null;
    const model = shopModel(id);
    // An unavailable prop remains visible, selectable and removable on another device.
    const marker = <mesh position-y={model.size[1] / 2}>
      <boxGeometry args={model.size}/><meshStandardMaterial color="#a68659" wireframe/>
    </mesh>;
    return <group key={id} name={id} position={[pose.x, 0, pose.z]} rotation-y={pose.yaw}>
      {shopAvailable(model) ? <AssetBoundary resetKey={model.url} fallback={marker}>
        <Suspense fallback={marker}><ShopObject model={model}/></Suspense>
      </AssetBoundary> : marker}
    </group>;
  })}</>;
}
