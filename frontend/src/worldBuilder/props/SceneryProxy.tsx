import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D } from "three";
import { motorYachtGeometry } from "./motorYachtGeometry";
import { TimesSquareProxy } from "./TimesSquareSurfaces";
import { TIMES_SQUARE_PIECE } from "./timesSquareSource";
import type { LayoutObject, V3 } from "../document/layoutDocument";

// Normalized silhouettes for civic landmarks that also need to read in a
// non-staging checkout. The underlying authored collision is shared by all LODs.
const cylinder = (radius: number, height: number, y: number, color: string) =>
  <mesh position={[0, y, 0]}><cylinderGeometry args={[radius, radius, height, 20]}/>
    <meshStandardMaterial color={color}/></mesh>;

function BoxProxy({ item }: { item: LayoutObject }) {
  // The registered scenery packs use normalized box parts, including the 96
  // refinery volumes. Paint them with one instanced draw per placement.
  const ref = useRef<InstancedMesh>(null);
  // The registered dinghy has one blue, non-solid sail panel in its distance
  // silhouette. Its mast and hull stay visible when it is tied up.
  const parts = useMemo(() => item.piece === "stage-marina-blue-sail-dinghy"
    ? item.parts.filter(part => !(part.solid === false && part.color === "#456e97"))
    : item.parts, [item]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const pose = new Object3D(), color = new Color();
    parts.forEach((part, i) => {
      pose.position.fromArray(part.position);
      pose.scale.fromArray(part.size);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      mesh.setColorAt(i, color.set(part.color ?? item.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [item, parts]);
  return <instancedMesh ref={ref} args={[undefined, undefined, parts.length]}><boxGeometry/>
    <meshStandardMaterial roughness={.85}/></instancedMesh>;
}

const shelterParts: [V3, V3, string][] = [
  [[0,.97,0],[1,.06,1],"#485d66"], [[0,.5,-.46],[.94,.86,.045],"#82999c"],
  [[-.46,.47,0],[.035,.94,.87],"#58686b"], [[.46,.47,0],[.035,.94,.87],"#58686b"],
  [[0,.19,-.15],[.78,.065,.38],"#996e4d"], [[-.28,.09,-.15],[.04,.18,.24],"#465459"],
  [[.28,.09,-.15],[.04,.18,.24],"#465459"],
];

export function MotorYachtProxy() {
  const geometry=useMemo(()=>motorYachtGeometry(),[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name="motor-yacht-silhouette" geometry={geometry}>
    <meshStandardMaterial vertexColors roughness={.72} metalness={.09}/>
  </mesh>;
}

export function SceneryProxy({ item }: { item: LayoutObject }) {
  if (item.piece === "stage-yacht") return <MotorYachtProxy/>;
  if (item.piece === TIMES_SQUARE_PIECE) return <TimesSquareProxy/>;
  if (["stage-prop-10", "stage-prop-55", "stage-prop-208"].includes(item.piece)) return <group>
    {cylinder(.5,.15,.075,"#afa99c")}{cylinder(.465,.02,.157,"#6e9fa2")}
    {cylinder(.075,.68,.48,"#a6a59d")}{cylinder(.22,.08,.72,"#bab5a5")}
    {cylinder(.045,.16,.87,"#a6a59d")}{cylinder(.11,.05,.975,"#bab5a5")}
  </group>;
  if (item.piece === "stage-prop-139") return <group>{shelterParts.map(([position, size, color], i) =>
    <mesh key={i} position={position} scale={size}><boxGeometry/><meshStandardMaterial color={color}/></mesh>
  )}</group>;
  return <BoxProxy item={item}/>;
}
