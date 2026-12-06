import { useFrame } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { partTransform, type LayoutObject } from "../document/layoutDocument";
import { signalApproach, signalIndication, signalLenses } from "./trafficSignal";

const bright = signalLenses.map(lens => new Color(lens.color));
const unlit = new Color("#241e1a");

export function TrafficSignalLenses({items, live}: {items: LayoutObject[]; live?: boolean}) {
  const mesh = useRef<InstancedMesh>(null);
  const approaches = useMemo(() => items.map(item => signalApproach(item.yaw)), [items]);
  const displayed = useRef<string[]>([]);

  const update = useCallback((seconds: number) => {
    const target = mesh.current;
    if (!target) return;
    let changed = false;
    for (const approach of [0, 1] as const) {
      const indication = signalIndication(approach, seconds);
      if (displayed.current[approach] === indication) continue;
      displayed.current[approach] = indication;
      approaches.forEach((value, i) => {
        if (value !== approach) return;
        signalLenses.forEach((lens, j) => {
          target.setColorAt(3 * i + j, lens.indication === indication ? bright[j] : unlit);
        });
      });
      changed = true;
    }
    if (changed && target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [approaches]);
  useLayoutEffect(() => {
    const target = mesh.current!;
    const pose = new Object3D();
    items.forEach((item, i) => signalLenses.forEach((lens, j) => {
      const transform = partTransform(item, {shape:"box", position:[-.11, lens.y, -.189], size:[1, 1, 1]});
      pose.position.fromArray(transform.position);
      pose.rotation.y = transform.yaw - Math.PI / 2;
      pose.scale.set(item.size[2] * .18, item.size[1] * .08, 1);
      pose.updateMatrix();
      target.setMatrixAt(3 * i + j, pose.matrix);
    }));
    target.instanceMatrix.needsUpdate = true;
    target.computeBoundingSphere();
    displayed.current = [];
    update(live ? vehiclePresentationSeconds(useNetworkStore.getState().snapshot) : 0);
  }, [items, live, update]);
  useFrame(() => {
    if (live) update(vehiclePresentationSeconds(useNetworkStore.getState().snapshot));
  });
  return <instancedMesh name="traffic-signal-lenses" ref={mesh} args={[undefined, undefined, items.length * 3]}
    raycast={() => {}}>
    <circleGeometry args={[1, 12]}/>
    <meshBasicMaterial toneMapped={false}/>
  </instancedMesh>;
}
