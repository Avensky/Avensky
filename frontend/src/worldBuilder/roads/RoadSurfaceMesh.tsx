import { useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { roadSurfaceMesh, type RoadSurface } from "./parametricRoad";

/** The same saved stations and index order as the Rapier collision mesh. */
export function RoadSurfaceMesh({ surface, color, ghost = false, wireframe = false }: {
  surface: RoadSurface; color: string; ghost?: boolean; wireframe?: boolean;
}) {
  const geometry = useMemo(() => {
    const mesh = roadSurfaceMesh(surface), result = new BufferGeometry();
    result.setAttribute("position", new Float32BufferAttribute(mesh.vertices.flat(), 3));
    result.setIndex(mesh.indices.flat());
    result.computeVertexNormals();
    return result;
  }, [surface]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow castShadow>
    <meshStandardMaterial color={ghost ? "#60e0bd" : color} roughness={.95} metalness={.02}
      transparent={ghost} opacity={ghost ? .48 : 1} depthWrite={!ghost} wireframe={wireframe}/>
  </mesh>;
}

export function RoadSurfaceInstances({ objects, exclude, collisionOnly, wireframe, onSelect }: {
  objects: LayoutObject[]; exclude?: string | null; collisionOnly?: boolean; wireframe?: boolean; onSelect?: (id: string) => void;
}) {
  return <>{objects.filter(item => item.roadSurface && item.id !== exclude && (!collisionOnly || item.solid)).map(item =>
    <group key={item.id} position={item.position} rotation={[0, item.yaw * Math.PI / 180, 0]} scale={item.size}
      onClick={onSelect ? event => { if (event.button === 0 && event.delta < 5) { event.stopPropagation(); onSelect(item.id); } } : undefined}>
      <RoadSurfaceMesh surface={item.roadSurface!} color={item.color} wireframe={wireframe}/>
    </group>)}</>;
}
