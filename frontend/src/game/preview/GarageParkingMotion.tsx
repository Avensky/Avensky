import { lazy, Suspense, useCallback } from "react";
import { useThree } from "@react-three/fiber";
import { garageParkingPose, garageParkingFootprint } from "./garageParkingCamera";
import { useGarageParkingVehicle } from "./garageParkingVehicle";
import type { CarFootprint } from "./garageParkingPhysics";
import { GarageVehicleBoundary, LoadingGarageVehicle } from "./GarageVehicleLoading";

const GarageParkedVehicle = lazy(() => import("./GarageParkedVehicle").then(module => ({ default: module.GarageParkedVehicle })));
const ParkedPickup = lazy(()=>import("./ParkedPickup"));

/** The display shares the loaded asset and its measured footprint with the
 * layout editor. There is no simulation or per-frame input in the preview. */
export function GarageParkingMotion({ parkingKey }: { parkingKey: string }) {
  const vehicle = useGarageParkingVehicle();
  const key = parkingKey + "/" + vehicle.key;
  const invalidate = useThree(state => state.invalidate);
  const onFootprint = useCallback((size: CarFootprint) => {
    Object.assign(garageParkingFootprint, size);
    invalidate();
  }, [invalidate]);
  const pose = garageParkingPose;
  return <group name="garage-parked-display" position={[pose.x, 0, pose.z]} rotation-y={pose.yaw}>
    <GarageVehicleBoundary resetKey={key} model={vehicle.model}>
      <Suspense fallback={<LoadingGarageVehicle />}>
        {vehicle.craft ? <ParkedPickup key={key} vehicle={vehicle.craft} onFootprint={onFootprint}/>
          : <GarageParkedVehicle model={vehicle.model} onFootprint={onFootprint} />}
      </Suspense>
    </GarageVehicleBoundary>
  </group>;
}
