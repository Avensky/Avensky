import { CityExteriorBatch } from "./CityExteriorBatch";
import { fittedCityModels } from "./timesSquareFit.mjs";
import { rememberCityShell, useCityShell } from "./cityShellArt";
import { cityExteriorMaterial, exterior } from "./cityExteriorGeometry";
import { useTriCityScene } from "./triCityScenes";
import { DeckFinish } from "../scene/streetSurface";
import { linedTunnel, tunnelProxyColliders } from "./tunnelProxy";
import { detailedCityPlacements, isCityBuilding, threeCityRanges } from "../../world/threeCityStreaming";
import { structureDistance } from "../scene/transitFit";
import { useTransportScene } from "./transportArt";
import { generatedFrontage } from "../generation/depotFrontages";
import { depotElevation } from "./depotElevations";
import { assetAvailable, assetUrl } from "../../assets/runtimeAssets";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { Suspense, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  Sphere,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { prepareGarageDisplay } from "../../game/preview/prepareGarageDisplay";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../document/layoutDocument";
import { useEditorPreferences } from "../state/editorPreferences";
import { GarageGLTFLoader } from "./garageLoader";
import {
  modelAsset,
  modelSolid,
  modelVisible,
  type ModelAsset,
} from "./modelCatalog";
import { buildingRole, garageRole, isGarageModule, type ModelRole } from "./modelRoles";
type Draw = { role: ModelRole; geometry: BufferGeometry; material: Material };
const visualCache = new WeakMap<Object3D, Draw[]>(),
  collisionCache = new Map<
    string,
    { role: "floor" | "walls" | "roof"; geometry: BufferGeometry }[]
  >();
function modelDraws(scene: Object3D, a: ModelAsset): Draw[] {
  const cached = visualCache.get(scene);
  if (cached) return cached;
  // Garage lighting/material edits belong to the selection garage only; keep
  // incoming city buildings in their authored material state.
  const display =
    a.id === "selection_garage"
      ? prepareGarageDisplay(scene)
      : { root: scene.clone(true) };
  display.root.updateMatrixWorld(true);
  const out: Draw[] = [];
  const classifyByFace = a.category === "buildings" || a.category === "city-props";
  const normalize = new Matrix4()
    .makeScale(...(a.size.map((v) => 1 / v) as [number, number, number]))
    .multiply(
      new Matrix4().makeTranslation(-a.origin[0], -a.origin[1], -a.origin[2]),
    )
    .multiply(
      new Matrix4().makeScale(a.source_scale, a.source_scale, a.source_scale),
    );
  display.root.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    let name = String(node.userData.name ?? node.name);
    for (let owner: Object3D | null = node; owner; owner = owner.parent) {
      const candidate = String(owner.userData.name ?? owner.name);
      if (isGarageModule(candidate)) {
        name = candidate;
        break;
      }
    }
    const g = node.geometry
        .clone()
        .applyMatrix4(
          new Matrix4().multiplyMatrices(normalize, node.matrixWorld),
        ),
      p = g.getAttribute("position"),
      materials = Array.isArray(node.material)
        ? node.material
        : [node.material];
    const groups = g.groups.length
      ? g.groups
      : [{ start: 0, count: g.index?.count ?? p.count, materialIndex: 0 }];
    // Keep garage detail on the fast node-role path; commercial building shells
    // use the same face classification as their measured collision catalog.
    const key = name.replace(/[^a-zA-Z0-9]/g, "").toLowerCase(),
      uniform =
        classifyByFace || key === "basefull" || key === "basesol"
          ? null
          : garageRole(name, 0, 0);
    for (const group of groups) {
      if (uniform !== null) {
        if (uniform !== "omit") {
          const geometry = g.clone();
          geometry.clearGroups();
          const indices = g.index
            ? Array.from(g.index.array).slice(
                group.start,
                group.start + group.count,
              )
            : Array.from({ length: group.count }, (_, i) => group.start + i);
          geometry.setIndex(indices);
          geometry.computeBoundingSphere();
          out.push({
            role: uniform,
            geometry,
            material: materials[group.materialIndex ?? 0],
          });
        }
        continue;
      }
      const byRole = new Map<ModelRole, number[]>();
      for (let i = group.start; i < group.start + group.count; i += 3) {
        const tri = [0, 1, 2].map((k) =>
            g.index ? g.index.getX(i + k) : i + k,
          ),
          v = tri.map(
            (k) =>
              new Vector3(
                p.getX(k) * a.size[0] + a.origin[0],
                p.getY(k) * a.size[1] + a.origin[1],
                p.getZ(k) * a.size[2] + a.origin[2],
              ),
          ),
          normal = v[1]
            .clone()
            .sub(v[0])
            .cross(v[2].clone().sub(v[0]))
            .normalize(),
          centerY = v.reduce((n, p) => n + p.y, 0) / 3,
          role = classifyByFace
            ? buildingRole(centerY, a.origin[1], a.size[1], normal.y)
            : garageRole(name, centerY, normal.y);
        if (role === "omit") continue;
        const list = byRole.get(role) ?? [];
        list.push(...tri);
        byRole.set(role, list);
      }
      for (const [role, indices] of byRole) {
        const geometry = g.clone();
        geometry.clearGroups();
        geometry.setIndex(indices);
        geometry.computeBoundingSphere();
        out.push({
          role,
          geometry,
          material: materials[group.materialIndex ?? 0],
        });
      }
    }
    g.dispose();
  });
  visualCache.set(scene, out);
  return out;
}
function collisionDraws(a: ModelAsset, lining = false) {
  const key = lining ? a.id + "-visual-lining" : a.id;
  let cached = collisionCache.get(key);
  if (cached) return cached;
  cached = (lining ? tunnelProxyColliders(a) : a.colliders).map((c) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(
        c.vertices.flatMap((v) => v.map((n, i) => n / a.size[i])),
        3,
      ),
    );
    geometry.setIndex(c.indices.flat());
    geometry.computeVertexNormals();
    return { role: c.role, geometry };
  });
  collisionCache.set(key, cached);
  return cached;
}
function GarageVisual({ item, ghost, asset, shellKey }: { item: LayoutObject; ghost: boolean; asset?: ModelAsset; shellKey?: string }) {
  const a = asset ?? modelAsset(item.model!.asset)!;
  const gltf = useLoader(GarageGLTFLoader, assetUrl(a.lods[0].url));
  useEffect(() => {
    if (shellKey) void rememberCityShell(a, gltf.scene, shellKey);
  }, [a, gltf.scene, shellKey]);
  return <ModelDrawMeshes scene={gltf.scene} asset={a} item={item} ghost={ghost}/>;
}
function ModelDrawMeshes({scene, asset, item, ghost}: {
  scene: Object3D; asset: ModelAsset; item: LayoutObject; ghost: boolean;
}) {
  const draws = useMemo(() => modelDraws(scene, asset), [scene, asset]);
  return (
    <group dispose={null}>
      {draws
        .filter((d) => modelVisible(d.role, item.model!))
        .map((d, i) => (
          <mesh
            key={i}
            name={`prefab-visual-${d.role}`}
            geometry={d.geometry}
            material={ghost ? undefined : d.material}
            receiveShadow
          >
            {ghost && (
              <meshStandardMaterial
                color="#67c5ff"
                transparent
                opacity={0.4}
                depthWrite={false}
                side={DoubleSide}
              />
            )}
          </mesh>
        ))}
    </group>
  );
}
export function ModelCollision({
  item,
  wireframe = true,
  ghost = false,
}: {
  item: LayoutObject;
  wireframe?: boolean;
  ghost?: boolean;
}) {
  if (!item.solid) return null;
  const a = modelAsset(item.model!.asset)!;
  return (
    <group dispose={null}>
      {collisionDraws(a)
        .filter((d) => modelSolid(d.role, item.model!))
        .map((d) => (
          <mesh
            key={d.role}
            name={`prefab-collision-${d.role}`}
            geometry={d.geometry}
          >
            <meshStandardMaterial
              color={d.role === "floor" ? "#55caff" : "#4ce2b0"}
              side={DoubleSide}
              wireframe={wireframe}
              depthTest={!wireframe}
              transparent={ghost}
              opacity={ghost ? 0.4 : 1}
            />
          </mesh>
        ))}
    </group>
  );
}
function ThreeCityExterior({item,ghost=false}:{item:LayoutObject;ghost?:boolean}) {
  const model=item.model!,asset=modelAsset(model.asset)!;
  return <mesh name={asset.label} geometry={exterior(asset,model.visible)} material={cityExteriorMaterial(ghost)} receiveShadow dispose={null}/>;
}

