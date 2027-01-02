import { Ae86Exterior } from "../../vehicles/Ae86Exterior";
import { CoastExterior } from "../../vehicles/CoastExterior";
import { useCallback, useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { vehicleModelUrl } from "../../vehicles/assetCatalog";
import { FACTORY_APPEARANCE, useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";
import type { CarFootprint } from "./garageParkingPhysics";
import { useGarageStyle } from "../../vehicles/cosmetics/useGarageStyle";
import { PreviewContactShadow } from "./PreviewContactShadow";
import { acquireBayVehicle } from "./bayVehicle";
import { useCommittedResource } from "../characters/useCommittedResource";

/** Wait for the same full model used in the world before displaying the parked
 * car. The bay stays empty while decoding; no seed is frozen into departure. */
export function GarageParkedVehicle({ model, onFootprint }: { model: VehicleModelId; onFootprint?: (size: CarFootprint) => void }) {
  const appearance = useHeroLoadouts(state => state.loadouts[model]) ?? FACTORY_APPEARANCE;
  const { scene } = useAssetGLTF(vehicleModelUrl(model), "/draco/");
  const prepare = useCallback(() => acquireBayVehicle(scene, model), [scene, model]);
  const vehicle = useCommittedResource(prepare);
  const invalidate = useThree(state => state.invalidate);
  useGarageStyle(vehicle?.root, model, appearance, invalidate);

  useLayoutEffect(() => {
    vehicle?.paint(appearance);
    invalidate();
  }, [vehicle, appearance, invalidate]);

  useLayoutEffect(() => {
    if (vehicle) onFootprint?.(vehicle.footprint);
  }, [onFootprint, vehicle]);

  if (!vehicle) return null;
  return <group name="garage-parked-vehicle" userData={{ model, tier: "full" }}>
    <group position={vehicle.offset}>
      <primitive object={vehicle.root} dispose={null} />
      {model === "ae86" && <Ae86Exterior stock={vehicle.root} style={appearance}/>}
      {model === "brz" && <CoastExterior garage stock={vehicle.root} style={appearance}
        floor={-vehicle.offset[1]} hinges={vehicle.hinges} parkedWheels={vehicle.wheels?.wheels} />}
    </group>
    <PreviewContactShadow footprint={[vehicle.footprint.width, vehicle.footprint.length]} />
  </group>;
}
