import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { type Group, Vector3 } from "three";
import { heroVariant } from "../../game/characters/heroVariants";
import { HubCharacter } from "../../game/hub/HubCharacter";
import { useHubAvatarLook } from "../../game/hub/useHubAvatarLook";
import { useNetworkStore } from "../../store/session/networkStore";
import { BusHandholds } from "./BusHandholds";
import { busDriverSpot, busSpot, practiceSeats, practiceSpots, type BusSpot, type BusRider } from "./busLayout";

const noWalkingActor = () => undefined;
// The passenger at the first strap has a clear path to the first window seat.
const reviewSpots = [busDriverSpot, busSpot(3, false), practiceSpots[0], busSpot(0, true), practiceSpots[1]];
const seatedReview = reviewSpots.map(spot => spot.standing ? busSpot(0, false) : spot);

function PlayerRider({ id, spot }: { id: string; spot: BusSpot }) {
  const { look, local } = useHubAvatarLook(id);
  return <group position={spot.position} name="city-bus-player">
    <HubCharacter heroOnly actorId={id} look={look} bus={spot} allowLocalAssetFiles={local} readActor={noWalkingActor} />
  </group>;
}

type Props = { preview?: boolean; previewStanding?: boolean; riders?: readonly BusRider[]; count?: number; driver?: string | null };

/** The garage cast never borrows a player's identity or prepared character.
 * Distant buses release the remote rigs. Always retain the local player. */
export function BusCabin({ preview = false, previewStanding = true, riders = [], count = 0, driver }: Props) {
  const local = useNetworkStore(s => s.playerId);
  const group = useRef<Group>(null);
  const origin = useMemo(() => new Vector3(), []);
  const [near, setNear] = useState(preview);
  useFrame(({ camera }) => {
    if (preview || !group.current) return;
    const range = near ? 60 : 45;
    const visible = group.current.getWorldPosition(origin).distanceToSquared(camera.position) < range * range;
    if (near !== visible) setNear(visible);
  });
  const guests = preview ? (previewStanding ? reviewSpots : seatedReview) : practiceSeats(count);
  return <group ref={group} name="city-bus-cabin" dispose={null}>
    <BusHandholds />
    {!preview && driver && (near || driver === local) &&
      <PlayerRider key={driver} id={driver} spot={busDriverSpot} />}
    {!preview && riders.map(({ id, index, standing }) => {
      const spot = busSpot(index, standing);
      return spot && (near || id === local) && <PlayerRider key={id} id={id} spot={spot} />;
    })}
    {(preview || near) && guests.map((spot, index) =>
      <group key={index} position={spot.position} name="city-bus-guest">
        <HubCharacter heroOnly garageSubject={preview} actorId={`city-bus-guest-${index}`} look={heroVariant(preview ? index : index + 1)}
          bus={spot} readActor={noWalkingActor} />
      </group>)}
  </group>;
}