function ModelProxy({
  item,
  ghost = false,
}: {
  item: LayoutObject;
  ghost?: boolean;
}) {
  const a = modelAsset(item.model!.asset)!;
  if (a.id.startsWith("tricities-")) return <ThreeCityExterior item={item} ghost={ghost}/>;
  const lining = linedTunnel(a.id);
  const design = !ghost && generatedFrontage(item);
  const draws = collisionDraws(a, lining);
  const walls = draws.find(d => d.role === "walls");
  const elevation = design && walls && item.model!.visible.details ? depotElevation(walls.geometry, a, design) : undefined;
  const colors = design
    ? { floor: design.trim, walls: elevation ? "#ffffff" : design.wall, roof: "#8c8a80" }
    : lining
      ? { floor: "#484945", walls: "#85857e", roof: "#85857e" }
      : { floor: "#42546a", walls: "#8396a7", roof: "#8396a7" };
  return (
    <group name={design ? "waterfront-commercial-elevations" : "garage-structural-lod"} dispose={null}>
      {draws
        .filter((d) => item.model!.visible[d.role])
        .map((d) => (
          <mesh key={d.role} geometry={d.role === "walls" && elevation ? elevation.geometry : d.geometry}>
            <meshStandardMaterial
              map={d.role === "walls" && elevation ? elevation.map : undefined}
              color={colors[d.role]}
              side={DoubleSide}
              transparent={ghost}
              opacity={ghost ? 0.4 : 1}
            />
          </mesh>
        ))}
    </group>
  );
}
function releaseCityDraws(scene: Object3D) {
  visualCache.get(scene)?.forEach(draw => draw.geometry.dispose());
  visualCache.delete(scene);
}

