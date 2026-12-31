import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Object3D } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { LayoutObject, LayoutPart } from "../document/layoutDocument";
import { createDeckGeometry, createWedgeGeometry } from "../document/layoutGeometry";
import { editorOverviewGeometry, type OverviewPart, type OverviewTerrain } from "./editorOverview";

function OverviewInstances({ parts, shape, onSelect }: {
  parts: OverviewPart[]; shape: LayoutPart["shape"]; onSelect?: (id: string) => void;
}) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => shape === "wedge" ? createWedgeGeometry() : shape === "deck" ? createDeckGeometry() : new BoxGeometry(), [shape]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const pose = new Object3D(), color = new Color();
    parts.forEach((part, i) => {
      pose.position.fromArray(part.position); pose.rotation.set(0, part.yaw, 0);
      pose.scale.fromArray(part.size); pose.updateMatrix();
      if (part.rise) pose.matrix.elements[1] += part.rise;
      mesh.setMatrixAt(i, pose.matrix); mesh.setColorAt(i, color.set(part.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox(); mesh.computeBoundingSphere();
  }, [parts]);
  if (!parts.length) return null;
  return <instancedMesh ref={ref} args={[geometry, undefined, parts.length]} name={`editor-overview-${shape}`}
    onClick={onSelect ? (event: ThreeEvent<MouseEvent>) => {
      if (event.button !== 0 || event.delta >= 5 || event.instanceId === undefined) return;
      const part = parts[event.instanceId];
      if (part) { event.stopPropagation(); onSelect(part.id); }
    } : undefined}>
    <meshLambertMaterial />
  </instancedMesh>;
}

function OverviewTerrainMesh({ items, onSelect }: { items: OverviewTerrain[]; onSelect?: (id: string) => void }) {
  const { geometry, faceIds } = useMemo(() => {
    const geometry = new BufferGeometry(), positions: number[] = [], colors: number[] = [], indices: number[] = [], faceIds: string[] = [];
    const color = new Color();
    for (const item of items) {
      const offset = positions.length / 3;
      color.set(item.color);
      for (const point of item.positions) { positions.push(...point); colors.push(color.r, color.g, color.b); }
      for (const index of item.indices) indices.push(offset + index);
      for (let i = 0; i < item.indices.length / 3; i++) faceIds.push(item.id);
    }
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    return { geometry, faceIds };
  }, [items]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!items.length) return null;
  return <mesh geometry={geometry} name="editor-overview-terrain" onClick={onSelect ? (event: ThreeEvent<MouseEvent>) => {
    if (event.button !== 0 || event.delta >= 5 || event.faceIndex == null) return;
    const id = faceIds[event.faceIndex];
    if (id) { event.stopPropagation(); onSelect(id); }
  } : undefined}>
    <meshLambertMaterial vertexColors side={DoubleSide} />
  </mesh>;
}

/** At most four shared geometry draws for the authored overview. This layer is
 * editor-only; the existing detailed renderer remains the near/editing path. */
export function EditorOverviewLayer({ objects, exclude, onSelect }: {
  objects: readonly LayoutObject[]; exclude?: string | null; onSelect?: (id: string) => void;
}) {
  const complete = useMemo(() => editorOverviewGeometry(objects), [objects]);
  const source = useMemo(() => exclude ? { ...complete,
    parts: complete.parts.filter(part => part.id !== exclude), terrain: complete.terrain.filter(item => item.id !== exclude),
  } : complete, [complete, exclude]);
  const boxes = useMemo(() => source.parts.filter(p => p.shape === "box"), [source]);
  const wedges = useMemo(() => source.parts.filter(p => p.shape === "wedge"), [source]);
  const decks = useMemo(() => source.parts.filter(p => p.shape === "deck"), [source]);
  return <group name="editor-source-overview">
    <OverviewTerrainMesh items={source.terrain} onSelect={onSelect} />
    <OverviewInstances parts={boxes} shape="box" onSelect={onSelect} />
    <OverviewInstances parts={wedges} shape="wedge" onSelect={onSelect} />
    <OverviewInstances parts={decks} shape="deck" onSelect={onSelect} />
  </group>;
}
