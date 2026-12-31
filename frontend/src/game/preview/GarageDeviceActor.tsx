import { Suspense, useMemo } from "react";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useSocialStore } from "../../store/social/socialStore";
import type { CharacterChoice } from "../characters/characterCatalog";
import { GarageDriver } from "../characters/GarageDriver";
import { roomWalker } from "./garageWalkInput";
import { PreviewContactShadow } from "./PreviewContactShadow";

/** Keep the equipped character at their last walking pose when the fleet
 * device takes over input. This is a room-space sibling of the vehicle, not
 * a child of its turntable, loading boundary, or inspection camera. */
export function GarageDeviceActor({ choice }: { choice: CharacterChoice }) {
  const parkingKey = useSocialStore(s => {
    const profile = s.view?.profile;
    return profile ? JSON.stringify([profile.id, profile.active_character_id]) : "local";
  });
  const walker = useMemo(() => roomWalker(parkingKey), [parkingKey]);
  return <group name="garage-device-actor" position={[walker.x, 0, walker.z]} rotation-y={walker.yaw}>
    <AssetBoundary resetKey={choice.id} fallback={null}>
      <Suspense fallback={null}>
        <GarageDriver choice={choice} upright rosterPreview />
        <PreviewContactShadow footprint={[.52, .46]} />
      </Suspense>
    </AssetBoundary>
  </group>;
}