function TriCityVisual({item}: {item: LayoutObject}) {
  const asset = modelAsset(item.model!.asset)!;
  const {scene, pendingLocal} = useTriCityScene(asset, releaseCityDraws);
  const instance = useMemo(() => scene?.clone(true), [scene]);
  const shell = useCityShell(Object.values(item.model!.visible).every(Boolean) ? asset.lods[0].sha256 : undefined);
  if (instance && scene) {
    if (!Object.values(item.model!.visible).every(Boolean)) {
      return <ModelDrawMeshes scene={scene} asset={asset} item={item} ghost={false}/>;
    }
    return (
      <group scale={[1 / asset.size[0], 1 / asset.size[1], 1 / asset.size[2]]} dispose={null}>
        <group position={[-asset.origin[0], -asset.origin[1], -asset.origin[2]]}>
          <primitive object={instance} scale={asset.source_scale} dispose={null}/>
        </group>
      </group>
    );
  }
  const fallback = asset.fallbackAsset ? modelAsset(asset.fallbackAsset) : undefined;
  const exterior = shell ? <mesh geometry={shell.geometry} material={shell.material} receiveShadow dispose={null}/>
    : <ThreeCityExterior item={item}/>;
  if (shell || pendingLocal || !fallback || !assetAvailable(fallback.lods[0].url)) return exterior;
  return (
    <AssetBoundary fallback={exterior}>
      <Suspense fallback={exterior}><GarageVisual asset={fallback} shellKey={fallback.lods[0].sha256} item={item} ghost={false}/></Suspense>
    </AssetBoundary>
  );
}

