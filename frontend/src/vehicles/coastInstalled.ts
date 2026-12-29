import { create } from "zustand";
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets";

export const coastCore = "/models/vehicles/land/sports-cars/coast-86-core/model.glb";
export const coastPanels = "/models/vehicles/land/sports-cars/coast-86-panels/model.glb";
export const coastInstalled = stagingAssetsEnabled && assetAvailable(coastCore) && assetAvailable(coastPanels);

// Only the active local customization preview may authorize an Apply.
export const useCoastReady = create<boolean>(() => false);
export const useCoastError = create<boolean>(() => false);
