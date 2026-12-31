import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, CanvasTexture, Color, Mesh, PlaneGeometry, Shape, type Group } from "three";
import layout from "../../../avenlab-server/src/assets/staging-earthworks.json";
import { useMotionView } from "../store/session/networkViews";

import { assetAvailable } from "../assets/runtimeAssets";
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { HAUL_TRUCK } from "../vehicles/construction";
import { stagingTestVehicle } from "../vehicles/stagingTestVehicles";
import { prepareTatraBed, showTatraBed } from "../vehicles/tatraBed";

const { surface, pile, truck, yard, connector, dumpBay, bulkBay, turns } = layout;
const soilColor = "#795339";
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

function ParkedTatra({ url }: { url: string }) {
  const { scene } = useAssetGLTF(url, "/draco/");
  const { model, rig } = useMemo(() => {
    const model = scene.clone(true);
    return { model, rig: prepareTatraBed(model) };
  }, [scene]);
  const [x, z] = truck.position;
  useFrame((_, dt) => {
    const site = useMotionView.getState().snapshot?.construction?.earthworks;
    showTatraBed(rig, 0, site?.truckLoad ?? 0, dt);
  });
  return <group position={[x, surface, z]} rotation-y={Math.PI / 2} dispose={null}>
    <primitive object={model}/>
  </group>;
}

function YardSign({ label, position, width }: { label: string; position: [number, number, number]; width: number }) {
  const sign = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#182024";
      ctx.fillRect(0, 0, 512, 112);
      ctx.strokeStyle = "#efbe60";
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, 504, 104);
      ctx.fillStyle = "#efbe60";
      ctx.font = "bold 47px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 256, 56, 475);
    }
    return new CanvasTexture(canvas);
  }, [label]);
  useEffect(() => () => sign.dispose(), [sign]);
  return <sprite position={position} scale={[width, width * 112 / 512, 1]}>
    <spriteMaterial map={sign} toneMapped={false}/>
  </sprite>;
}

function AggregateYard() {
  const bay = useMotionView(s => s.snapshot?.construction?.earthworks?.haul?.bay);
  const arrow = useMemo(() => {
    const shape = new Shape();
    shape.moveTo(-0.25, -1.1);
    shape.lineTo(0.25, -1.1);
    shape.lineTo(0.25, 0.22);
    shape.lineTo(0.68, 0.22);
    shape.lineTo(0, 1.12);
    shape.lineTo(-0.68, 0.22);
    shape.lineTo(-0.25, 0.22);
    shape.closePath();
    return shape;
  }, []);
  return <>
    {[connector, yard].map(({ center: [x, z], size: [w, l], surface }) =>
      <mesh key={x} position={[x, surface - 0.20, z]} receiveShadow>
        <boxGeometry args={[w, 0.40, l]}/><meshStandardMaterial color="#6b6861" roughness={0.95}/>
      </mesh>)}
    <YardSign label="AGGREGATE YARD" position={[-304, 3.2, -249]} width={7.8}/>
    {[{ ...dumpBay, label: "BAY A", active: bay !== "bulk" },
      { ...bulkBay, label: "BAY B", active: bay === "bulk" }].map(({ center: [x, z], size: [w, l], surface, label, active }) => <group key={label}>
      <YardSign label={label} position={[x, 2.4, z + l / 2]} width={4.5}/>
      <mesh position={[x, surface + 0.008, z]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[w, l]}/><meshStandardMaterial color="#4b4841" roughness={1}/>
      </mesh>
      {[-1, 1].map(side => <group key={side}>
        <mesh position={[x + side * w / 2, surface + 0.02, z]}>
          <boxGeometry args={[0.18, 0.017, l]}/><meshStandardMaterial color={active ? "#efbe60" : "#9a7733"} roughness={0.85}/>
        </mesh>
        <mesh position={[x, surface + 0.02, z + side * l / 2]}>
          <boxGeometry args={[w, 0.017, 0.18]}/><meshStandardMaterial color={active ? "#efbe60" : "#9a7733"} roughness={0.85}/>
        </mesh>
      </group>)}
    </group>)}
    {turns.map(([x, z], i) => {
      const [nextX, nextZ] = turns[i + 1] ?? (bay === "bulk" ? bulkBay.center : dumpBay.center);
      const height = i === 0 ? connector.surface : i === turns.length - 1 ? yard.surface : 0;
      return <group key={x} position={[x, height + 0.025, z]}
        rotation-y={Math.atan2(nextX - x, nextZ - z) + Math.PI}>
        <mesh rotation-x={-Math.PI / 2}>
          <shapeGeometry args={[arrow]}/><meshStandardMaterial color="#efbe60" roughness={0.9}/>
        </mesh>
      </group>;
    })}
  </>;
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
      node.position.set(spill.x, (spill.y ?? surface) + 0.01, spill.z);
      node.scale.set(radius, radius * 0.52, radius);
    });
    if (!stream.current) return;
    const drop = soil?.falling;
    stream.current.visible = Boolean(drop);
    if (!drop) return;
    const [x, y, z] = drop.origin;
    const spread = Math.min(2.1, Math.cbrt(drop.volume / 0.55));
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
  const driving = useMotionView(s => s.snapshot?.construction?.earthworks?.haul?.driving ?? false);
  if (!available) return null;
  const model = stagingTestVehicle(HAUL_TRUCK);
  return <>
    <Stockpile/><AggregateYard/><LooseSoil/>
    {!driving && model && assetAvailable(model.url) && <Suspense fallback={null}><ParkedTatra url={model.url}/></Suspense>}
  </>;
}
