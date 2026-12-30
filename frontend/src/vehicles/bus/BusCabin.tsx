import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { type Group, Vector3 } from "three";
import { shallow } from "zustand/shallow";
import { HubCharacter } from "../../game/hub/HubCharacter";
import { useHubAvatarLook } from "../../game/hub/useHubAvatarLook";
import { useHubStore } from "../../game/hub/hubStore";
import { driverAppearance } from "../../game/characters/driverAppearance";
import type { CharacterChoice } from "../../game/characters/characterCatalog";
import { snapshotEntity, useNetworkStore } from "../../store/session/networkStore";
import { createBusCrowd, defaultPassenger, practicePassengers, type BusOccupant } from "./busCrowd";
import { busDriverSpot, busSpot, type BusSpot, type BusRider } from "./busLayout";

const noWalkingActor = () => undefined;
function LocalRider({ id, spot }: { id: string; spot: BusSpot }) {
  const { look, local } = useHubAvatarLook(id);
  return <group position={spot.position} name="city-bus-local-occupant">
    <HubCharacter actorId={id} look={look} bus={spot} allowLocalAssetFiles={local} readActor={noWalkingActor} />
  </group>;
}

const palettes = new WeakMap<CharacterChoice, ReturnType<typeof driverAppearance>>();
function appearance(id: string, index: number) {
  const look = snapshotEntity(useNetworkStore.getState().snapshot, id)?.driver;
  if (look) return look;
  const choice = useHubStore.getState().characters[id];
  if (choice && !palettes.has(choice)) palettes.set(choice, driverAppearance(choice));
  return (choice && palettes.get(choice)) || defaultPassenger(index);
}

type Props = { riders?: readonly BusRider[]; count?: number; driver?: string | null };

/** Always mounted inside the interpolated hull. Only the local player leases
 * the full hero. Network transforms alone never rebuild the passenger draw. */
export function BusCabin({ riders = [], count = 0, driver }: Props) {
  const local = useNetworkStore(s => s.playerId);
  const guest = riders.find(rider => rider.id === local);
  const spot = driver && driver === local ? busDriverSpot : guest && busSpot(guest.index, guest.standing);
  const group = useRef<Group>(null);
  const origin = useMemo(() => new Vector3(), []);
  const state = useRef({ people: [] as BusOccupant[], count: -1, crowd: undefined as ReturnType<typeof createBusCrowd> | undefined });
  useLayoutEffect(() => {
    const current = state.current;
    return () => { current.crowd?.dispose(); current.crowd = undefined; };
  }, []);
  useFrame(({ camera }) => {
    const root = group.current;
    if (!root) return;
    root.visible = root.getWorldPosition(origin).distanceToSquared(camera.position) < 60 * 60;
    if (!root.visible) return;
    const current = state.current;
    let dirty = !current.crowd || current.count !== count;
    let used = 0;
    function include(id: string, index: number, place: BusSpot) {
      if (id === local || !place) return;
      const previous = current.people[used], look = appearance(id, index);
      if (place !== previous?.spot || !shallow(previous.look, look)) {
        current.people[used] = { spot: place, look };
        dirty = true;
      }
      used++;
    }
    if (driver) include(driver, 0, busDriverSpot);
    for (const rider of riders) include(rider.id, rider.index + 1, busSpot(rider.index, rider.standing));
    if (!dirty && current.people.length === used) return;
    current.people.length = used;
    current.count = count;
    current.crowd?.dispose();
    current.crowd = createBusCrowd([...current.people, ...practicePassengers(count)]);
    root.add(current.crowd.mesh);
  });
  return <>
    <group ref={group} name="city-bus-cabin" dispose={null} />
    {spot && <LocalRider id={local} spot={spot} />}
  </>;
}
