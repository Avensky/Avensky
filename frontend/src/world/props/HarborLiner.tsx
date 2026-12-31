import { useEffect, useMemo } from "react";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { harborPassengerLiner } from "../../worldBuilder/generation/harborPassengerLiner";
import { buildLiner } from "./linerGeometry";

export function HarborLiner({ item, onSelect }: { item: LayoutObject; onSelect?: (id: string) => void }) {
  const { geometry, windows } = useMemo(() => buildLiner(), []);
  useEffect(() => () => {
    geometry.dispose();
    windows.dispose();
  }, [geometry, windows]);
  const [width, height, length] = item.size;
  const [beam, hullHeight, hullLength] = harborPassengerLiner.size;
  return <mesh name={item.id} geometry={geometry} position={item.position} receiveShadow
    scale={[width / beam, height / hullHeight, length / hullLength]} rotation={[0, item.yaw * Math.PI / 180, 0]}
    onClick={onSelect ? e => {
      if (e.button === 0 && e.delta < 5) { e.stopPropagation(); onSelect(item.id); }
    } : undefined}>
    <meshStandardMaterial vertexColors roughness={.61} metalness={.08}
      emissive="#ffffff" emissiveMap={windows} />
  </mesh>;
}
