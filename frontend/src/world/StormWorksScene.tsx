import type { Group } from "three";
import {useEffect, useState, useRef} from "react";
import {useFrame} from "@react-three/fiber";
import {vehiclePresentationSeconds} from "../hooks/usePhysicsInterpolator";
import {usePreferencesStore} from "../store/preferences/preferencesStore";
import {useNetworkStore} from "../store/session/networkStore";
import {useMotionView} from "../store/session/networkViews";
import {buildWorkZone} from "./workZone";

function Crew() {
  const [zone] = useState(buildWorkZone);
  const container = useRef<Group>(null);
  useEffect(() => () => zone.dispose(), [zone]);
  useFrame(({camera}) => {
    const root = container.current;
    if (!root) return;
    const snapshot = useNetworkStore.getState().snapshot;
    const site = snapshot?.storm_works;
    root.visible = false;
    if (!site) return;
    root.position.fromArray(site.center);
    if (camera.position.distanceToSquared(root.position) > 320*320) return;
    root.rotation.y = site.yaw;
    root.visible = true;
    zone.update(site.started === null ? -1 : Math.max(0,vehiclePresentationSeconds(snapshot)-site.started),
      usePreferencesStore.getState().reducedMotion, site.paved);
  });
  return <group ref={container}><primitive object={zone.root} /></group>;
}

export function StormWorks() {
  const active = useMotionView(s => s.connected && s.snapshot?.storm_works != null);
  return active ? <Crew /> : null;
}
