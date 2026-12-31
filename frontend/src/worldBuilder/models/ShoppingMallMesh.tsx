import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, Vector3 } from "three";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../document/layoutDocument";
import { modelSolid, modelVisible } from "./modelCatalog";
import type { ModelRole } from "./modelRoles";
import { mallActiveChunks, shoppingMallAssets, type MallAsset, type MallChunk } from "./shoppingMallCatalog";
import { useMallChunk, useShoppingMallReady } from "./shoppingMallArt";

const roles = new Set<ModelRole>(["floor", "walls", "roof", "floor-detail", "roof-detail", "details", "omit"]);
function MallRoom({chunk, item}: {chunk: MallChunk; item: LayoutObject}) {
  const scene = useMallChunk(chunk);
  const invalidate = useThree(state => state.invalidate);
  const instance = useMemo(() => scene?.clone(true), [scene]);
  const mask = item.model!.visible;
  useLayoutEffect(() => {
    instance?.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const role = node.userData.avenskyRole as ModelRole;
      // Exported roles avoid reclassifying millions of triangles on the client.
      // An untagged mesh stays hidden instead of bypassing a user's surface mask.
      node.visible = roles.has(role) && modelVisible(role, item.model!);
      node.receiveShadow = true;
    });
    invalidate();
  }, [instance, mask.floor, mask.walls, mask.roof, mask.details, item.model, invalidate]);
  return instance ? <primitive object={instance} dispose={null}/> : null;
}

function MallCollision({asset, item, wireframe, ghost}: {
  asset: MallAsset; item: LayoutObject; wireframe: boolean; ghost: boolean;
}) {
  const meshes = useMemo(() => asset.colliders.map(collider => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(collider.vertices.flat(), 3));
    geometry.setIndex(collider.indices.flat());
    if (!wireframe) geometry.computeVertexNormals();
    return {geometry, role: collider.role};
  }), [asset, wireframe]);
  useEffect(() => () => meshes.forEach(mesh => mesh.geometry.dispose()), [meshes]);
  if (!item.solid) return null;
  return meshes.filter(mesh => modelSolid(mesh.role, item.model!)).map((mesh, index) =>
    <mesh key={index} geometry={mesh.geometry} name={`mall-collision-${mesh.role}`}>
      <meshStandardMaterial color={mesh.role === "floor" ? "#55caff" : "#4ce2b0"} side={DoubleSide}
        wireframe={wireframe} depthTest={!wireframe} transparent={ghost} opacity={ghost ? 0.4 : 1}/>
    </mesh>);
}

// The enclosing ModelInstances group already applies placement position, yaw and
// size. This inner group returns to canonical metres exactly once for all chunks.
export function ShoppingMallMesh({item, proxy, ghost, collisionOnly, wireframe}: {
  item: LayoutObject; proxy: boolean; ghost: boolean; collisionOnly: boolean; wireframe: boolean;
}) {
  const ready = useShoppingMallReady();
  const asset = shoppingMallAssets[0];
  const root = useRef<Group>(null);
  const point = useMemo(() => new Vector3(), []);
  const clock = useRef(0);
  const [active, setActive] = useState<string[]>([]);
  const demand = useThree(state => state.frameloop === "demand");
  const quality = useRenderSettingsStore(state => state.cityQuality);
  useFrame(({camera}, delta) => {
    if (!ready || !root.current || proxy || collisionOnly || ghost) return;
    clock.current += delta;
    if (active.length && !demand && clock.current < 0.25) return;
    clock.current = 0;
    camera.getWorldPosition(point);
    root.current.worldToLocal(point);
    const next = mallActiveChunks(asset.chunks, point.toArray(), quality === "original" ? 85 : quality === "fast" ? 40 : 60, new Set(active));
    if (next.join("|") !== active.join("|")) setActive(next);
  });
  if (!ready || !asset || item.model!.source_sha256 !== asset.lods[0].sha256) return null;
  const chunks = asset.chunks.filter(chunk => chunk.role === "shell" || (!proxy && active.includes(chunk.id)));
  return <group ref={root} name="shopping-mall-galleria" scale={asset.size.map(n => 1 / n) as [number, number, number]} dispose={null}>
    {collisionOnly || ghost
      ? <MallCollision asset={asset} item={item} wireframe={wireframe || ghost} ghost={ghost}/>
      : chunks.map(chunk => <MallRoom key={chunk.id} chunk={chunk} item={item}/>)}
  </group>;
}
