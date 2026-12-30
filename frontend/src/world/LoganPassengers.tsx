import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { type Group, Vector3 } from "three";
import { heroVariant } from "../game/characters/heroVariants";
import { HubCharacter } from "../game/hub/HubCharacter";
import type { BusSpot } from "../vehicles/bus/busLayout";

// Measured 39T cushion centres, in metres relative to the front hinge.
// The seated solver uses +Z forward. These are scenery seats, independent
// of network boarding slots, the equipped player and the City Bus roster.
function windowSeat(y: number, z: number): BusSpot {
  return { position: [.948, y, z], floor: .455, standing: false, eye: [.948, y + .79, z + .095],
    left: [.095, .195, .265], right: [-.095, .195, .265] };
}
const seats = [windowSeat(.980, .80), windowSeat(.977, 1.53)];
const noWalkingActor = () => undefined;

export function LoganPassengers() {
  const cabin = useRef<Group>(null);
  const origin = useMemo(() => new Vector3(), []);
  const [near, setNear] = useState(false);
  useFrame(({ camera }) => {
    if (!cabin.current) return;
    const range = near ? 60 : 45;
    const visible = cabin.current.getWorldPosition(origin).distanceToSquared(camera.position) < range * range;
    if (near !== visible) setNear(visible);
  });
  return <group ref={cabin} name="logan-trolley-cabin" dispose={null}>
    {near && seats.map((spot, index) => (
      <group key={index} position={spot.position} name="logan-trolley-seat">
        <HubCharacter heroOnly actorId={`logan-trolley-guest-${index}`} look={heroVariant(index + 1)}
          bus={spot} readActor={noWalkingActor} />
      </group>
    ))}
  </group>;
}
