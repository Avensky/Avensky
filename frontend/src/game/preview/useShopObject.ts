import { useMemo } from "react";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { garageShopModel } from "./garageShopModel";
import type { ShopModel } from "./garageShop";

export function shopAvailable(model: ShopModel) {
  return model.url.startsWith("/open-art/") || (stagingAssetsEnabled && assetAvailable(model.url));
}

export function useShopObject(model: ShopModel) {
  const gltf = useAssetGLTF(model.url, model.node === undefined ? undefined : false);
  return useMemo(() => garageShopModel(gltf, model), [gltf, model]);
}
