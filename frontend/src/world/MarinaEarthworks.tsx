import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, Color, Mesh, PlaneGeometry, type Group } from "three";
import layout from "../../../avenlab-server/src/assets/staging-earthworks.json";
import { useMotionView } from "../store/session/networkViews";

const { surface, pile, truck } = layout;
const soilColor = "#795339";
const paint = "#d5a13a";
const rubber = "#232728";
const steel = "#3e4342";
const bed = "#514c40";
const span = (pile.grid - 1) * pile.spacing;
const rockOffsets = [
  [-0.32, -0.22], [0.33, -0.18], [0.12, 0.25], [-0.10, 0.32], [0.04, -0.05], [-0.21, 0.08],
];

function Stockpile() {
  const mesh = useRef<Mesh<PlaneGeometry>>(null);
  const previous = useRef<number | undefined>(undefined);
  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(span, span, pile.grid - 1, pile.grid - 1);
    plane.rotateX(-Math.PI / 2);
    plane.setAttribute("color", new BufferAttribute(new Float32Array(pile.grid ** 2 * 4), 4));
    return plane;
  }, []);
  const color = useMemo(() => new Color(soilColor), []);
  useFrame(() => {
    const view = useMotionView.getState().snapshot?.construction?.earthworks;
    if (!mesh.current || !view || view.revision === previous.current) return;
    previous.current = view.revision;
    const shape = mesh.current.geometry;
    const heights = shape.getAttribute("position");
    const colors = shape.getAttribute("color");
    view.heights.forEach((height, index) => {
      const shade = 0.9 + height / 5800 + (index % 5) * 0.035;
      heights.setY(index, height / 1000);
      colors.setXYZW(index, color.r * shade, color.g * shade, color.b * shade, Math.min(1, height / 65));
    });
    heights.needsUpdate = true;
    colors.needsUpdate = true;
    shape.computeVertexNormals();
    mesh.current.visible = true;
  });
  const [x, z] = pile.center;
  return <mesh ref={mesh} geometry={geometry} position={[x, surface + 0.008, z]}
    visible={false} castShadow receiveShadow frustumCulled={false}>
    <meshStandardMaterial vertexColors transparent alphaTest={0.1} roughness={1}/>
  </mesh>;
}

function TruckBox({ position, size, color, metalness = 0.18 }: {
  position: [number, number, number]; size: [number, number, number]; color: string; metalness?: number;
}) {
  return <mesh position={position} castShadow receiveShadow>
    <boxGeometry args={size}/><meshStandardMaterial color={color} roughness={0.68} metalness={metalness}/>
  </mesh>;
}

