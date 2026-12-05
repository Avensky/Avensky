import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, Object3D, type Group, type InstancedMesh, type Mesh } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { groundAt, towPose } from "./softGround";

export function SoftGroundScene() {
  const truck = useRef<Group>(null), beacon = useRef<Mesh>(null), marks = useRef<InstancedMesh>(null);
  const last = useRef<ReturnType<typeof groundAt>>(undefined);
  const item = useMemo(() => new Object3D(), []), color = useMemo(() => new Color(), []);
  useFrame(() => {
    const network = useNetworkStore.getState();
    const time = vehiclePresentationSeconds(network.snapshot);
    const frame = network.connected ? groundAt(network.room_id, time) : undefined;
    const tracks = marks.current!, tow = truck.current!;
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
    tow.visible = frame?.patrol != null;
    if (!frame || frame.patrol == null) return;
    const [x,z,yaw] = towPose(frame.patrol + (frame.stopped ? 0 : Math.max(0,time-frame.time)));
    tow.position.set(x, 0, z);
    tow.rotation.y = yaw;
    beacon.current!.visible = usePreferencesStore.getState().reducedMotion || Math.sin(time * 10) > 0;
  });
  return <>
    <instancedMesh ref={marks} args={[undefined, undefined, 96]} frustumCulled={false} visible={false}>
      <sphereGeometry args={[1, 8, 4]} /><meshStandardMaterial roughness={1} />
    </instancedMesh>
    <group ref={truck} visible={false} name="South Avenue recovery patrol">
      <mesh position={[0,0.63,0]}><boxGeometry args={[2.18,0.45,6.6]} /><meshStandardMaterial color="#292f32" /></mesh>
      <mesh position={[0,1.23,1.96]}><boxGeometry args={[2.22,0.92,2.68]} /><meshStandardMaterial color="#f29022" /></mesh>
      <mesh position={[0,2,1.63]}><boxGeometry args={[2.08,0.8,1.88]} /><meshStandardMaterial color="#233848" /></mesh>
      <mesh position={[0,2.43,1.63]}><boxGeometry args={[2.2,0.13,2]} /><meshStandardMaterial color="#fff1d9" /></mesh>
      <mesh ref={beacon} position={[0,2.59,1.6]}><boxGeometry args={[1.7,0.2,0.32]} /><meshBasicMaterial color="#ffb016" toneMapped={false} /></mesh>
      <mesh position={[0,1.54,-1.36]} rotation={[0.39,0,0]}><boxGeometry args={[0.38,0.4,4.2]} /><meshStandardMaterial color="#eb7320" /></mesh>
      <mesh position={[0,1.7,-3.24]}><boxGeometry args={[0.09,1.36,0.09]} /><meshStandardMaterial color="#383838" /></mesh>
      {[-1,1].map(sign => <group key={sign}>
        <mesh position={[sign,1,-1.4]}><boxGeometry args={[0.14,0.22,3.9]} /><meshStandardMaterial color="#ffb52e" /></mesh>
        <mesh position={[sign*0.82,1.28,3.31]}><boxGeometry args={[0.44,0.26,0.04]} /><meshBasicMaterial color="#fffad7" /></mesh>
        {[-2.25,2.1].map(z => <mesh key={z} rotation={[0,0,Math.PI/2]} position={[sign*1.03,0.51,z]}>
          <cylinderGeometry args={[0.51,0.51,0.36,12]} /><meshStandardMaterial color="#171a1c" />
        </mesh>)}
      </group>)}
    </group>
  </>;
}
