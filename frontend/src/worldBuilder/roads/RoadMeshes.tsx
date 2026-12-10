import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useContext, useMemo, useRef, useState } from "react";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../document/layoutDocument";
import type { Role } from "../roadKit/roadKitCore";
import { useEditorPreferences } from "../state/editorPreferences";
import {
  roadAsset,
  roleSolid,
  roleVisible,
  type RoadAsset,
} from "./roadCatalog";
import { roadDraws, type RoadDraw } from "./roadDraws";
import { RegionalModelContext, useRegionalModel } from "../../world/regionalModelContext";

const collisionCache = new Map<string, { role: Role; geometry: BufferGeometry }[]>();
function collisionDraws(asset: RoadAsset) {
  let draws = collisionCache.get(asset.id);
  if (draws) return draws;
  draws = asset.colliders.map((c) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(
        c.vertices.flatMap((v) => v.map((n, i) => n / asset.size[i])),
        3,
      ),
    );
    geometry.setIndex(c.indices.flat());
    geometry.computeVertexNormals();
    return { role: c.role, geometry };
  });
  collisionCache.set(asset.id, draws);
  return draws;
}
// Bounded shared geometry: each of the nine source GLBs is parsed once, and
// every placement shares its geometry, textures and materials. No scene clones.
function RoadVisual({
  item,
  lod,
  ghost,
  live,
}: {
  item: LayoutObject;
  live: boolean;
  lod: number;
  ghost: boolean;
}) {
  const asset = roadAsset(item.road!.asset)!,
    gltf = useAssetGLTF(asset.lods[lod].url),
    draws = useMemo(() => roadDraws(gltf.scene, asset), [gltf.scene, asset]);
  return <PreparedRoadDraws item={item} draws={draws} ghost={ghost} live={live}/>;
}
export function PreparedRoadDraws({ item, draws, ghost = false, live = false }: {
  item: LayoutObject; draws: readonly RoadDraw[]; ghost?: boolean; live?: boolean;
}) {
  return (
    <group dispose={null}>
      {draws
        .filter((d) => roleVisible(d.role, item.road!.variant))
        .map((d, i) => (
          <mesh
            key={i}
            name={`road-visual-${d.role}`}
            geometry={d.geometry}
            material={ghost ? undefined : d.material}
            onBeforeRender={live && !ghost ? d.rows?.before : d.rows?.restore}
            onAfterRender={d.rows?.restore}
            receiveShadow
          >
            {ghost && (
              <meshStandardMaterial
                color="#60e0bd"
                transparent
                opacity={0.42}
                depthWrite={false}
                side={DoubleSide}
              />
            )}
          </mesh>
        ))}
    </group>
  );
}
function RegionalRoadVisual({ item, live }: { item: LayoutObject; live: boolean }) {
  const resource = useRegionalModel(item);
  if (!resource || resource.kind !== "road") throw Error("The prepared regional road is unavailable.");
  return <PreparedRoadDraws item={item} draws={resource.draws} live={live}/>;
}
// Shared with the cached collision geometry for the lifetime of the catalog.
// Keep live roads solid while their visual meshes stream in.
const asphalt = new MeshStandardMaterial({ color: "#46494b", roughness: 1, side: DoubleSide });
const concrete = new MeshStandardMaterial({ color: "#868889", roughness: 1, side: DoubleSide });

