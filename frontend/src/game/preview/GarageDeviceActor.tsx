import { Suspense, useCallback, useLayoutEffect, useMemo } from "react";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useSocialStore } from "../../store/social/socialStore";
import type { CharacterChoice } from "../characters/characterCatalog";
import { useUIStore } from "../../store/menus/uiStore";
import { GarageDeviceCue } from "../characters/garageDeviceCue";
import { beginGarageDevice, endGarageDevice, presentGarageDevice, updateGarageDeviceActivity } from "./garageDeviceSession";
import { GarageDriver } from "../characters/GarageDriver";
import { roomWalker } from "./garageWalkInput";
import { PreviewContactShadow } from "./PreviewContactShadow";

/** Keep the equipped character at their last walking pose when the fleet
 * device takes over input. This is a room-space sibling of the vehicle, not
 * a child of its turntable, loading boundary, or inspection camera. */
export function GarageDeviceActor({ choice, activity }: { choice: CharacterChoice; activity: string }) {
  const parkingKey = useSocialStore(s => {
    const profile = s.view?.profile;
    return profile ? JSON.stringify([profile.id, profile.active_character_id]) : "local";
  });
  const walker = useMemo(() => roomWalker(parkingKey), [parkingKey]);
  const token = useMemo(() => ({}), [parkingKey]);
  useLayoutEffect(() => {
    beginGarageDevice(parkingKey, token);
    return () => endGarageDevice(token, useUIStore.getState().screen === "main");
  }, [parkingKey, token]);
  useLayoutEffect(() => { updateGarageDeviceActivity(token, activity); }, [token, activity]);
  const onPresented = useCallback(() => presentGarageDevice(token), [token]);
  return <group name="garage-device-actor" position={[walker.x, 0, walker.z]} rotation-y={walker.yaw}>
    <AssetBoundary resetKey={choice.id} fallback={null}>
      <Suspense fallback={null}>
        <GarageDeviceCue.Provider value={{ mode: "hold", activity, onPresented }}>
          <GarageDriver choice={choice} upright rosterPreview />
        </GarageDeviceCue.Provider>
        <PreviewContactShadow footprint={[.52, .46]} />
      </Suspense>
    </AssetBoundary>
  </group>;
}
