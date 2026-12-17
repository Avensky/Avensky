import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, type BufferGeometry, type Mesh, type MeshBasicMaterial } from "three";
import { garageBayMotion } from "./garageBayMotion";
import { GARAGE_BAY_DOORS, GARAGE_ENTRY_BAY } from "./garageDoorLayout";
import { departureDaylight } from "./garageDepartureLight";
import { createGarageSunlight } from "./garageSunlight";
import { useWorldStore } from "../../store/world/worldStore";

const threshold = GARAGE_ENTRY_BAY.position[2];
const shade = new Color("#555e72");
const daylight = new Color("#fff7e7");

// The private garage can open onto different maps. Show only the runout shared
// by the three shutters. The pavement fades into light beyond the driving limit
// (Z 17.85), including at oblique manual-drive angles. No map proxy or clipping.
function apron() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const steps = 40;
  // Radius from the doors, height and tint. A half cylinder keeps the horizon
  // behind the car even when the chase camera follows it across the threshold.
  for (const [radius, height, tint] of [
    [0, 0, 0x555351], [3, 0, 0x838381], [9, 0, 0xa5a5a3],
    [17, 0, 0xd7d7d5], [26, 0, 0xedece7], [26, 2, 0xf4f3ed],
    [26, 10, 0xbac7d3], [26, 36, 0x8da9c3], [0, 36, 0x8da9c3],
  ]) {
    const color = new Color(tint);
    for (let i = 0; i <= steps; i++) {
      const angle = Math.PI * (i / steps - .5);
      const v = positions.length / 3, prev = v - steps - 1;
      positions.push(Math.sin(angle) * radius, height - .012, threshold + Math.cos(angle) * radius);
      colors.push(color.r, color.g, color.b);
      if (prev >= 0 && i) indices.push(prev - 1, v - 1, prev, prev, v - 1, v);
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), indices: new Uint16Array(indices) };
}
const strip = apron();

export function GarageExitApron() {
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null);
  const exposure = useRef(0);
  const sunlight = useMemo(() => createGarageSunlight(), []);
  const openings = useMemo(() => new Float32Array(GARAGE_BAY_DOORS.length), []);
  useEffect(() => () => sunlight.dispose(), [sunlight]);
  useFrame(({ camera }, delta) => {
    const surface = mesh.current;
    if (!surface) return;
    garageBayMotion.sample(openings, performance.now());
    const outside = camera.position.z >= threshold;
    const visible = outside || openings.some(open => open > 0);
    if (visible) {
      const light = useWorldStore.getState().map ? departureDaylight() : 1;
      // Admission can arrive while the driver is still rolling. Ease a change
      // in time of day rather than popping the open doorway to full brightness.
      exposure.current += (light - exposure.current) * (surface.visible ? 1 - Math.exp(-4 * delta) : 1);
      surface.material.color.lerpColors(shade, daylight, exposure.current).multiplyScalar(1 + 1.45 * exposure.current);
    }
    sunlight.updateBays(openings, exposure.current, outside);
    surface.visible = visible;
  }, -.3);
  return <>
    <primitive object={sunlight.root} dispose={null} />
    <mesh name="garage-exit-apron" ref={mesh} visible={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[strip.positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[strip.colors, 3]} />
        <bufferAttribute attach="index" args={[strip.indices, 1]} />
      </bufferGeometry>
      <meshBasicMaterial vertexColors fog={false} toneMapped={false} />
    </mesh>
  </>;
}
