import { useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import { createCurbsideFleet } from "./curbsideFleet";

export function CurbsidePassengers() {
  const present = useDispatchStore(state => !!state.board?.rideshare_parties?.length);
  return present ? <CurbsideFleet /> : null;
}

function CurbsideFleet() {
  const group = useRef<Group>(null), fleet = useRef<ReturnType<typeof createCurbsideFleet> | null>(null);
  useLayoutEffect(() => {
    const owned = createCurbsideFleet();
    group.current?.add(owned.root);
    fleet.current = owned;
    return () => { fleet.current = null; owned.dispose(); };
  }, []);
  useFrame(({ camera, size, clock }) => {
    fleet.current?.update(useDispatchStore.getState().board?.rideshare_parties, camera, size.height,
      clock.elapsedTime, useRenderSettingsStore.getState().lowDetail);
  });
  return <group ref={group} dispose={null} />;
}
