import { Fragment, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { heroVariant } from "../game/characters/heroVariants";
import { HubCharacter } from "../game/hub/HubCharacter";
import { useHubAvatarLook } from "../game/hub/useHubAvatarLook";
import { useHubStore } from "../game/hub/hubStore";
import { useFleetPoseReader } from "../hooks/usePhysicsInterpolator";
import { snapshotEntity, useNetworkStore } from "../store/session/networkStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useDispatchStore } from "../store/missions/dispatchStore";
import type { RosterEntity } from "./rosterSelector";
import { modelOffset } from "./tools/roadLamps";
import { driverCabin } from "./drivers/driverCabin";
import { createCabinVisibility, roadPassengers, roadPassengerSpot, type RoadPassenger } from "./drivers/heroPassengers";
import { createPassengerSelector, createPlayerPassengerSelector } from "./drivers/rideSharePassengers";
import { RoadHeroDriver } from "./drivers/LocalHeroDriver";

const noActor = () => undefined;

function Passenger({ car, passenger }: { car: RosterEntity; passenger: RoadPassenger }) {
  const id = passenger.rider ?? `rideshare-${car.id}-${passenger.seat}`;
  const { look, local } = useHubAvatarLook(id, undefined, passenger.rider ? undefined : heroVariant(passenger.index));
  const hat = look.appearance.headwear === "hat";
  const spot = useMemo(() => roadPassengerSpot(car.vehicle_id, passenger.seat, hat), [car.vehicle_id, passenger.seat, hat]);
  return spot ? <group name={`road-passenger-${id}`} position={spot.position}>
    <HubCharacter heroOnly actorId={id} look={look} bus={spot} allowLocalAssetFiles={local} readActor={noActor} />
  </group> : null;
}

function RoadParty({ car, seats }: { car: RosterEntity; seats: ReadonlyMap<string, RoadPassenger> }) {
  const root = useRef<Group>(null);
  const offset = useMemo(() => new Vector3(), []);
  const read = useFleetPoseReader();
  useFrame(() => {
    const group = root.current;
    if (!group) return;
    const pose = read(car.id);
    group.visible = Boolean(pose);
    if (!pose) return;
    group.position.fromArray(pose.position);
    group.quaternion.fromArray(pose.rotation);
    modelOffset(car, offset);
    group.position.add(offset.applyQuaternion(group.quaternion));
  }, -20);
  return <group ref={root} visible={false} name={`road-party-${car.id}`}>
    {Array.from(seats.values(), passenger =>
      <Passenger key={passenger.rider ?? passenger.seat} car={car} passenger={passenger} />)}
  </group>;
}

/** Keep the local cabin mounted. Only nearby occupied cars need remote rigs. */
export function GameplayDrivers({ cars }: { cars: readonly RosterEntity[] }) {
  const parties = useDispatchStore(useMemo(() => createPassengerSelector(), []));
  const players = useHubStore(useMemo(() => createPlayerPassengerSelector(), []));
  const seats = useMemo(() => roadPassengers(parties, players), [parties, players]);
  const read = useFleetPoseReader();
  const lowDetail = useRenderSettingsStore(state => state.lowDetail);
  const playerId = useNetworkStore(state => state.playerId);
  const booked = players.find(row => row.rider === playerId)?.driver;
  const remote = useMemo(() => cars.filter(car => car.id !== playerId && car.id !== booked && driverCabin(car.vehicle_id)),
    [cars, playerId, booked]);
  const select = useMemo(() => createCabinVisibility(), []);
  const next = useRef(0);
  const [near, setNear] = useState<string[]>([]);
  useFrame(({ camera, clock, size }) => {
    if (clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + .1;
    const { snapshot } = useNetworkStore.getState();
    const { actors } = useHubStore.getState();
    setNear(select(remote, id => seats.has(id) || (!actors[id] && snapshotEntity(snapshot, id)?.driver)
      ? read(id) : undefined, camera, size.height, lowDetail));
  });
  return <group name="occupied-gameplay-drivers">
    {cars.map(car => {
      if (car.id !== playerId && car.id !== booked && !near.includes(car.id)) return null;
      const passengers = seats.get(car.id);
      return <Fragment key={car.id}>
        <RoadHeroDriver car={car} />
        {passengers && <RoadParty car={car} seats={passengers} />}
      </Fragment>;
    })}
  </group>;
}