function TransportVisual({item}:{item:LayoutObject}) {
  const model=item.model!, a=modelAsset(model.asset)!;
  const source=useTransportScene(model.asset);
  const finish=useContext(DeckFinish);
  const {root,materials}=useMemo(()=>{
    const materials:Material[]=[];
    if(!source || !finish)return {root:source,materials};
    const root=source.clone(true);
    root.traverse(node=>{
      if(!(node instanceof Mesh) || !node.userData.scannedDeck)return;
      const material=node.material.clone();
      material.onBeforeCompile=finish;
      material.customProgramCacheKey=()=>"measured-deck-asphalt";
      node.material=material;
      materials.push(material);
    });
    return {root,materials};
  },[source,finish]);
  useEffect(()=>()=>materials.forEach(m=>m.dispose()),[materials]);
  if (!root || !Object.values(model.visible).every(Boolean)) return <ModelProxy item={item}/>;
  return <primitive object={root} dispose={null} scale={a.size.map(n=>1/n)}/>;
}
export function ModelMesh({
  item,
  ghost = false,
  wireframe = false,
  collisionOnly = false,
  proxy = false,
}: {
  item: LayoutObject;
  ghost?: boolean;
  wireframe?: boolean;
  collisionOnly?: boolean;
  proxy?: boolean;
}) {
  if (collisionOnly)
    return <ModelCollision item={item} wireframe={wireframe} ghost={ghost} />;
  if (fittedCityModels.has(item.model!.asset))
    return wireframe || ghost ? <ModelCollision item={item} wireframe ghost={ghost}/> : null;
  const frontage = generatedFrontage(item);
  if (proxy || ghost || (frontage && !assetAvailable(modelAsset(item.model!.asset)!.lods[0].url))) return <ModelProxy item={item} ghost={ghost} />;
  if (item.model!.asset.startsWith("tricities-")) return <TriCityVisual key={item.model!.asset} item={item}/>;
  if (item.model!.asset.startsWith("wb-")) return <TransportVisual item={item}/>;
  return (
    <AssetBoundary fallback={<ModelProxy item={item} />}>
      <Suspense fallback={<ModelProxy item={item} />}>
        <GarageVisual item={item} ghost={ghost} />
      </Suspense>
    </AssetBoundary>
  );
}
export function ModelInstances({
  objects,
  exclude,
  onSelect,
  wireframe,
  collisionOnly,
}: {
  objects: LayoutObject[];
  exclude: string | null;
  wireframe: boolean;
  collisionOnly: boolean;
  onSelect?: (id: string) => void;
}) {
  const demand = useThree((s) => s.frameloop === "demand");
  const root = useRef<Group>(null),
    frame = useRef(0),
    point = useMemo(() => new Vector3(), []),
    [full, setFull] = useState<string[]>([]),
    [middle, setMiddle] = useState<string[]>([]),
    touch = useMemo(() => window.matchMedia?.("(pointer: coarse)")?.matches ?? false, []),
    detail = useEditorPreferences((s) => s.detail),
    quality = useRenderSettingsStore((s) => s.cityQuality);
  const items = useMemo(
    () => objects.filter(o => o.model && o.id !== exclude && (collisionOnly || wireframe || !fittedCityModels.has(o.model.asset))),
    [objects, exclude, collisionOnly, wireframe],
  );
  const frustum = useMemo(() => new Frustum(), []), projection = useMemo(() => new Matrix4(), []);
  const sphere = useMemo(() => new Sphere(), []);
  const middleSet = useMemo(() => new Set(middle), [middle]);
  const fullSet = useMemo(() => new Set(full), [full]);
  const { singles, batches } = useMemo(() => {
    const groups = new Map<string, LayoutObject[]>(), singles: LayoutObject[] = [];
    for (const item of items) {
      const model = item.model!;
      if (collisionOnly || !isCityBuilding(model.asset) || fullSet.has(item.id)) { singles.push(item); continue; }
      const mask = [model.visible.floor,model.visible.walls,model.visible.roof,model.visible.details].map(Number).join("");
      const key = model.asset + ":" + Number(middleSet.has(item.id)) + ":" + mask;
      const group = groups.get(key);
      if (group) group.push(item); else groups.set(key, [item]);
    }
    return { singles, batches: Array.from(groups) };
  }, [items, collisionOnly, fullSet, middleSet]);
  useFrame(({ camera }) => {
    if (!root.current || collisionOnly || (!demand && frame.current++ % 15))
      return;
    const local = root.current.worldToLocal(camera.getWorldPosition(point)),
      range = detail === "high" ? 250 : 135,
      limit =
        detail === "low"
          ? 0
          : detail === "high"
            ? 6
            : quality === "fast"
              ? 1
              : 2;
    const middleRadius = threeCityRanges(Infinity, true, touch).middle;
    const nextMiddle: string[] = [];
    const nearest: { id: string; asset: string; distance: number; onScreen: boolean }[] = [];
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const item of items) {
      const id = item.id, asset = item.model!.asset, building = isCityBuilding(asset);
      const distance = structureDistance(item, local);
      if (detail !== "low" && building && distance < middleRadius * (middleSet.has(id) ? 1.12 : 1)) nextMiddle.push(id);
      const fullRadius = building && !touch ? (detail === "high" ? 360 : 220) : range;
      if (distance >= fullRadius * (fullSet.has(id) ? 1.25 : 1)) continue;
      const [x,y,z] = item.position;
      sphere.set(sphere.center.set(x, y + item.size[1] / 2, z), Math.hypot(...item.size) / 2);
      sphere.applyMatrix4(root.current.matrixWorld);
      nearest.push({ id, asset, distance: distance - (fullSet.has(id) ? 6 : 0), onScreen: frustum.intersectsSphere(sphere) });
    }
    if (nextMiddle.length !== middle.length || nextMiddle.some(id => !middleSet.has(id))) setMiddle(nextMiddle);
    nearest.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
    const next = nearest.filter(o => !o.asset.startsWith("tricities-")).slice(0, limit).map(o => o.id);
    // Keep the city in front of the driver refining even while parked next to
    // several nearer buildings behind the camera.
    const city = nearest.filter(o => o.asset.startsWith("tricities-"));
    next.push(...detailedCityPlacements([...city.filter(o => o.onScreen), ...city.filter(o => !o.onScreen)], quality, detail));
    if (next.join("|") !== full.join("|")) setFull(next);
  });
  return (
    <group ref={root}>
      {batches.map(([key, owners]) => <CityExteriorBatch key={key} items={owners} middle={middleSet.has(owners[0].id)} onSelect={onSelect}/>)}
      {singles.map((item) => (
        <group
          key={item.id}
          name={`prefab-${item.id}`}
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
          <ModelMesh
            item={item}
            wireframe={wireframe}
            collisionOnly={collisionOnly}
            proxy={!fullSet.has(item.id)}
          />
        </group>
      ))}
    </group>
  );
}
