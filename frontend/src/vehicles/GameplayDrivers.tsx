import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, type Vector3 } from "three";
import { useFleetPoseReader } from "../hooks/usePhysicsInterpolator";
import { snapshotEntity, useNetworkStore } from "../store/session/networkStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useVisualAlignmentStore } from "../store/presentation/visualAlignmentStore";
import { useDispatchStore } from "../store/missions/dispatchStore";
import type { RosterEntity } from "./rosterSelector";
import { modelOffset } from "./tools/roadLamps";
import { createDriverFleet, createPassengerFleet } from "./drivers/driverFleet";
import { createPassengerSelector, createPlayerPassengerSelector } from "./drivers/rideSharePassengers";
import { useHubStore } from "../game/hub/hubStore";
import { LocalHeroDriver } from "./drivers/LocalHeroDriver";
import { driverAppearance } from "../game/characters/driverAppearance";
import type { CharacterChoice } from "../game/characters/characterCatalog";

// bake-vehicle-lods.py grounds the tank at this tire/track floor. The road
// profiles already carry their source floors; the tank has no road lamp profile.
const TANK_SOURCE_FLOOR = .013059604912996;
const currentAppearance = (id: string) => useHubStore.getState().actors[id]
  ? null : snapshotEntity(useNetworkStore.getState().snapshot, id)?.driver;
const riderLooks = new WeakMap<CharacterChoice, ReturnType<typeof driverAppearance>>();
function currentRiderAppearance(id: string) {
  const look = snapshotEntity(useNetworkStore.getState().snapshot, id)?.driver;
  if (look) return look;
  // The impound can remove the rider's own car. Their room character still
  // supplies their wardrobe, independently of the vehicle carrying them.
  const choice = useHubStore.getState().characters[id];
  if (!choice) return null;
  if (!riderLooks.has(choice)) riderLooks.set(choice, driverAppearance(choice));
  return riderLooks.get(choice);
}
function currentOffset(car: RosterEntity, out: Vector3) {
  modelOffset(car, out);
  if (car.vehicle_id === "tank" && useVisualAlignmentStore.getState().reports[car.id]?.model !== "tank") out.y -= TANK_SOURCE_FLOOR;
}

/** Remote occupants keep the instanced fleet. The local occupant leases the
 * selected hero already prepared by the garage/on-foot presenter. */
export function GameplayDrivers({ cars }: { cars: readonly RosterEntity[] }) {
  const group = useRef<Group>(null);
  const fleet = useRef<ReturnType<typeof createDriverFleet> | null>(null);
  const riders = useRef<ReturnType<typeof createPassengerFleet> | null>(null);
  const parties = useDispatchStore(useMemo(() => createPassengerSelector(), []));
  const players = useHubStore(useMemo(() => createPlayerPassengerSelector(), []));
  const read = useFleetPoseReader();
  const lowDetail = useRenderSettingsStore(state => state.lowDetail);
  const playerId = useNetworkStore(state => state.playerId);
  const localCar = cars.find(car => car.id === playerId);
  const remoteCars = useMemo(() => cars.filter(car => car.id !== playerId), [cars, playerId]);
  const sources = useMemo(() => ({ pose: read, appearance: currentAppearance, offset: currentOffset }), [read]);
  useLayoutEffect(() => {
    // Allocation and ownership start only after commit. StrictMode's effect
    // replay creates a fresh set after disposing the previous committed set.
    if (!group.current) return;
    const owned = createDriverFleet(remoteCars, sources);
    fleet.current = owned;
    group.current.add(owned.root);
    return () => { if (fleet.current === owned) fleet.current = null; owned.dispose(); };
  }, [remoteCars, sources]);
  useLayoutEffect(() => {
    if (!group.current || !(parties.length || players.length)) return;
    const owned = createPassengerFleet(cars, parties, { ...sources, appearance: currentRiderAppearance }, players);
    riders.current = owned;
    group.current.add(owned.root);
    return () => { riders.current = null; owned.dispose(); };
  }, [cars, parties, players, sources]);
  useFrame(({ camera, clock, size }) => {
    fleet.current?.update(camera, size.height, clock.elapsedTime, lowDetail);
    riders.current?.update(camera, size.height, clock.elapsedTime, lowDetail);
  });
  return <>
    <group name="occupied-gameplay-drivers" ref={group} dispose={null} />
    {localCar && <LocalHeroDriver key={localCar.id} car={localCar} />}
  </>;
}