function HaulTruck() {
  const fill = useRef<Mesh>(null);
  const { bedCenter, bedLength, bedWidth, bedFloor, bedRim } = truck;
  const wall = bedRim - bedFloor;
  const [x, z] = truck.position;
  useFrame(() => {
    const shape = fill.current;
    const view = useMotionView.getState().snapshot?.construction?.earthworks;
    if (!shape || !view) return;
    const load = view.truckLoad;
    const spread = Math.sqrt(Math.min(1, load / 1.45));
    const height = load / Math.max(0.05, spread ** 2 * bedWidth * bedLength);
    shape.position.set(0, bedFloor + height / 2 + 0.007, bedCenter);
    shape.scale.set(bedWidth * spread, height, bedLength * spread);
    shape.visible = load > 0.002;
  });
  return <group position={[x, surface, z]} rotation={[0, Math.PI / 2, 0]}>
    <TruckBox position={[0, 0.62, 0]} size={[2.12, 0.46, 5.35]} color={steel}/>
    <TruckBox position={[0, 0.90, bedCenter]} size={[bedWidth + 0.24, 0.06, bedLength + 0.24]} color={bed}/>
    <TruckBox position={[0, 1.23, 2.03]} size={[2.18, 0.60, 1.24]} color={paint}/>
    <TruckBox position={[0, 1.48, 0.81]} size={[2.16, 1.10, 1.24]} color={paint}/>
    <TruckBox position={[0, 1.74, 1.437]} size={[1.90, 0.42, 0.025]} color="#526b74" metalness={0.44}/>
    <TruckBox position={[0, 1.74, 0.178]} size={[1.55, 0.35, 0.025]} color="#455b63" metalness={0.44}/>
    {[-1, 1].map(side => <group key={side}>
      <TruckBox position={[side * 1.092, 1.74, 0.84]} size={[0.026, 0.40, 0.97]} color="#526b74" metalness={0.44}/>
      <TruckBox position={[side * 1.31, 1.60, 1.20]} size={[0.21, 0.16, 0.22]} color={steel}/>
      <TruckBox position={[side * (bedWidth / 2 + 0.06), bedFloor + wall / 2, bedCenter]}
        size={[0.12, wall, bedLength + 0.24]} color={paint}/>
      <TruckBox position={[side * 0.88, 1.22, 2.66]} size={[0.29, 0.21, 0.055]} color="#f2e0b9"/>
      <TruckBox position={[side * 0.96, 1.04, -2.66]} size={[0.28, 0.18, 0.06]} color="#a63c31"/>
      {[-1.79, 1.82].map(axle => <group key={axle} position={[side * 1.07, 0.51, axle]} rotation={[0, 0, Math.PI / 2]}>
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[0.51, 0.51, 0.36, 16]}/><meshStandardMaterial color={rubber} roughness={0.93}/>
        </mesh>
        <mesh position={[0, -side * 0.19, 0]}>
          <cylinderGeometry args={[0.24, 0.24, 0.03, 12]}/><meshStandardMaterial color="#8c9290" metalness={0.54} roughness={0.5}/>
        </mesh>
      </group>)}
    </group>)}
    {[-1, 1].map(end => <TruckBox key={end} position={[0, bedFloor + wall / 2, bedCenter + end * (bedLength / 2 + 0.06)]}
      size={[bedWidth, wall, 0.12]} color={paint}/>)}
    <TruckBox position={[0, 0.63, -2.70]} size={[2.39, 0.17, 0.16]} color={steel}/>
    <TruckBox position={[0, 0.70, 2.71]} size={[2.39, 0.20, 0.18]} color={steel}/>
    <TruckBox position={[0, 1.21, 2.66]} size={[1.43, 0.32, 0.045]} color={rubber}/>
    <mesh ref={fill} visible={false} receiveShadow>
      <boxGeometry/><meshStandardMaterial color={soilColor} roughness={1}/>
    </mesh>
  </group>;
}

function LooseSoil() {
  const spills = useRef<Group>(null);
  const stream = useRef<Group>(null);
  useFrame(() => {
    const soil = useMotionView.getState().snapshot?.construction?.earthworks;
    spills.current?.children.forEach((node, i) => {
      const spill = soil?.spills[i];
      node.visible = Boolean(spill);
      if (!spill) return;
      const radius = 0.9 * Math.cbrt(spill.volume);
      node.position.set(spill.x, surface + 0.01, spill.z);
      node.scale.set(radius, radius * 0.52, radius);
    });
    if (!stream.current) return;
    const drop = soil?.falling;
    stream.current.visible = Boolean(drop);
    if (!drop) return;
    const [x, y, z] = drop.origin;
    const spread = Math.cbrt(drop.volume / 0.55);
    stream.current.children.forEach((node, i) => {
      const [dx, dz] = rockOffsets[i];
      node.position.set(x + dx * spread, drop.height + (y - drop.height) * i * 0.15, z + dz * spread);
      node.scale.setScalar(spread * (0.11 - i * 0.007));
    });
  });
  return <>
    <group ref={spills}>
      {Array.from({ length: 16 }, (_, id) => <mesh key={id} visible={false} castShadow receiveShadow>
        <sphereGeometry args={[1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2]}/>
        <meshStandardMaterial color={soilColor} roughness={1}/>
      </mesh>)}
    </group>
    <group ref={stream} visible={false}>
      {rockOffsets.map(([x, z]) => <mesh key={x + ":" + z}>
        <icosahedronGeometry args={[1, 0]}/><meshStandardMaterial color={soilColor} roughness={1}/>
      </mesh>)}
    </group>
  </>;
}

export function MarinaEarthworks() {
  const available = useMotionView(s => Boolean(s.snapshot?.construction?.earthworks));
  if (!available) return null;
  return <><Stockpile/><HaulTruck/><LooseSoil/></>;
}
