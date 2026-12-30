import { Ae86Exterior } from "../../vehicles/Ae86Exterior";
import { CoastExterior } from "../../vehicles/CoastExterior";
import { useCallback, useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Group } from "three";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { vehicleModelUrl } from "../../vehicles/assetCatalog";
import { FACTORY_APPEARANCE, useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { useGarageParkingVehicle } from "./garageParkingVehicle";
import { useGarageStyle } from "../../vehicles/cosmetics/useGarageStyle";
import { PreviewContactShadow } from "./PreviewContactShadow";
import { acquireBayVehicle } from "./bayVehicle";
import { useCommittedResource } from "../characters/useCommittedResource";

import { boardingCar, boardingDoor, parkedDriverStation } from "./garageBoarding";
import { installFleetDoor } from "./garageFleetDoor";
import { garageParkingPose } from "./garageParkingCamera";
import { useGarageParking } from "./garageParkingStore";

export type GarageCarFootprint = { width: number; length: number; height: number };

/** Wait for the same full model used in the world before displaying the parked
 * car. The bay stays empty while decoding; no seed is frozen into departure. */
export function GarageParkedVehicle({ onFootprint, inside }: { inside?: () => boolean; onFootprint?: (size: GarageCarFootprint) => void }) {
  const { model } = useGarageParkingVehicle();
  const departure = useGarageParking(s => s.departurePhase);
  const boarding = departure === "boarding";
  const door = useRef<{ set(open: number): void; dispose(): void } | null>(null);
  const appearance = useHeroLoadouts(state => state.loadouts[model]) ?? FACTORY_APPEARANCE;
  const { scene } = useAssetGLTF(vehicleModelUrl(model), "/draco/");
  const prepare = useCallback(() => acquireBayVehicle(scene, model), [scene, model]);
  const vehicle = useCommittedResource(prepare);
  const invalidate = useThree(state => state.invalidate);
  const host = useRef<Group>(null);
  useGarageStyle(vehicle?.root, model, appearance, invalidate);

  useLayoutEffect(() => {
    vehicle?.paint(appearance);
    invalidate();
  }, [vehicle, appearance, invalidate]);

  useLayoutEffect(() => {
    const exterior = host.current?.children[0], car = host.current?.parent;
    if (!boarding || !vehicle || !exterior || !(car instanceof Group)) return;
    const station = parkedDriverStation(model, vehicle.footprint);
    const hinge = vehicle.driverDoor(Math.sign(station.seat[0]) as 1 | -1);
    const rig = hinge ? {
      set(open: number) { hinge.pivot.rotation[hinge.axis] = hinge.closed + (hinge.open - hinge.closed) * open; },
      dispose() { hinge.pivot.rotation[hinge.axis] = hinge.closed; },
    } : installFleetDoor(car, exterior, station.seat, vehicle.footprint, model === "timecar");
    door.current = rig;
    rig.set(boardingDoor.opening);
    invalidate();
    return () => { rig.dispose(); door.current = null; invalidate(); };
  }, [vehicle, model, boarding, invalidate]);

  useFrame(() => {
    door.current?.set(boardingDoor.opening);
    const state = useGarageParking.getState();
    vehicle?.wheels?.follow(garageParkingPose, state.driving || state.departurePhase === "rolling" || state.departurePhase === "outside");
  }, -.7);

  useLayoutEffect(() => {
    if (vehicle) {
      Object.assign(boardingCar, vehicle.footprint);
      onFootprint?.(vehicle.footprint);
    }
  }, [onFootprint, vehicle]);

  if (!vehicle) return null;
  return <group name="garage-parked-vehicle" userData={{ model, tier: "full", driverDoor: vehicle.driverDoor }}>
    <group ref={host} position={vehicle.offset}>
      <primitive object={vehicle.root} dispose={null} />
      {model === "ae86" && <Ae86Exterior stock={vehicle.root} style={appearance}/>}
      {model === "brz" && <CoastExterior garage inside={inside} stock={vehicle.root} style={appearance}
        floor={-vehicle.offset[1]} hinges={vehicle.hinges} parkedWheels={vehicle.wheels?.wheels} />}
    </group>
    <PreviewContactShadow footprint={[vehicle.footprint.width, vehicle.footprint.length]} />
  </group>;
}
