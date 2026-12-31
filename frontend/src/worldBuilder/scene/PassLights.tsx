import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import type { LayoutObject } from "../document/layoutDocument";
import { useStreetLampBatch } from "../../world/streetLampBatch";
import { brightness, fixturePlan } from "./fixtureLighting";
import { createInstanceVisibility } from "./instanceVisibility";

type Props = { objects: LayoutObject[]; tilePrefix: string; hiddenIds?: ReadonlySet<string>; exclude: string | null };

export function FixtureLights({objects, tilePrefix, exclude, hiddenIds}: Props) {
  const faces = useMemo(()=>fixturePlan(objects, tilePrefix, exclude), [objects, tilePrefix, exclude]);
  return faces.length ? <LensBatch faces={faces} hiddenIds={hiddenIds}/> : null;
}

// One mesh and motion preference subscription per populated tile. Only changed
// colors are uploaded. A damaged feed affects brightness, never the tunnel roof.
function LensBatch({faces, hiddenIds}: {faces: ReturnType<typeof fixturePlan>; hiddenIds?: ReadonlySet<string>}) {
  const ref = useRef<InstancedMesh>(null);
  const outdoor = useStreetLampBatch(ref, faces, hiddenIds);
  const visibility = useRef<ReturnType<typeof createInstanceVisibility> | null>(null);
  const reduced = useRef(true);
  useEffect(()=>{
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const update = ()=>{ reduced.current = !!media?.matches; };
    update();
    media?.addEventListener("change", update);
    return ()=>media?.removeEventListener("change", update);
  },[]);
  const colors = useMemo(()=>faces.map(f=>new Color(f.color)),[faces]);
  const values = useRef<Float32Array>(new Float32Array(0));
  const tint = useMemo(()=>new Color(),[]);
  useLayoutEffect(()=>{
    const mesh = ref.current!, pose = new Object3D();
    faces.forEach((face,i)=>{
      pose.position.fromArray(face.position);
      pose.rotation.y = face.yaw;
      pose.scale.fromArray(face.size);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      mesh.setColorAt(i, colors[i]);
    });
    values.current = new Float32Array(faces.length).fill(1);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.computeBoundingSphere();
    visibility.current = createInstanceVisibility(mesh, faces.map(f=>f.id));
  },[faces,colors]);
  useLayoutEffect(()=>{ visibility.current?.setHidden(hiddenIds); },[faces, hiddenIds]);
  useFrame(()=>{
    const mesh = ref.current;
    if (!mesh?.visible) return;
    const snapshot = useNetworkStore.getState().snapshot;
    const health = snapshot?.asset_health;
    const time = vehiclePresentationSeconds(snapshot);
    let changed = false;
    for (let i=0; i<faces.length; i++) {
      const face = faces[i], hp = health?.[face.key] ?? health?.[face.source] ?? face.maxHp;
      const daylightGain = face.outdoor && outdoor ? .065 + .935 * outdoor.power.current : 1;
      const value = Math.fround(brightness(face,hp,time,reduced.current) * daylightGain);
      if (value === values.current[i]) continue;
      values.current[i] = value;
      mesh.setColorAt(i, tint.copy(colors[i]).multiplyScalar(value));
      changed = true;
    }
    if (changed) mesh.instanceColor!.needsUpdate = true;
  });
  return <instancedMesh name="fixture-lenses" ref={ref} args={[undefined, undefined, faces.length]}>
    <boxGeometry/><meshBasicMaterial toneMapped={false}/>
  </instancedMesh>;
}
