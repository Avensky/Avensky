import type { SignalPart } from "../roads/downtownFixtures";
import { regionalHead, regionalIndication } from "../roads/regionalSignals";
import { useFrame } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useWorldStore } from "../../store/world/worldStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { partTransform } from "../document/layoutDocument";
import { signalApproach, signalIndication, signalLenses } from "./trafficSignal";

const bright = signalLenses.map(lens => new Color(lens.color));
const unlit = new Color("#241e1a");

export function TrafficSignalLenses({items, live}: {items: SignalPart[]; live?: boolean}) {
  const mesh = useRef<InstancedMesh>(null);
  const approaches = useMemo(() => items.map(item => item.signalGroup ?? regionalHead(item.id) ?? signalApproach(item.yaw)), [items]);
  const displayed = useRef<string[]>([]);

  const update = useCallback((seconds: number) => {
    const target = mesh.current;
    if (!target) return;
    let changed = false;
    const {map,regionalSignals}=useWorldStore.getState();
    const controlled=!!live && map?.map_id==="binational_practice" && map.combat_world_id!=null;
    const now=performance.now();
    approaches.forEach((approach,i)=>{
      const indication=typeof approach==="number" ? signalIndication(approach,seconds)
        : regionalIndication(approach,regionalSignals,now,controlled);
      if (displayed.current[i] === indication) return;
      displayed.current[i] = indication;
      changed = true;
      signalLenses.forEach((lens, j) => {
        target.setColorAt(3 * i + j, lens.indication === indication ? bright[j] : unlit);
      });
    });
    if (changed && target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [approaches,live]);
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
    update(live ? vehiclePresentationSeconds(useNetworkStore.getState().snapshot) : 0);
  });
  return <instancedMesh name="traffic-signal-lenses" ref={mesh} args={[undefined, undefined, items.length * 3]}
    raycast={() => {}}>
    <circleGeometry args={[1, 12]}/>
    <meshBasicMaterial toneMapped={false}/>
  </instancedMesh>;
}
