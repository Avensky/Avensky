import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { Group } from "three";
import type { RetailDriver } from "../state/excavationPreview";
import { VehicleMesh } from "../vehicles/VehicleProps";

// A transient showroom vehicle. It never joins a saved layout or physics room.
export function DealerTrialCar({ driver }: { driver: RetailDriver }) {
  const model = useRef<Group>(null);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => driver.onMove(invalidate), [driver, invalidate]);
  useFrame(() => {
    if (!model.current) return;
    const { x, z, yaw } = driver.pose();
    model.current.position.set(x, .05, z);
    model.current.rotation.y = yaw;
  });
  return <group position={driver.center}>
    <group ref={model} scale={driver.item.size}>
      <VehicleMesh item={driver.item}/>
    </group>
  </group>;
}
