import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, Object3D, type Group, type InstancedMesh } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { groundAt } from "./softGround";
import { buildRecoveryFleet } from "./recoveryFleet";

export function SoftGroundScene() {
  const site = useRef<Group>(null), marks = useRef<InstancedMesh>(null);
  const fleet = useRef<ReturnType<typeof buildRecoveryFleet> | null>(null);
  useEffect(() => () => {
    if (!fleet.current) return;
    fleet.current.root.removeFromParent();
    fleet.current.dispose();
    fleet.current = null;
  }, []);
  const last = useRef<ReturnType<typeof groundAt>>(undefined);
  const item = useMemo(() => new Object3D(), []), color = useMemo(() => new Color(), []);
  useFrame(() => {
    const network = useNetworkStore.getState();
    const time = vehiclePresentationSeconds(network.snapshot);
    const frame = network.connected ? groundAt(network.room_id, time) : undefined;
    const tracks = marks.current!;
    if (last.current !== frame) {
      last.current = frame;
      tracks.count = 0;
      for (const [x,y,z,d,m] of frame?.tracks ?? []) {
        item.position.set(x, y + 0.009, z);
        item.scale.set(0.24 + 0.12*d, 0.006 + d*0.016, 0.24 + 0.12*d);
        item.updateMatrix();
        tracks.setMatrixAt(tracks.count, item.matrix);
        tracks.setColorAt(tracks.count++, color.set(m === 2 ? "#583c2c" : "#ad8957").multiplyScalar(1 - 0.65*d));
      }
      tracks.instanceMatrix.needsUpdate = true;
      if (tracks.instanceColor) tracks.instanceColor.needsUpdate = true;
    }
    tracks.visible = !!frame?.tracks.length;
    if (!frame || (!frame.patrols.length && !frame.cables.length)) {
      if (fleet.current) fleet.current.root.visible = false;
      return;
    }
    if (!fleet.current) {
      fleet.current = buildRecoveryFleet();
      site.current!.add(fleet.current.root);
    }
    fleet.current.update(frame.patrols, frame.cables, time, frame.time, usePreferencesStore.getState().reducedMotion);
  });
  return <>
    <instancedMesh ref={marks} args={[undefined, undefined, 96]} frustumCulled={false} visible={false}>
      <sphereGeometry args={[1, 8, 4]} /><meshStandardMaterial roughness={1} />
    </instancedMesh>
    <group ref={site} />
  </>;
}
