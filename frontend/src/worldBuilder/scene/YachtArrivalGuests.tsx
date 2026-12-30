import { Suspense, useMemo } from "react";
import { heroVariant } from "../../game/characters/heroVariants";
import { HubCharacter } from "../../game/hub/HubCharacter";
import type { HubActor } from "../../game/hub/hubStore";

type GuestProps = { slot: number; id: string; readActor: () => HubActor | undefined };

/** Yacht previews and ride-share arrivals keep one dressed hero per slot.
 * Wait for that rig and its outfit at every distance and quality setting. */
export function YachtArrivalGuest({ slot, id, readActor }: GuestProps) {
  const look = useMemo(() => heroVariant(slot), [slot]);
  return <Suspense fallback={null}>
    <HubCharacter actorId={id} look={look} readActor={readActor} heroOnly />
  </Suspense>;
}