export function RoadCollision({
  item,
  fallback = false,
  wireframe = true,
  ghost = false,
}: {
  item: LayoutObject;
  fallback?: boolean;
  wireframe?: boolean;
  ghost?: boolean;
}) {
  const asset = roadAsset(item.road!.asset)!;
  if (!item.solid) return null;
  return (
    <group dispose={null}>
      {collisionDraws(asset)
        .filter((d) => roleSolid(d.role, item.road!))
        .map((d) => fallback ? (
          <mesh
            key={`fallback-${d.role}`}
            name={`road-fallback-${d.role}`}
            geometry={d.geometry}
            material={d.role === "surface" ? asphalt : concrete}
            receiveShadow
          />
        ) : (
          <mesh
            key={d.role}
            name={`road-collision-${d.role}`}
            geometry={d.geometry}
          >
            <meshStandardMaterial
              color={
                ghost ? "#60e0bd" : d.role === "surface" ? "#58bdf5" : "#50e5b2"
              }
              roughness={1}
              side={DoubleSide}
              wireframe={wireframe}
              depthTest={!wireframe}
              transparent
              opacity={ghost ? 0.4 : 0.95}
            />
          </mesh>
        ))}
    </group>
  );
}
export function RoadModel({
  item,
  live = false,
  collisionOnly = false,
  wireframe = false,
  ghost = false,
}: {
  item: LayoutObject;
  live?: boolean;
  collisionOnly?: boolean;
  wireframe?: boolean;
  ghost?: boolean;
}) {
  const regional = useContext(RegionalModelContext);
  const quality = useRenderSettingsStore((s) => s.cityQuality),
    detail = useEditorPreferences((s) => s.detail);
  const demand = useThree((s) => s.frameloop === "demand");
  const group = useRef<Group>(null),
    [autoLod, setAutoLod] = useState<number | null>(null),
    counter = useRef(0),
    center = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    if (regional || item.road!.lod !== "auto" || collisionOnly || !group.current) return;
    if (!demand && autoLod !== null && ++counter.current % 20) return;
    const distance = camera.position.distanceTo(
      group.current.getWorldPosition(center),
    );
    const next =
      autoLod === null
        ? distance > 420
          ? 2
          : distance > 180
            ? 1
            : 0
        : autoLod === 0
          ? distance > 180
            ? 1
            : 0
          : autoLod === 1
            ? distance < 145
              ? 0
              : distance > 420
                ? 2
                : 1
            : distance < 350
              ? 1
              : 2;
    const chosen = quality === "fast" ? Math.max(1, next) : next;
    if (chosen !== autoLod) setAutoLod(chosen);
  });
  if (collisionOnly)
    return <RoadCollision item={item} wireframe={wireframe} ghost={ghost} />;
  if (regional && !ghost) return <RegionalRoadVisual item={item} live={live}/>;
  const fallback = <RoadCollision item={item} fallback={live && !ghost} wireframe />;
  const lod =
    detail === "low"
      ? 2
      : detail === "high"
        ? 0
        : item.road!.lod === "auto"
          ? autoLod
          : item.road!.lod;
  return (
    <group ref={group}>
      {lod === null ? (
        fallback
      ) : (
        <AssetBoundary
          key={`${item.road!.asset}-${lod}`}
          fallback={fallback}
        >
          <Suspense fallback={fallback}>
            <RoadVisual item={item} lod={lod} ghost={ghost} live={live} />
          </Suspense>
        </AssetBoundary>
      )}
    </group>
  );
}
export function RoadInstances({
  objects,
  live = false,
  exclude,
  collisionOnly,
  wireframe,
  onSelect,
}: {
  objects: LayoutObject[];
  live?: boolean;
  exclude: string | null;
  collisionOnly: boolean;
  wireframe: boolean;
  onSelect?: (id: string) => void;
}) {
  return (
    <>
      {objects
        .filter((o) => o.road && o.id !== exclude)
        .map((item) => (
          <group
            key={item.id}
            name={`road-${item.id}`}
            position={item.position}
            rotation={[0, (item.yaw * Math.PI) / 180, 0]}
            scale={item.size}
            onClick={
              onSelect
                ? (e) => {
                    if (e.button === 0 && e.delta < 5) {
                      e.stopPropagation();
                      onSelect(item.id);
                    }
                  }
                : undefined
            }
          >
            <RoadModel
              item={item}
              live={live}
              collisionOnly={collisionOnly}
              wireframe={wireframe}
            />
          </group>
        ))}
    </>
  );
}
