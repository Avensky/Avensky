import { nearbyGrayHouse } from "./grayHouse.ts";
import { isGarageWorkshopAsset, nearbyGarageWorkshop } from "./garageWorkshop.ts";
import { CityExteriorBatch } from "./CityExteriorBatch";
import { LandingStageBatch, LandingStageVisual } from "./LandingStageBatch";
import { isLandingStageAsset, landingStageDistance, landingStageLod } from "./landingStageModel";
import { fittedCityModels } from "./timesSquareFit.mjs";
import { isModernHouse16, nearbyHouse16 } from "./modernHouse16";
import { house16Url, useHouse16Ready } from "./modernHouse16Art";
import { detailedLoftPlacements, isLoftInterior13Asset } from "./loftInterior13";
import { isCornerHotelAccessAsset } from "./cornerHotelAccess";
import { useCornerHotelAccessReady } from "./cornerHotelAccessArt";
import { rememberCityShell, useCityShell } from "./cityShellArt";
import { cityExteriorMaterial, exterior } from "./cityExteriorGeometry";
import { useTriCityScene } from "./triCityScenes";
import { DeckFinish } from "../scene/streetSurface";
import { linedTunnel, tunnelProxyColliders } from "./tunnelProxy";
import { detailedCityPlacements, isCityBuilding, threeCityRanges } from "../../world/threeCityStreaming";
import { footprintDistance, structureDistance } from "../scene/transitFit";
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
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../document/layoutDocument";
import { useEditorPreferences } from "../state/editorPreferences";
import { registerGarageShell } from "../../utils/garageChase";
import { GarageGLTFLoader } from "./garageLoader";
import { roomModelUrl } from "./roomModels";
import { RegionalModelContext, useRegionalModel } from "../../world/regionalModelContext";
import {
  modelAsset,
  modelSolid,
  modelVisible,
  type ModelAsset,
} from "./modelCatalog";
import { modelDraws, releaseModelDraws, type ModelDraw } from "./modelDraws";
import { ShoppingMallMesh } from "./ShoppingMallMesh";
import { SHOPPING_MALL_ID } from "./shoppingMallCatalog";
const collisionCache = new Map<string, { key: string; role: "floor" | "walls" | "roof"; geometry: BufferGeometry }[]>();
function collisionDraws(a: ModelAsset, lining = false) {
  // Metadata-only private prefabs acquire their verified collision later.
  if (!a.colliders.length) return [];
  const key = lining ? a.id + "-visual-lining" : a.id;
  let cached = collisionCache.get(key);
  if (cached) return cached;
  cached = (lining ? tunnelProxyColliders(a) : a.colliders).map((c, index) => {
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
    return { key: `${c.role}-${index}`, role: c.role, geometry };
  });
  collisionCache.set(key, cached);
  return cached;
}
function GarageVisual({ item, ghost, asset, shellKey }: { item: LayoutObject; ghost: boolean; asset?: ModelAsset; shellKey?: string }) {
  const a = asset ?? modelAsset(item.model!.asset)!;
  const reduced = useEditorPreferences(s => s.detail === "low");
  const lod = reduced && a.id.startsWith("gray-house-") && assetAvailable(a.lods[1]?.url ?? a.lods[0].url) ? 1 : 0;
  const gltf = useLoader(GarageGLTFLoader, isModernHouse16(a.id) ? house16Url() : assetUrl((a.lods[lod] ?? a.lods[0]).url));
  useEffect(() => {
    if (shellKey) void rememberCityShell(a, gltf.scene, shellKey);
  }, [a, gltf.scene, shellKey]);
  return <ModelDrawMeshes scene={gltf.scene} asset={a} item={item} ghost={ghost}/>;
}
function ModelDrawMeshes({scene, asset, item, ghost}: {
  scene: Object3D; asset: ModelAsset; item: LayoutObject; ghost: boolean;
}) {
  const draws = useMemo(() => modelDraws(scene, asset), [scene, asset]);
  return <PreparedModelDraws draws={draws} item={item} ghost={ghost}/>;
}
export function PreparedModelDraws({ draws, item, ghost = false }: {
  draws: readonly ModelDraw[]; item: LayoutObject; ghost?: boolean;
}) {
  return (
    <group dispose={null} ref={!ghost && item.model?.asset === "logan-home-05" ? registerGarageShell : undefined}>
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
function RegionalModelVisual({ item }: { item: LayoutObject }) {
  const resource = useRegionalModel(item);
  if (!resource || resource.kind !== "model") throw Error("The prepared regional building is unavailable.");
  return <PreparedModelDraws draws={resource.draws} item={item}/>;
}
function RoomModelVisual({ item, url }: { item: LayoutObject; url: string }) {
  const { scene } = useLoader(GarageGLTFLoader, url);
  const visible = item.model!.visible;
  const instance = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse(node => {
      if (!(node instanceof Mesh)) return;
      // Bridge meshes use "walls", "roof / …" and "details / …" names.
      const role = String(node.userData.name ?? node.name).split(" / ", 1)[0];
      node.visible &&= visible[role === "floor" || role === "walls" || role === "roof" ? role : "details"];
    });
    return copy;
  }, [scene, visible]);
  // Undo the parent's unit-box scaling without changing the authored root.
  const [x, y, z] = item.size;
  return <group scale={[1 / x, 1 / y, 1 / z]} dispose={null}
    ref={item.model?.asset === "logan-home-05" ? registerGarageShell : undefined}>
    <primitive object={instance}/>
  </group>;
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
  const a = item.model && modelAsset(item.model.asset);
  if (!item.solid || !a) return null;
  return (
    <group dispose={null}>
      {collisionDraws(a)
        .filter((d) => modelSolid(d.role, item.model!))
        .map((d) => (
          <mesh
            key={d.key}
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
  const a = item.model && modelAsset(item.model.asset);
  if (!a) return null;
  if (a.id.startsWith("tricities-")) return <ThreeCityExterior item={item} ghost={ghost}/>;
  const lining = linedTunnel(a.id);
  const design = !ghost && generatedFrontage(item);
  const draws = collisionDraws(a, lining);
  const walls = draws.find(d => d.role === "walls");
  const elevation = design && walls && item.model!.visible.details ? depotElevation(walls.geometry, a, design) : undefined;
  const colors = isLandingStageAsset(a.id)
    ? { floor: "#95755b", walls: "#3f5554", roof: "#56696b" }
    : design
    ? { floor: design.trim, walls: elevation ? "#ffffff" : design.wall, roof: "#8c8a80" }
    : lining
      ? { floor: "#484945", walls: "#85857e", roof: "#85857e" }
      : { floor: "#42546a", walls: "#8396a7", roof: "#8396a7" };
  return (
    <group name={design ? "waterfront-commercial-elevations" : "garage-structural-lod"} dispose={null}>
      {draws
        .filter((d) => item.model!.visible[d.role])
        .map((d) => (
          <mesh key={d.key} geometry={d.role === "walls" && elevation ? elevation.geometry : d.geometry}>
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
function TriCityVisual({item}: {item: LayoutObject}) {
  const asset = modelAsset(item.model!.asset)!;
  const {scene, pendingLocal} = useTriCityScene(asset, releaseModelDraws);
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
  const regional = useContext(RegionalModelContext);
  const houseReady = useHouse16Ready();
  const cornerHotel = !!item.model && isCornerHotelAccessAsset(item.model.asset);
  const cornerHotelReady = useCornerHotelAccessReady(cornerHotel);
  if (!item.model || (cornerHotel && !cornerHotelReady)) return null;
  if (item.model!.asset === SHOPPING_MALL_ID)
    return <ShoppingMallMesh item={item} proxy={proxy} ghost={ghost} collisionOnly={collisionOnly} wireframe={wireframe}/>;
  if (collisionOnly)
    return <ModelCollision item={item} wireframe={wireframe} ghost={ghost} />;
  // These exact draws were verified and retained before sector installation.
  // Camera budgets must not substitute a shell or start another URL loader.
  if (isModernHouse16(item.model!.asset) && !houseReady) return <ModelProxy item={item} ghost={ghost}/>;
  if (regional && !ghost) return <RegionalModelVisual item={item}/>;
  if (!modelAsset(item.model.asset)) {
    const url = !ghost && !wireframe && roomModelUrl(item, proxy);
    if (!url) return null;
    return (
      <AssetBoundary resetKey={url} fallback={null}>
        <Suspense fallback={null}><RoomModelVisual item={item} url={url}/></Suspense>
      </AssetBoundary>
    );
  }
  if (fittedCityModels.has(item.model!.asset))
    return wireframe || ghost ? <ModelCollision item={item} wireframe ghost={ghost}/> : null;
  const frontage = generatedFrontage(item);
  if (proxy || ghost || ((frontage || item.model!.asset.startsWith("gray-house-") || isLoftInterior13Asset(item.model!.asset) || isGarageWorkshopAsset(item.model!.asset)) && !assetAvailable(modelAsset(item.model!.asset)!.lods[0].url))) return <ModelProxy item={item} ghost={ghost} />;
  if (item.model!.asset.startsWith("tricities-")) return <TriCityVisual key={item.model!.asset} item={item}/>;
  if (item.model!.asset.startsWith("wb-")) return <TransportVisual item={item}/>;
  if (isLandingStageAsset(item.model!.asset)) return <LandingStageVisual item={item} fallback={<ModelProxy item={item}/>}/>;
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
  const regional = useContext(RegionalModelContext);
  const demand = useThree((s) => s.frameloop === "demand");
  const root = useRef<Group>(null),
    frame = useRef(0),
    point = useMemo(() => new Vector3(), []),
    [full, setFull] = useState<string[]>([]),
    [middle, setMiddle] = useState<string[]>([]),
    [pierLevels, setPierLevels] = useState<Record<string,number>>({}),
    touch = useMemo(() => window.matchMedia?.("(pointer: coarse)")?.matches ?? false, []),
    detail = useEditorPreferences((s) => s.detail),
    quality = useRenderSettingsStore((s) => s.cityQuality);
  const items = useMemo(
    () => objects.filter(o => o.model && o.id !== exclude &&
      (collisionOnly || wireframe || !fittedCityModels.has(o.model.asset)) &&
      (regional || modelAsset(o.model.asset) || roomModelUrl(o))),
    [objects, exclude, collisionOnly, wireframe, regional],
  );
  const frustum = useMemo(() => new Frustum(), []), projection = useMemo(() => new Matrix4(), []);
  const sphere = useMemo(() => new Sphere(), []);
  const middleSet = useMemo(() => new Set(middle), [middle]);
  const fullSet = useMemo(() => new Set(full), [full]);
  const { singles, batches, pierBatches } = useMemo(() => {
    const groups = new Map<string, LayoutObject[]>(), singles: LayoutObject[] = [];
    const piers = new Map<string,{items:LayoutObject[];lod:number}>();
    for (const item of items) {
      const model = item.model!;
      if (!regional && !collisionOnly && !wireframe && isLandingStageAsset(model.asset)) {
        const asset = modelAsset(model.asset)!;
        const lod = pierLevels[item.id] ?? landingStageLod(asset,Infinity,detail);
        const key = model.asset + ":" + lod + ":" + [model.visible.floor,model.visible.walls,model.visible.roof,model.visible.details].map(Number).join("");
        const group = piers.get(key) ?? {items:[],lod};
        group.items.push(item); piers.set(key,group);
        continue;
      }
      if (regional || collisionOnly || !isCityBuilding(model.asset) || fullSet.has(item.id)) { singles.push(item); continue; }
      const mask = [model.visible.floor,model.visible.walls,model.visible.roof,model.visible.details].map(Number).join("");
      const key = model.asset + ":" + Number(middleSet.has(item.id)) + ":" + mask;
      const group = groups.get(key);
      if (group) group.push(item); else groups.set(key, [item]);
    }
    return { singles, batches: Array.from(groups), pierBatches: Array.from(piers) };
  }, [items, collisionOnly, wireframe, fullSet, middleSet, regional, pierLevels, detail]);
  useFrame(({ camera }) => {
    if (regional || !root.current || collisionOnly || (!demand && frame.current++ % 15))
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
    const nearRoom: string[] = [];
    const nextPierLevels: Record<string,number> = {};
    const furniture: { id: string; distance: number }[] = [];
    const workshop: { id: string; distance: number }[] = [];
    const homes: { id: string; distance: number }[] = [];
    const loftCandidates: { id: string; asset: string; distance: number }[] = [];
    const nearest: { id: string; asset: string; distance: number; onScreen: boolean }[] = [];
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const item of items) {
      const id = item.id, asset = item.model!.asset, building = isCityBuilding(asset);
      if (!modelAsset(asset)) {
        // The locked Logan home has no proxy. Keep it visible across the
        // approach on low detail without extending the rest of the city.
        const lowRange = asset === "logan-home-05" ? 48 : 25;
        const radius = detail === "low" ? lowRange : range;
        if (!roomModelUrl(item, true) && footprintDistance(item, local) < radius * (fullSet.has(id) ? 1.25 : 1))
          nearRoom.push(id);
        continue;
      }
      if (isLandingStageAsset(asset)) {
        const definition = modelAsset(asset)!;
        const distance = landingStageDistance(definition, item, local);
        nextPierLevels[id] = landingStageLod(definition, distance, detail, pierLevels[id]);
        continue;
      }
      if (asset.startsWith("gray-house-")) {
        furniture.push({ id, distance: footprintDistance(item, local) });
        continue;
      }
      if (isGarageWorkshopAsset(asset)) {
        workshop.push({ id, distance: footprintDistance(item, local) });
        continue;
      }
      if (isModernHouse16(asset)) {
        homes.push({ id, distance: footprintDistance(item, local) });
        continue;
      }
      if (isLoftInterior13Asset(asset) || isCornerHotelAccessAsset(asset)) {
        loftCandidates.push({ id, asset, distance: footprintDistance(item, local) });
        continue;
      }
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
    if (Object.keys(nextPierLevels).length !== Object.keys(pierLevels).length ||
        Object.entries(nextPierLevels).some(([id,lod]) => pierLevels[id] !== lod)) setPierLevels(nextPierLevels);
    nearest.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
    const next = nearest.filter(o => !o.asset.startsWith("tricities-")).slice(0, limit).map(o => o.id);
    next.push(...nearRoom);
    next.push(...nearbyGrayHouse(furniture, detail, fullSet));
    next.push(...nearbyGarageWorkshop(workshop, detail, fullSet));
    next.push(...nearbyHouse16(homes, detail, fullSet));
    next.push(...detailedLoftPlacements(loftCandidates, detail, fullSet));
    // Keep the city in front of the driver refining even while parked next to
    // several nearer buildings behind the camera.
    const city = nearest.filter(o => o.asset.startsWith("tricities-"));
    next.push(...detailedCityPlacements([...city.filter(o => o.onScreen), ...city.filter(o => !o.onScreen)], quality, detail));
    if (next.join("|") !== full.join("|")) setFull(next);
  });
  return (
    <group ref={root}>
      {pierBatches.map(([key,{items:owners,lod}]) => <LandingStageBatch key={key} items={owners} lod={lod} onSelect={onSelect}
        fallback={<group>{owners.map(item => <group key={item.id} position={item.position}
          rotation={[0,item.yaw*Math.PI/180,0]} scale={item.size}
          onClick={onSelect ? e => { if (e.button === 0 && e.delta < 5) {e.stopPropagation();onSelect(item.id);} } : undefined}>
          <ModelProxy item={item}/>
        </group>)}</group>}/>)}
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
            proxy={item.model!.asset !== SHOPPING_MALL_ID && !fullSet.has(item.id)}
          />
        </group>
      ))}
    </group>
  );
}
