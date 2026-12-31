import type { SignalPart } from "../roads/downtownFixtures";
import { regionalHead, regionalIndication } from "../roads/regionalSignals";
import { useFrame } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D, Shape } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useWorldStore } from "../../store/world/worldStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { partTransform } from "../document/layoutDocument";
import { signalApproach, movementIndication, signalLenses } from "./trafficSignal";

// Native local +Y points straight up. Rotate in the plane of the lens.
const arrow=new Shape();
arrow.moveTo(0,1);arrow.lineTo(.92,.06);arrow.lineTo(.58,-.24);arrow.lineTo(.235,.12);
arrow.lineTo(.235,-.88);arrow.lineTo(-.235,-.88);arrow.lineTo(-.235,.12);
arrow.lineTo(-.58,-.24);arrow.lineTo(-.92,.06);arrow.closePath();
const bright = signalLenses.map(lens => new Color(lens.color));
const unlit = new Color("#11161a");

export function TrafficSignalLenses({items, live}: {items: SignalPart[]; live?: boolean}) {
  const mesh = useRef<InstancedMesh>(null);
  const arrows=useRef<InstancedMesh>(null);
  const directional=useMemo(()=>items.some(i=>i.movement),[items]);
  const approaches = useMemo(() => items.map(item => item.signalGroup ?? regionalHead(item.adjacentId??item.id) ?? signalApproach(item.yaw)), [items]);
  const displayed = useRef<string[]>([]);

  const update = useCallback((seconds: number) => {
    const target = mesh.current;
    if (!target) return;
    let changed = false;
    const {map,regionalSignals}=useWorldStore.getState();
    const controlled=!!live && map?.map_id==="binational_practice" && map.combat_world_id!=null;
    const now=performance.now();
    approaches.forEach((approach,i)=>{
      const indication=typeof approach==="number" ? movementIndication(approach,seconds,items[i].program,items[i].movement)
        : regionalIndication(approach,regionalSignals,now,controlled);
      if (displayed.current[i] === indication) return;
      displayed.current[i] = indication;
      changed = true;
      signalLenses.forEach((lens, j) => {
        const active=lens.indication===indication;
        target.setColorAt(3*i+j,active && !items[i].movement ? bright[j] : unlit);
        if(items[i].movement)arrows.current?.setColorAt(3*i+j,active?bright[j]:unlit);
      });
    });
    if (changed && target.instanceColor) target.instanceColor.needsUpdate = true;
    if(changed && arrows.current?.instanceColor)arrows.current.instanceColor.needsUpdate=true;
  }, [approaches,live,items]);
  useLayoutEffect(() => {
    const target = mesh.current!;
    const pose = new Object3D();
    items.forEach((item, i) => signalLenses.forEach((lens, j) => {
      const transform = partTransform(item, {shape:"box", position:[-.11, lens.y, -.189], size:[1, 1, 1]});
      pose.position.fromArray(transform.position);
      pose.rotation.set(0,transform.yaw-Math.PI/2,0);
      const radius=item.repeater || item.program || item.id.startsWith("bin-") ? .101 : .08;
      pose.scale.setScalar(radius*item.size[1]);
      pose.scale.z=1;
      pose.updateMatrix();
      target.setMatrixAt(3 * i + j, pose.matrix);
      if(arrows.current){
        if(item.movement){
          pose.translateZ(.009);
          pose.scale.multiplyScalar(1.08);
          pose.rotateZ(item.movement==="left"?Math.PI/2:item.movement==="right"?-Math.PI/2:0);
        }else pose.scale.setScalar(0);
        pose.updateMatrix();
        arrows.current.setMatrixAt(3*i+j,pose.matrix);
      }
    }));
    target.instanceMatrix.needsUpdate = true;
    target.computeBoundingSphere();
    if(arrows.current){
      arrows.current.instanceMatrix.needsUpdate=true;
      arrows.current.computeBoundingSphere();
    }
    displayed.current = [];
    update(live ? vehiclePresentationSeconds(useNetworkStore.getState().snapshot) : 0);
  }, [items, live, update]);
  useFrame(() => {
    update(live ? vehiclePresentationSeconds(useNetworkStore.getState().snapshot) : performance.now()/1000);
  });
  return <><instancedMesh name="traffic-signal-lenses" ref={mesh} args={[undefined, undefined, items.length * 3]}
    raycast={() => {}}>
    <circleGeometry args={[1, 28]}/>
    <meshBasicMaterial toneMapped={false}/>
  </instancedMesh>
    {directional && <instancedMesh name="lane-direction-arrows" ref={arrows}
      args={[undefined,undefined,items.length*3]} raycast={()=>{}}>
      <shapeGeometry args={[arrow]}/><meshBasicMaterial toneMapped={false}/>
    </instancedMesh>}
  </>;
}
