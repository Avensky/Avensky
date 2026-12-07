import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Quaternion, Vector3 } from "three";
import { useMotionView } from "../store/session/networkViews";
import { MarinaEarthworks } from "./MarinaEarthworks";

const colors = ["#997250", "#697b86", "#836544"];
const marks = [[-391, -298], [-388, -298], [-391, -291], [-388, -291]];

function TrainingPallet({ id }: { id: number }) {
  const group = useRef<Group>(null);
  const position = useMemo(() => new Vector3(), []);
  const rotation = useMemo(() => new Quaternion(), []);
  useFrame((_, dt) => {
    const model = group.current;
    if (!model) return;
    const pose = useMotionView.getState().snapshot?.construction?.cargo.find(entry => entry.id === id);
    if (!pose) { model.visible = false; return; }
    position.fromArray(pose.position);
    rotation.fromArray(pose.rotation);
    const blend = model.visible ? 1 - Math.exp(-30 * dt) : 1;
    model.position.lerp(position, blend);
    model.quaternion.slerp(rotation, blend);
    model.visible = true;
  });
  return <group ref={group} visible={false}>
    {[-0.48, 0, 0.48].map(x => <mesh key={x} position={[x, -0.45, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.12, 0.14, 0.98]}/><meshStandardMaterial color="#856141" roughness={0.96}/>
    </mesh>)}
    <mesh position={[0, -0.36, 0]} castShadow receiveShadow>
      <boxGeometry args={[1.16, 0.07, 0.98]}/><meshStandardMaterial color="#ad865b" roughness={0.93}/>
    </mesh>
    <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
      <boxGeometry args={[1.04, 0.82, 0.91]}/><meshStandardMaterial color={colors[id] ?? colors[0]} roughness={0.78}/>
    </mesh>
    {[-0.34, 0.34].map(x => <mesh key={x} position={[x, 0.08, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.065, 0.88, 0.95]}/><meshStandardMaterial color={id === 1 ? "#253340" : "#694b35"} roughness={0.88}/>
    </mesh>)}
  </group>;
}

export function ConstructionYard() {
  const available = useMotionView(s => Boolean(s.snapshot?.construction));
  if (!available) return null;
  return <>
    <MarinaEarthworks/>
    {[0, 1, 2].map(id => <TrainingPallet key={id} id={id}/>)}
    {marks.map(([x, z]) => <mesh key={x + ":" + z} position={[x, 0.124, z]} rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[1.6, 0.10]}/><meshStandardMaterial color="#e2a53e" roughness={0.9}/>
    </mesh>)}
  </>;
}

