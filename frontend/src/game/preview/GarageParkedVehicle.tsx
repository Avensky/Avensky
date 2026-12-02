import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, Group, Vector3 } from "three";
import { assetAvailable } from "../../assets/runtimeAssets";
import { vehicleLodUrl } from "../../vehicles/assetCatalog";
import { fleetArt, retainFleetArt, subscribeFleetArt } from "../../vehicles/fleetAssets";
import { FACTORY_APPEARANCE, useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { useGarageParkingVehicle } from "./garageParkingVehicle";
import { PreviewContactShadow } from "./PreviewContactShadow";
import { prepareGarageFleetVehicle } from "./prepareGarageFleetVehicle";

import { boardingCar, boardingDoor, parkedDriverStation } from "./garageBoarding";
import { installFleetDoor } from "./garageFleetDoor";
import { useGarageParking } from "./garageParkingStore";

export type GarageCarFootprint = { width: number; length: number; height: number };

function exteriorPlacement(scene: Group) {
  const bounds = new Box3().setFromObject(scene);
  const center = bounds.getCenter(new Vector3()), size = bounds.getSize(new Vector3());
  return {
    offset: [-center.x, -bounds.min.y, -center.z] as [number, number, number],
    footprint: { width: size.x, length: size.z, height: size.y },
  };
}

/** The same floor-centered, +Z-facing exterior stays under the moving car pivot
 * from parking to departure. A decoded fleet seed is available before the first request. */
export function GarageParkedVehicle({ onFootprint }: { onFootprint?: (size: GarageCarFootprint) => void }) {
  const { model } = useGarageParkingVehicle();
  const departure = useGarageParking(s => s.departurePhase);
  const boarding = departure === "boarding";
  const door = useRef<ReturnType<typeof installFleetDoor> | null>(null);
  const appearance = useHeroLoadouts(state => state.loadouts[model]) ?? FACTORY_APPEARANCE;
  const currentArt = useCallback(() => fleetArt(model, "medium"), [model]);
  const liveArt = useSyncExternalStore(subscribeFleetArt, currentArt, currentArt);
  const [entryArt, setEntryArt] = useState<{ model: typeof model; art: NonNullable<typeof liveArt> } | null>(null);
  // A medium LOD that arrives while the driver has one foot inside must not move
  // the hinge or seat. The warmer mesh remains cached for the next garage view.
  if (departure && liveArt && entryArt?.model !== model) setEntryArt({ model, art: liveArt });
  else if (!departure && entryArt) setEntryArt(null);
  const art = departure && entryArt?.model === model ? entryArt.art : liveArt;
  const invalidate = useThree(state => state.invalidate);
  const host = useRef<Group>(null);
  const prepared = useRef<ReturnType<typeof prepareGarageFleetVehicle> | null>(null);
  const placement = useMemo(() => art && exteriorPlacement(art.scene), [art]);

  useEffect(() => {
    if (assetAvailable(vehicleLodUrl(model, "medium"))) return retainFleetArt(model, "medium");
  }, [model]);

  useLayoutEffect(() => {
    if (!art || !host.current) return;
    const vehicle = prepareGarageFleetVehicle(art.scene);
    prepared.current = vehicle;
    host.current.add(vehicle.root);
    invalidate();
    return () => {
      vehicle.root.removeFromParent();
      prepared.current = null;
      vehicle.dispose();
      invalidate();
    };
  }, [art, invalidate]);

  useLayoutEffect(() => {
    prepared.current?.paint(appearance);
    invalidate();
  }, [art, appearance, invalidate]);

  useLayoutEffect(() => {
    const exterior = host.current?.children[0], car = host.current?.parent;
    if (!boarding || !placement || !exterior || !(car instanceof Group)) return;
    const station = parkedDriverStation(model, placement.footprint);
    const rig = installFleetDoor(car, exterior, station.seat, placement.footprint, model === "timecar");
    door.current = rig;
    rig.set(boardingDoor.opening);
    invalidate();
    return () => { rig.dispose(); door.current = null; invalidate(); };
  }, [art, model, placement, boarding, invalidate]);

  useFrame(() => { door.current?.set(boardingDoor.opening); }, -.7);

  useLayoutEffect(() => {
    if (placement) {
      Object.assign(boardingCar, placement.footprint);
      onFootprint?.(placement.footprint);
    }
  }, [onFootprint, placement]);

  if (!placement || !art) return null;
  return <group name="garage-parked-vehicle" userData={{ model, tier: art.tier }}>
    <group ref={host} position={placement.offset} />
    <PreviewContactShadow footprint={[placement.footprint.width, placement.footprint.length]} />
  </group>;
}
