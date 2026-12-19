import { GlasswaterDetails } from "./GlasswaterDetails";
import { PaintedPanel } from "./PaintedPanel";
import {BoulevardArrows} from "./BoulevardArrows";
import {streetPlanting,isScenicRoad} from "../roads/scenicBoulevard";
import { RegionalTransit } from "./RegionalTransit";
import { isAutomaticGate } from "./trolleyService";
import { GridDetails } from "./GridDetails";
import { isBikeLink, isGridReturn } from "./gridDetailGeometry";
import { CityRoadMarkings } from "./CityRoadMarkings";
import { SouthBayRoadside } from "./SouthBayRoadside";
import { southBayAsphaltTerrain } from "../roads/southBayStreet";
import { cycleDeck } from "./southBayStation";
import { cityAsphaltTerrain, downtownAsphalt } from "../roads/threeCityStreet";
import { glazedShell, structureParts } from "./structureTrim";
import { DeckFinish, streetFinish, surfaceShader, useStreetTile, type Finish } from "./streetSurface";
import { useStreetScan } from "./useStreetScan";
import { TransitMeshes } from "./TransitMeshes";
import { useTransitArt } from "./useTransitArt";
import type { DataTexture, MeshStandardMaterial, Texture } from "three";
import { useWindowTile } from "./useWindowTile";
import { ParcelWindows } from "./ParcelWindows";
import { waterfrontFinish, waterfrontShaders, type WaterfrontFinish } from "./waterfrontFinishes";
import { hasAquariumHalls, aquariumPiece, aquariumTrim } from "../generation/birchAquarium";
import { hasGeiselStructure } from "../generation/geiselLibrary";
import { CoastalLandmarkExterior } from "./CoastalLandmarkExterior";
import { WaterfrontSigns } from "./WaterfrontSigns";
import { waterfrontSign } from "../generation/waterfrontSigns";
import { ShopFronts } from "./ShopFronts";
import { parcelIndex, skylineParts } from "../generation/cityParcels";
import { useParcelPack } from "./parcelPack";
import { ExchangeBlock, ParcelBuildings, RegionalDetail } from "./RegionalDetail";
import { withSweetwaterGirders } from "../generation/sweetwaterGirders.mjs";
import { freewaySurfaceParts, isRoadFinish } from "../generation/freewayPaint";
import { paintedParts } from "../generation/regionDetail";
import { GrassCover } from "./GrassCover";
import { isGrass } from "../generation/grass";
import { FixtureLights } from "./PassLights";
import { useTunnelKit } from "../tunnels/privateTunnel";
import { fitTunnel } from "../tunnels/tunnelGeometry";
import { DoubleSide as TunnelSides } from "three";
import { FenceInstances, FenceModel } from "../fences/FenceMeshes";
import { useFenceKit } from "../fences/privateKit";
import { isFence } from "../fences/catalog";
import { naturalSurface, terrainShader, useTerrainField } from "./terrainSurface";
import { GeographicTrees, GeographicTreePreview } from "./GeographicTrees";
import { geographicTreeDefinition } from "../generation/geographicTrees";
import { TerrainSurface, ScenicProps } from "./LandscapeMeshes";
import { WetPavement } from "../../world/props/WetPavement";
import { usePavementWeather } from "../../world/props/pavementWeather";
import { rainCover } from "../../world/rainCover";
import { useWorldStore } from "../../store/world/worldStore";
import { HarborLiner } from "../../world/props/HarborLiner";
import { useThree } from "@react-three/fiber";
import { registerRearBoxes } from "../../world/rearSceneView";
import { registerForwardBoxes } from "../../world/forwardBoxDraw";
import { InlandWaterMaterial } from "./InlandWater";
import { inlandWaterSurface } from "../generation/waterRegions";
import { riverFlowField, type RiverFlow } from "../generation/riverFlow";
import { CoastalWater } from "../../world/props/CoastalWater";
import { CoastalRouteFoliage } from "../../world/CoastalRouteFoliage";
import { SouthBayGreenCorridors } from "../../world/SouthBayGreenCorridors";
import { SouthBayGroundContext } from "../../world/southBayGreenResidency";
import {BridgeLever} from '../../world/props/BridgeLever';
import { ExcavatedWaterfall } from '../../world/props/ExcavatedWaterfall';
import {HarborBuildings, HarborBuildingLods, HarborStreet} from "../../world/props/HarborStructures";
import { kitAsset } from "../mapKit/catalog";
import { KitInstances, KitMesh } from "../mapKit/KitMesh";
import { basculeRailParts, CARRIER, LIFT } from "../generation/harborPieces";
import {DESTROYER,HAWAII_DOCKED,LOUISIANA_DOCKED} from "../generation/harborPieces";
import { BridgeLeaf } from "../../world/props/BridgeLeaf";
import { BigEDocked } from "../../world/props/HarborPieces";
import {ArleighBurke} from "../../world/props/ArleighBurke";
import {HawaiiDocked} from '../../world/props/HawaiiDocked';
import {LouisianaDocked} from '../../world/props/LouisianaDocked';
import {NAVAL_WAYPOINT} from '../generation/navalRoutes';
import { streetProp } from "../props/streetPropCatalog";
import { bankBoats } from "../generation/marinaBoatBank";
import { SceneryProxy } from "../props/SceneryProxy";
import { stagingSceneryFor } from "../props/stagingScenery";
import { isMooredMarinaBoat } from "../props/sceneryDetail";
import { StagingSceneryMesh, StagingSceneryPlacements } from "../props/StagingSceneryMeshes";
import { DowntownSigns } from "../props/DowntownSigns";
import { mountWalkFaces } from "../roads/signalMast";
import { PedestrianSignals } from "../props/PedestrianSignals";
import { profileSignals, regionalRepeaters, walkFaces } from "../roads/downtownFixtures";
import { roadProfile } from "../roads/roadProfiles";
import { StreetControlFaces } from "../props/StreetControlFaces";
import { TrafficSignalLenses } from "../props/TrafficSignalLenses";
import { StreetPropInstances, StreetPropPreview } from "../props/StreetPropMeshes";
import { lazy, memo, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D } from "three";
import {
  partTransform,
  type LayoutObject,
  type LayoutPart,
} from "../document/layoutDocument";
import { createDeckGeometry, createWedgeGeometry } from "../document/layoutGeometry";
import { ModelInstances, ModelMesh } from "../models/ModelMeshes";
import { RoadInstances, RoadModel } from "../roads/RoadMeshes";
import { localBounds } from "../roads/layoutSnapping";
import { useEditorPreferences } from "../state/editorPreferences";
import { VehicleInstances, VehicleMesh } from "../vehicles/VehicleProps";
import { commitInstanceTransforms, createVisibleItemsSelector } from "./instanceVisibility";

// First slab only. Keep in sync with authored_layout.rs for wet grip.
const StrandScenery = lazy(() => import("./StrandScenery"));
const RoadBanks = lazy(() => import("./RoadBanks"));
const SweetwaterScenery = lazy(() => import("./SweetwaterScenery"));
const pavedSlabs = new Set([
  "excavated-road", "exchange-ramp", "harbor-forecourt", "road", "intersection",
  "coastal-road", "coastal-bridge", "coastal-broken-bridge", "coastal-land-bridge",
  "coastal-landing", "canal-lift", "canal-breakable", "bridge-span",
  "garage-apron", "garage-turn", "garage-ramp-turn",
]);

function useVisibleObjects(objects: LayoutObject[], hiddenIds?: ReadonlySet<string>) {
  const select = useMemo(() => createVisibleItemsSelector<LayoutObject>(), []);
  return select(objects, hiddenIds);
}

function useGeometries() {
  const geometries = useMemo(
    () => ({ box: new BoxGeometry(), wedge: createWedgeGeometry(), deck: createDeckGeometry() }),
    [],
  );
  useEffect(
    () => () => {
      geometries.box.dispose();
      geometries.wedge.dispose();
      geometries.deck.dispose();
    },
    [geometries],
  );
  return geometries;
}
const scenicProp = (item: LayoutObject) => item.piece === "scenic-pine" || item.piece === "scenic-rock" || item.piece==="street-tree" || item.piece === "coastal-feather-palm";

type Instance = { item: LayoutObject; part: LayoutPart };
function ShapeInstances({
  items,
  shape,
  wireframe,
  onSelect,
  rearBoxes = false,
  forwardBoxes = false,
  glass = false,
  facade,
  pavement = false,
  reflectStreets = false,
  inlandWater = false,
  riverFlows,
  finish, tile, photo, scan, soil,
  hiddenIds,
}: {
  rearBoxes?: boolean;
  forwardBoxes?: boolean;
  glass?: boolean;
  facade?: WaterfrontFinish;
  pavement?: boolean;
  reflectStreets?: boolean;
  inlandWater?: boolean;
  riverFlows?: ReadonlyMap<string,RiverFlow>;
  soil?: DataTexture;
  finish?: Finish; tile?: DataTexture|null; photo?:MeshStandardMaterial; scan?: Texture | null;
  items: Instance[];
  shape: LayoutPart["shape"];
  wireframe: boolean;
  onSelect?: (id: string) => void;
  hiddenIds?: ReadonlySet<string>;
}) {
  const scene = useThree(state => state.scene);
  const renderer = useThree(state => state.gl);
  const mesh = useRef<InstancedMesh>(null),
    geometries = useGeometries();
  const visibility = useRef<ReturnType<typeof commitInstanceTransforms>>(null);
  const tracksVisibility = hiddenIds !== undefined;
  // Water keeps one instanced draw. Attribute slots follow the same stable
  // item order as the transforms, even when visibility collapses an instance.
  const waterGeometry=useMemo(()=>{
    if (!inlandWater) return null;
    const geometry=new BoxGeometry();
    for (const [name,key] of [["riverStart","start"],["riverEnd","end"],
      ["riverTangent","tangent"],["riverBand","band"]] as const) {
      const data=new Float32Array(items.length*4);
      items.forEach(({item},i)=>{
        const flow=riverFlows?.get(item.id);
        if (flow) data.set(flow[key],i*4);
      });
      geometry.setAttribute(name,new InstancedBufferAttribute(data,4));
    }
    return geometry;
  },[items,inlandWater,riverFlows]);
  useEffect(()=>()=>waterGeometry?.dispose(),[waterGeometry]);
  useLayoutEffect(() => {
    if (!mesh.current) { visibility.current = null; return; }
    const transform = new Object3D(),
      tint = new Color();
    items.forEach(({ item, part }, i) => {
      const value = partTransform(item, part);
      transform.position.fromArray(value.position);
      transform.rotation.set(0, value.yaw, 0);
      transform.scale.fromArray(value.size);
      transform.updateMatrix();
      // Column 0 displaces the top and bottom edge equally along local X.
      if (part.rise) transform.matrix.elements[1] += part.rise * item.size[1];
      mesh.current!.setMatrixAt(i, transform.matrix);
      mesh.current!.setColorAt(i, tint.set(part.color ?? item.color));
    });
    if (mesh.current.instanceColor)
      mesh.current.instanceColor.needsUpdate = true;
    visibility.current = commitInstanceTransforms(mesh.current,
      tracksVisibility ? items.map(({ item }) => item.id) : undefined);
  }, [items, tracksVisibility, waterGeometry]);
  useLayoutEffect(() => {
    visibility.current?.setHidden(hiddenIds);
  }, [items, hiddenIds, tracksVisibility, waterGeometry]);
  useLayoutEffect(() => {
    if (mesh.current && rearBoxes && shape === "box" && !glass && !pavement && !wireframe)
      return registerRearBoxes(scene, mesh.current);
  }, [scene, rearBoxes, shape, glass, pavement, wireframe, items.length]);
  useLayoutEffect(() => {
    if (forwardBoxes && mesh.current) return registerForwardBoxes(scene, renderer, mesh.current);
  }, [scene, renderer, forwardBoxes, items.length]);
  const surface=useMemo(()=>soil?terrainShader(soil,"grass",false):tile && finish?surfaceShader(tile,finish,photo,scan):undefined,[soil,tile,finish,photo,scan]);
  if (!items.length) return null;
  return (
    <instancedMesh
      castShadow={!inlandWater}
      receiveShadow
      key={items.length}
      ref={mesh}
      args={[waterGeometry ?? geometries[shape], undefined, items.length]}
      onClick={
        onSelect
          ? (e) => {
              if (e.button === 0 && e.delta < 5 && e.instanceId !== undefined) {
                e.stopPropagation();
                onSelect(items[e.instanceId].item.id);
              }
            }
          : undefined
      }
    >
      {inlandWater ? <InlandWaterMaterial/> : facade ? <meshStandardMaterial roughness={facade === "glass" ? .27 : .89} metalness={.025}
        onBeforeCompile={waterfrontShaders[facade]} customProgramCacheKey={() => "waterfront-" + facade}/> : pavement ? <WetPavement key={photo?.uuid ?? scan?.uuid} surface={surface} scanned={!!photo || !!scan} packed={!!scan && !photo} street={reflectStreets ? {items, mesh, hiddenIds} : undefined}/> : surface ?
        <meshStandardMaterial key={photo?.uuid ?? scan?.uuid} roughness={.93} onBeforeCompile={surface} customProgramCacheKey={()=>soil?"quay-meadow":"exchange-"+finish+(photo?"-scan":scan?"-packed":"")}/> :
        <meshStandardMaterial
        roughness={glass ? .15 : .9}
        transparent={glass}
        opacity={glass ? .42 : 1}
        depthWrite={!glass}
        metalness={0.025}
        wireframe={wireframe}
      />}
    </instancedMesh>
  );
}
// Starter shapes use two instanced draws; road modules share cached GLB resources.
export const LayoutInstances = memo(function LayoutInstances({
  objects,
  flowObjects,
  live = false,
  tilePrefix = "",
  limitCityScenery = false,
  exclude = null,
  wireframe = false,
  collisionOnly = false,
  onSelect,
  hiddenIds,
}: {
  objects: LayoutObject[];
  flowObjects?: LayoutObject[];
  live?: boolean;
  tilePrefix?: string;
  limitCityScenery?: boolean;
  exclude?: string | null;
  wireframe?: boolean;
  collisionOnly?: boolean;
  onSelect?: (id: string) => void;
  hiddenIds?: ReadonlySet<string>;
}) {
  const visibleObjects = useVisibleObjects(objects, hiddenIds);
  const southBayGround = useContext(SouthBayGroundContext);
  const greenObjects = useVisibleObjects(useMemo(() => limitCityScenery && southBayGround.length ?
    [...objects,...southBayGround] : objects, [objects,southBayGround,limitCityScenery]),hiddenIds);
  const controls=useMemo(()=>visibleObjects.filter(o=>o.id!==exclude),[visibleObjects,exclude]);
  const map = useWorldStore(s => s.map);
  const network=live && map?.map_id==="binational_practice"?map.authored_layout?.objects:undefined;
  const assemblies=useMemo(()=>collisionOnly || wireframe ? [] : controls.flatMap(profileSignals),
    [controls,collisionOnly,wireframe]);
  const signs=useMemo(()=>[...controls.filter(o=>o.piece==="regional-stop" ||
    (o.piece==="downtown-signal-post" && o.name.startsWith("Signal · "))),
    ...assemblies.filter(o=>o.piece==="downtown-signal-post" && (o.program?.dedicated || o.name.startsWith("Signal · ")))],
    [controls,assemblies]);
  const crossings=useMemo(()=>{
    if(collisionOnly || wireframe)return [];
    const faces=controls.flatMap(walkFaces);
    return faces.length ? mountWalkFaces(faces,[...(network??controls),...assemblies]) : [];
  },[controls,network,assemblies,collisionOnly,wireframe]);
  const props=useMemo(()=>collisionOnly || wireframe ? [] :
    [...controls.filter(o=>streetProp(o.piece)),...assemblies,...regionalRepeaters(controls,network)],[controls,assemblies,collisionOnly,wireframe,network]);
  const fixtures=useMemo(()=>assemblies.length?[...objects,...assemblies]:objects,[objects,assemblies]);
  const geometrySignals=useMemo(()=>limitCityScenery && live && collisionOnly && !wireframe
    ? visibleObjects.filter(o=>o.id!==exclude && o.piece==="downtown-signal-head") : [],
    [limitCityScenery,live,collisionOnly,wireframe,visibleObjects,exclude]);
  const detailed=!wireframe && !collisionOnly;
  const stagedScenery = useVisibleObjects(useMemo(() => detailed
    ? objects.filter(item => item.id !== exclude && !isAutomaticGate(item) && stagingSceneryFor(item.piece) && !geographicTreeDefinition(item))
    : [], [objects, exclude, detailed]), hiddenIds);
  const boatBanks = useMemo(() => {
    const rows: LayoutObject[] = [], hullsByRow = new Map<string, LayoutObject[]>(), owners = new Map<string, string>();
    if (detailed) for (const row of objects) {
      if (row.id === exclude) continue;
      const hulls = bankBoats(row);
      if (!hulls) continue;
      rows.push(row);
      hullsByRow.set(row.id, hulls);
      for (const hull of hulls) owners.set(hull.id, row.id);
    }
    return {rows, hullsByRow, owners};
  }, [objects, exclude, detailed]);
  const visibleBanks = useVisibleObjects(boatBanks.rows, hiddenIds);
  const visibleHulls = useMemo(() => visibleBanks.flatMap(row => boatBanks.hullsByRow.get(row.id)!),
    [visibleBanks, boatBanks]);
  const lowDetail = useEditorPreferences(s=>s.detail==="low");
  const transit=useTransitArt(visibleObjects,exclude,detailed && !lowDetail);
  const fronts=useMemo(()=>detailed && !lowDetail
    ? visibleObjects.filter(o=>o.id!==exclude && o.piece==="parcel-shop") : [],
    [detailed,lowDetail,visibleObjects,exclude]);
  const landmarks = useMemo(() => detailed ? visibleObjects.filter(item => item.id !== exclude && (hasAquariumHalls(item) || hasGeiselStructure(item))) : [],
    [detailed,visibleObjects,exclude]);
  const signedBuildings = useMemo(() => detailed
    ? visibleObjects.filter(item => item.id !== exclude && waterfrontSign(item)) : [], [detailed, visibleObjects, exclude]);
  const parcelFiles=useParcelPack(s=>s.files);
  const showParcels=detailed && !lowDetail && !!parcelFiles;
  const parcels=useVisibleObjects(useMemo(()=>showParcels
    ? objects.filter(o=>o.id!==exclude && parcelFiles?.[parcelIndex(o.piece)!])
    : [],[showParcels,objects,exclude,parcelFiles]),hiddenIds);
  const shells=useMemo(()=>detailed && !lowDetail
    ? visibleObjects.filter(o=>o.id!==exclude && (glazedShell(o) || o.piece==="parcel-infill" || (parcelIndex(o.piece)!==undefined && !parcelFiles?.[parcelIndex(o.piece)!]))) : [],
    [detailed,lowDetail,visibleObjects,exclude,parcelFiles]);
  const windowMap=useWindowTile(!!(shells.length || parcels.length));
  const regional=useMemo(()=>objects.some(o=>o.id==="regional-airport" || o.id==="regional-ridge"),[objects]);
  const block=useMemo(()=>detailed && !lowDetail ? objects.find(o=>o.id==="regional-block" && o.piece==="district-block" && o.id!==exclude) : undefined,
    [objects,detailed,lowDetail,exclude]);
  const blockParts=useMemo(()=>block?block.parts.map(part=>({item:block,part})):[],[block]);
  const kit=useTunnelKit(detailed && !lowDetail && objects.some(o=>o.piece==="excavated-tunnel-roof"));
  // Fitted lining needs every floor/roof/wall span for neighbor joins. Keep
  // that complete subgroup stable when an unrelated rail is destroyed.
  const tunnelObjects = useVisibleObjects(useMemo(() => objects.filter(o =>
    o.piece === "excavated-road" || o.piece === "excavated-tunnel-roof" ||
    o.piece === "excavated-retaining-wall"), [objects]), hiddenIds);
  const tunnels=useMemo(()=>kit?fitTunnel(kit,tunnelObjects,exclude):null,[kit,tunnelObjects,exclude]);
  useEffect(()=>()=>tunnels?.geometry.dispose(),[tunnels]);
  const fences = useFenceKit(detailed && !lowDetail && objects.some(o=>isFence(o.piece)));
  const scenerySources = useMemo(() => {
    const visible = objects.filter(o => o.id !== exclude && (!collisionOnly || o.solid));
    const geographic = detailed ? visible.filter(item => geographicTreeDefinition(item)) : [];
    const owned = new Set(geographic);
    const decorative = detailed ? visible.filter(item => scenicProp(item) && !owned.has(item)) : [];
    if(detailed)decorative.push(...visible.flatMap(streetPlanting));
    return { geographic, terrain: visible.filter(o => o.terrain), pines: decorative.filter(o => o.piece === "scenic-pine"),
      trees: decorative.filter(o=>o.piece==="street-tree"), palms: decorative.filter(o=>o.piece==="coastal-feather-palm"),
      rocks: decorative.filter(o => o.piece === "scenic-rock") };
  }, [objects, exclude, detailed, collisionOnly]);
  const terrain = useVisibleObjects(scenerySources.terrain, hiddenIds);
  const geographicTrees = useVisibleObjects(scenerySources.geographic, hiddenIds);
  const field = useTerrainField(detailed && !lowDetail && terrain.some(naturalSurface));
  const pines = useVisibleObjects(scenerySources.pines, hiddenIds);
  const palms = useVisibleObjects(scenerySources.palms, hiddenIds);
  const trees = useVisibleObjects(scenerySources.trees, hiddenIds);
  const rocks = useVisibleObjects(scenerySources.rocks, hiddenIds);
  const water = useVisibleObjects(useMemo(() => live && detailed
    ? objects.filter(o => o.id !== exclude && o.piece === "coastal-water-visual")
    : [], [objects, live, detailed, exclude]), hiddenIds);
  const buildings=useVisibleObjects(useMemo(()=>detailed?objects.filter(o=>o.id!==exclude && o.piece==="coastal-building"):[],[objects,exclude,detailed]), hiddenIds);
  const kitObjects = useVisibleObjects(useMemo(() => objects.filter(o => kitAsset(o.piece)), [objects]), hiddenIds);
  const roadObjects = useVisibleObjects(useMemo(() => objects.filter(o => o.road), [objects]), hiddenIds);
  const vehicleObjects = useVisibleObjects(useMemo(() => objects.filter(o => o.vehicle), [objects]), hiddenIds);
  const modelObjects = useVisibleObjects(useMemo(() => objects.filter(o => o.model), [objects]), hiddenIds);
  const tile=useStreetTile(detailed && !lowDetail && objects.some(o=>streetFinish(o)!==undefined || cityAsphaltTerrain(o) || cycleDeck(o) || o.parts.some(p=>downtownAsphalt(o,p))));
  const roadRain=usePavementWeather(live && detailed && terrain.some(cityAsphaltTerrain));
  const deckFinish=useMemo(()=>tile && transit.photo?surfaceShader(tile,"asphalt",transit.photo):undefined,
    [tile,transit.photo]);
  const supported = useMemo(()=>wireframe || collisionOnly ? objects : withSweetwaterGirders(objects),
    [objects,wireframe,collisionOnly]);
  const items = useMemo(
    () =>
      supported
        .filter(
          (o) =>
            !boatBanks.hullsByRow.has(o.id) && !transit.replaced.has(o.id) && o !== block && !(showParcels && parcelFiles?.[parcelIndex(o.piece)!]) && !(detailed && o.piece==="highway-lamp") &&
            !(live && detailed && (o.piece==="pass-light" || o.piece==="pass-flicker")) &&
            !(o.piece===LIFT && (live || detailed)) &&
            !(live && (o.piece==="bridge-lever" || o.piece===NAVAL_WAYPOINT || (detailed && (o.piece==='excavated-waterfall' || o.piece==='coastal-water-visual')))) &&
            (collisionOnly || wireframe || (o.piece !== "harbor-liner" && o.piece !== CARRIER && o.piece !== DESTROYER && o.piece!==HAWAII_DOCKED && o.piece!==LOUISIANA_DOCKED && !streetProp(o.piece) && !stagingSceneryFor(o.piece) && o.piece!=="coastal-building" && o.piece!=="coastal-road")) &&
            !(detailed && (isGridReturn(o) || isBikeLink(o) || o.id.startsWith("south-bay-coast-villa-"))) &&
            !(detailed && o.piece==="regional-stop") &&
            !(detailed && (scenicProp(o) || isGrass(o))) && !fences?.shapes.has(o.piece) && !tunnels?.hidden.has(o.id) &&
            !o.road &&
            !o.model &&
            !o.vehicle &&
            o.id !== exclude &&
            (!collisionOnly || o.solid || (limitCityScenery && !wireframe && (o.piece==="court-finish" || o.piece==="lane-paint" || o.piece==="parking-bay" || o.piece==="downtown-signal-head"))),
        )
        .flatMap((item) => {
          const raw=tile && parcelIndex(item.piece)!==undefined ? skylineParts(item)
            : regional && detailed ? paintedParts(item)
            : item.piece===LIFT ? [...item.parts, ...basculeRailParts(item)] : item.parts;
          const base=wireframe ? raw : freewaySurfaceParts(item,raw);
          const owner=item.id.startsWith('south-bay-river-girder-')
            ? {...item,id:'south-bay-'+item.id.slice('south-bay-river-girder-'.length,item.id.lastIndexOf('-'))}
            : item;
          if(owner.id===exclude)return [];
          return (detailed && (!lowDetail || item.piece===aquariumPiece) ? structureParts(item,base,transit.fittedBore,!!tunnels) : base)
            .filter(part=>!(detailed && (part.color==="#929a95" || part.color==="#8d9591") && roadProfile(item.piece)?.control==="signal"))
            .filter((part) => (!collisionOnly || part.solid !== false || (limitCityScenery && !wireframe && (isScenicRoad(item.piece) || item.piece==="court-finish" || item.piece==="runway" || item.piece==="lane-paint" || item.piece==="parking-bay" || item.piece==="downtown-signal-head" || item.piece==="downtown-signal-post" || (item.piece==="excavated-road" && isRoadFinish(part))))) &&
              !(live && detailed && (item.piece==="lamp" || item.piece==="pass-marker") && part===item.parts.at(-1)))
            .map((part) => ({ item:owner, part }));
        }),
    [supported, exclude, collisionOnly, wireframe, limitCityScenery, live, detailed, lowDetail, fences, tunnels, regional, block, showParcels, parcelFiles, tile, transit.replaced, transit.fittedBore,boatBanks],
  );
  const [boxes, pavement, asphalt, wetAsphalt, walks, banks, facades, inlandWater, painted] = useMemo(() => {
    const asphalt:Instance[]=[],wetAsphalt:Instance[]=[],walks:Instance[]=[],banks:Instance[]=[];
    const facades: Record<WaterfrontFinish, Instance[]> = { glass: [], brick: [], stone: [] };
    const painted: LayoutObject[] = [];
    const ordinary: Instance[] = [], roads: Instance[] = [], ponds: Instance[] = [];
    // One additional batch for exposed pavement. Keep tunnel slabs, rails,
    // lane paint and editor collision views on their existing materials.
    const covered = live && detailed && map ? rainCover(map) : null;
    for (const entry of items) {
      const { item, part } = entry;
      if (part.shape !== "box" || (detailed && item.piece === "breakaway-glass")) continue;
      if (detailed && item.finishes) { painted.push(item); continue; }
      if (detailed && inlandWaterSurface(item, part)) { ponds.push(entry); continue; }
      const facade = detailed && waterfrontFinish(item, part);
      if (facade) { facades[facade].push(entry); continue; }
      if(field && item.piece==="crossing-bank" && part===item.parts[0]){banks.push(entry);continue;}
      const downtownDeck = downtownAsphalt(item,part);
      const finish=tile && (downtownDeck ? "asphalt" : (part===item.parts[0] || ((item.piece==="sidewalk" || (item.piece==="excavated-road" && item.id.startsWith("bin-"))) && part.solid!==false)) && streetFinish(item));
      if(finish==="concrete"){walks.push(entry);continue;}
      if (covered && (downtownDeck || (part === item.parts[0] && pavedSlabs.has(item.piece)))) {
        const { position: [x, y, z], size } = partTransform(item, part);
        if (!covered(x, y + size[1] / 2 + .1, z)) {
          (finish==="asphalt"?wetAsphalt:roads).push(entry);
          continue;
        }
      }
      (finish==="asphalt"?asphalt:ordinary).push(entry);
    }
    return [ordinary, roads, asphalt, wetAsphalt, walks, banks, facades, ponds, painted] as const;
  }, [items, detailed, live, map, tile, field]);
  const flowSource=flowObjects ?? (live ? map?.authored_layout?.objects : undefined) ?? objects;
  const riverFlows=useMemo(()=>inlandWater.length ? riverFlowField(flowSource) : undefined,
    [flowSource,inlandWater.length]);
  const hasStreets = walks.length > 0 && (asphalt.length > 0 || wetAsphalt.length > 0);
  const streetScan = useStreetScan((hasStreets || (!!tile && terrain.some(southBayAsphaltTerrain))) && !transit.photo);
  const panes = useMemo(()=>detailed ? items.filter(i=>i.item.piece==="breakaway-glass") : [],[items,detailed]);
  const decks = useMemo(() => items.filter(i => i.part.shape === "deck"), [items]);
  const wedges = useMemo(
    () => items.filter((i) => i.part.shape === "wedge"),
    [items],
  );
  const buildingParts = useMemo(() => buildings.flatMap(item => item.parts.map(part => ({ item, part }))), [buildings]);
  const buildingMeshes = useMemo(() => buildings.length > 0 &&
    <HarborBuildingLods items={buildings} onSelect={onSelect}
      renderProxy={hiddenIds => <ShapeInstances items={buildingParts} rearBoxes={live && detailed} hiddenIds={hiddenIds}
        shape="box" wireframe={false} onSelect={onSelect} />} />,
  [buildings, buildingParts, onSelect, live, detailed]);
  return (
    <>
      {limitCityScenery && !wireframe && <CityRoadMarkings objects={visibleObjects} exclude={exclude}/>}
      {detailed && controls.some(o=>o.terrain?.traffic && /^(bi-|south-bay-)/.test(o.id)) &&
        <Suspense fallback={null}><RoadBanks objects={controls} low={!!lowDetail} includeBase={!limitCityScenery}/></Suspense>}
      {limitCityScenery && detailed && <SouthBayRoadside objects={terrain} low={lowDetail}/>}
      {detailed && controls.some(o=>/^south-bay-coast-(villa|bayshore|strand-park|strand-picnic|cays-quay)-/.test(o.id)) &&
        <Suspense fallback={null}><StrandScenery objects={controls} low={!!lowDetail} live={!!live}/></Suspense>}
      {limitCityScenery && detailed && controls.some(o=>/^south-bay-coast-(terminal|slough|spit)-/.test(o.id)) &&
        <Suspense fallback={null}><SweetwaterScenery objects={controls} low={lowDetail} live={live}/></Suspense>}
      {detailed && !collisionOnly && !wireframe && controls.some(o=>o.id.startsWith("south-bay-glass-run-road-")) && <GlasswaterDetails objects={controls}/>}
      <TransitMeshes art={transit} onSelect={onSelect}/>
      {landmarks.map(item=><CoastalLandmarkExterior key={item.id} item={item} onSelect={onSelect}/>)}
      {!!signedBuildings.length && <WaterfrontSigns items={signedBuildings}/>}
      {!!fronts.length && <ShopFronts items={fronts} onSelect={onSelect}/>}
      {!!shells.length && windowMap && <ParcelWindows source={shells} map={windowMap}/>}
      {!!parcels.length && <ParcelBuildings items={parcels} onSelect={onSelect}>{item=><>
        {windowMap && <ParcelWindows source={item} map={windowMap}/>}
        <ShapeInstances items={skylineParts(item).map(part=>({item,part}))} shape="box" wireframe={false}
          onSelect={onSelect} rearBoxes={live}/></>}</ParcelBuildings>}
      {block && !hiddenIds?.has(block.id) && <ExchangeBlock item={block} onSelect={onSelect}>
        <ShapeInstances shape="box" items={blockParts} wireframe={false} onSelect={onSelect} rearBoxes={live}/>
      </ExchangeBlock>}
      {regional && detailed && !lowDetail && (["city","port","ridge","coast","sound"] as const).map(area=>
        <RegionalDetail key={area} area={area} objects={objects}>{trim=>
          <LayoutInstances objects={trim} live={live} hiddenIds={hiddenIds} exclude={exclude} onSelect={area==="city" || area==="port" ? onSelect : undefined}/>
        }</RegionalDetail>)}
      {tunnels && tunnels.ends.length>0 && <mesh geometry={tunnels.geometry} name="Fitted road tunnels"
        onClick={onSelect ? e=>{
          if(e.button!==0 || e.delta>=5 || e.faceIndex==null) return;
          const face=e.faceIndex;
          const hit=tunnels.ends.find(s=>face<s.end);
          if(hit) {e.stopPropagation();onSelect(hit.id);}
        }:undefined}>
        <meshStandardMaterial vertexColors map={kit?.map??null} color={kit?.map?[6,6,6]:0xffffff} side={TunnelSides} roughness={.82}/>
      </mesh>}
      {fences && <FenceInstances kit={fences} objects={objects} hiddenIds={hiddenIds} exclude={exclude} onSelect={onSelect}/>}
      {terrain.map(item => <group key={item.id} position={item.position} scale={item.size}
        rotation={[0,item.yaw*Math.PI/180,0]} onClick={onSelect ? e => {
          if (e.button === 0 && e.delta < 5) { e.stopPropagation(); onSelect(item.id); }
        } : undefined}>
        <TerrainSurface item={item} field={field} wireframe={wireframe}
          asphalt={cityAsphaltTerrain(item)||cycleDeck(item)?tile:null} rain={cityAsphaltTerrain(item)?roadRain:undefined}
          photo={transit.photo} scan={southBayAsphaltTerrain(item)?streetScan:undefined}
          neighbours={item.terrain?.trail && field ? terrain : undefined}
          concrete={item.terrain?.points.length===4 && streetFinish(item)==="concrete"?tile:null}/>
      </group>)}
      {detailed && visibleObjects.some(isGrass) && <GrassCover objects={visibleObjects} onSelect={onSelect}/>}
      {detailed && <CoastalRouteFoliage objects={visibleObjects} exclude={exclude} lowDetail={lowDetail} live={live} onSelect={onSelect}/>}
      {detailed && <SouthBayGreenCorridors objects={greenObjects} exclude={exclude} lowDetail={lowDetail} live={live} onSelect={onSelect}/>}
      {!!geographicTrees.length && <GeographicTrees items={geographicTrees} low={lowDetail} live={live} onSelect={onSelect}/>}
      {!!palms.length && <ScenicProps items={palms} pine species="coastal-feather-palm" adaptive={!lowDetail} live={live} onSelect={onSelect}/>}
      {!!trees.length && <ScenicProps items={trees} pine broadleaf adaptive={!lowDetail} live={live} onSelect={onSelect}/>}
      {!!pines.length && <ScenicProps items={pines} pine detailed={!lowDetail} live={live} onSelect={onSelect}/>}
      {!!rocks.length && <ScenicProps items={rocks} pine={false} onSelect={onSelect}/>}
      {water.length > 0 && <CoastalWater tiles={water} />}
      {inlandWater.length > 0 && <ShapeInstances items={inlandWater} inlandWater shape="box" wireframe={false}
        riverFlows={riverFlows} onSelect={onSelect} hiddenIds={hiddenIds}/>}
      {detailed && visibleObjects.filter(o => o.piece === "harbor-liner" && o.id !== exclude).map(o =>
        <HarborLiner key={o.id} item={o} onSelect={onSelect} />)}
      {painted.map(o => hiddenIds?.has(o.id) ? null :
        <group key={o.id} position={o.position} rotation={[0,o.yaw*Math.PI/180,0]} scale={o.size}
          onClick={onSelect ? e=>{if(e.button===0 && e.delta<5){e.stopPropagation();onSelect(o.id);}} : undefined}>
          <PaintedPanel item={o}/>
        </group>)}
      <ShapeInstances
        items={boxes}
        forwardBoxes={live && detailed}
        rearBoxes={live && detailed}
        shape="box"
        wireframe={wireframe}
        onSelect={onSelect}
        hiddenIds={hiddenIds}
      />
      {(["brick", "stone", "glass"] as const).map(facade => facades[facade].length > 0 &&
        <ShapeInstances key={facade} items={facades[facade]} shape="box" wireframe={false} facade={facade}
          onSelect={onSelect} hiddenIds={hiddenIds} rearBoxes={live}/>)}
      {asphalt.length>0 && <ShapeInstances items={asphalt} shape="box" wireframe={false} tile={tile} finish="asphalt" photo={transit.photo} scan={streetScan}
        onSelect={onSelect} hiddenIds={hiddenIds}/>}
      {wetAsphalt.length>0 && <ShapeInstances items={wetAsphalt} shape="box" wireframe={false} tile={tile} finish="asphalt" photo={transit.photo} scan={streetScan}
        onSelect={onSelect} hiddenIds={hiddenIds} pavement reflectStreets={hasStreets}/>}
      {field && banks.length>0 && <ShapeInstances items={banks} shape="box" wireframe={false} soil={field}
        onSelect={onSelect} hiddenIds={hiddenIds} rearBoxes={live}/>}
      {walks.length>0 && <ShapeInstances items={walks} shape="box" wireframe={false} tile={tile} finish="concrete"
        onSelect={onSelect} hiddenIds={hiddenIds} rearBoxes={live}/>}
      {pavement.length > 0 && <ShapeInstances items={pavement} shape="box" wireframe={false}
        onSelect={onSelect} hiddenIds={hiddenIds} pavement />}
      {panes.length>0 && <ShapeInstances items={panes} shape="box" wireframe={false} glass onSelect={onSelect} hiddenIds={hiddenIds}/>}
      <ShapeInstances
        items={wedges}
        shape="wedge"
        wireframe={wireframe}
        onSelect={onSelect}
        hiddenIds={hiddenIds}
      />
      {!!decks.length && <ShapeInstances items={decks} shape="deck" wireframe={wireframe} onSelect={onSelect} hiddenIds={hiddenIds} />}
      {live && detailed && <FixtureLights objects={fixtures} exclude={exclude} hiddenIds={hiddenIds} tilePrefix={tilePrefix}/>}
      {live && visibleObjects.filter(o=>o.piece==="bridge-lever" && o.id!==exclude).map(o=><BridgeLever key={o.id} item={o}/>)}
      {live && detailed && visibleObjects.filter(o => o.piece === 'excavated-waterfall' && o.id !== exclude).map(o => <ExcavatedWaterfall key={o.id} item={o} />)}
      {(live || detailed) && (live?objects:visibleObjects).filter(o=>o.piece===LIFT && o.id!==exclude).map(o=>
        <BridgeLeaf key={o.id} item={o} wireframe={wireframe} live={live} collisionOnly={collisionOnly}
          lowDetail={lowDetail} destroyed={!!hiddenIds?.has(o.id)} photo={transit.photo} onSelect={onSelect}/>)}
      {!collisionOnly && !wireframe && visibleObjects.filter(o=>o.piece===CARRIER && o.id!==exclude).map(o=>(
        <group key={o.id} position={o.position} rotation={[0,o.yaw*Math.PI/180,0]} scale={o.size}
          onClick={onSelect?e=>{e.stopPropagation();onSelect(o.id);}:undefined}>
          <BigEDocked fallback={<group>{o.parts.map((p,i)=><mesh key={i} position={p.position} scale={p.size}>
            <boxGeometry/><meshStandardMaterial color={o.color}/></mesh>)}</group>}/>
        </group>
      ))}
      {!collisionOnly && !wireframe && visibleObjects.filter(o=>o.piece===DESTROYER && o.id!==exclude).map(o=>(
        <group key={o.id} position={o.position} rotation={[0,o.yaw*Math.PI/180,0]} scale={o.size}
          onClick={onSelect?e=>{if(e.button===0&&e.delta<5){e.stopPropagation();onSelect(o.id);}}:undefined}>
          <ArleighBurke fallback={<group>{o.parts.map((p,i)=><mesh key={i} position={p.position} scale={p.size}>
            <boxGeometry/><meshStandardMaterial color={o.color}/></mesh>)}</group>}/>
        </group>
      ))}
      {!collisionOnly && !wireframe && visibleObjects.filter(o=>o.piece===HAWAII_DOCKED && o.id!==exclude).map(o=>(
        <group key={o.id} position={o.position} rotation={[0,o.yaw*Math.PI/180,0]} scale={o.size}
          onClick={onSelect?e=>{if(e.button===0&&e.delta<5){e.stopPropagation();onSelect(o.id);}}:undefined}>
          <HawaiiDocked fallback={<group>{o.parts.map((p,i)=><mesh key={i} position={p.position} scale={p.size}>
            <boxGeometry/><meshStandardMaterial color={o.color}/></mesh>)}</group>}/>
        </group>
      ))}
      {!collisionOnly && !wireframe && visibleObjects.filter(o=>o.piece===LOUISIANA_DOCKED && o.id!==exclude).map(o=>(
        <group key={o.id} position={o.position} rotation={[0,o.yaw*Math.PI/180,0]} scale={o.size}
          onClick={onSelect?e=>{if(e.button===0&&e.delta<5){e.stopPropagation();onSelect(o.id);}}:undefined}>
          <LouisianaDocked fallback={<group>{o.parts.map((p,i)=><mesh key={i} position={p.position} scale={p.size}>
            <boxGeometry/><meshStandardMaterial color={o.color}/></mesh>)}</group>}/>
        </group>
      ))}
      {detailed && visibleObjects.filter(o=>o.piece==="coastal-road" && o.id!==exclude).map(o=>
        <group key={o.id} position={o.position} rotation={[0,o.yaw*Math.PI/180,0]} scale={o.size}
          onClick={onSelect?e=>{if(e.button===0&&e.delta<5){e.stopPropagation();onSelect(o.id);}}:undefined}>
          <HarborStreet item={o} live={live}/>
        </group>)}
      {buildingMeshes}
      {detailed && <BoulevardArrows items={controls}/>}
      {detailed && <RegionalTransit items={controls} network={network} live={!!live} low={!!lowDetail} onSelect={onSelect}/>}
      {detailed && <GridDetails items={controls} network={network} low={!!lowDetail} onSelect={onSelect}/>}
      {!wireframe && <StreetControlFaces items={controls} live={!!live} fitted={detailed}/>}
      {!!crossings.length && <PedestrianSignals faces={crossings} live={live} onSelect={onSelect}/>}
      {detailed && signs.length>0 && <DowntownSigns items={signs} onSelect={onSelect}/>}
      {!!geometrySignals.length && <TrafficSignalLenses items={geometrySignals} live/>}
      <StreetPropInstances live={live} objects={props} onSelect={onSelect} renderFallback={items=><ShapeInstances items={items.flatMap(item=>item.parts.map(part=>({item,part})))} rearBoxes={live && detailed} shape="box" wireframe={false} onSelect={onSelect}/>}/>
      {visibleHulls.length>0 && <StagingSceneryPlacements items={visibleHulls} live={live} low={lowDetail}
        limitCityScenery={limitCityScenery} onSelect={onSelect ? id=>onSelect(boatBanks.owners.get(id)!) : undefined}
        renderFallback={boat=><SceneryProxy item={boat}/>}/>}
      {stagedScenery.length > 0 && <StagingSceneryPlacements items={stagedScenery} live={live} low={lowDetail} limitCityScenery={limitCityScenery} onSelect={onSelect}
        renderFallback={item => <PieceModel item={item} partsOnly wireframe={!item.parts.some(part => part.color)}/>}/>}
      <KitInstances live={live} hiddenIds={hiddenIds} objects={kitObjects} exclude={exclude} collisionOnly={collisionOnly} wireframe={wireframe} onSelect={onSelect}/>
      <RoadInstances
        live={live}
        objects={roadObjects}
        exclude={exclude}
        collisionOnly={collisionOnly}
        wireframe={wireframe}
        onSelect={onSelect}
      />
      <VehicleInstances
        objects={vehicleObjects}
        exclude={exclude}
        collisionOnly={collisionOnly}
        onSelect={onSelect}
      />
      <DeckFinish.Provider value={deckFinish}>
        <ModelInstances
          objects={modelObjects}
          exclude={exclude}
          collisionOnly={collisionOnly}
          wireframe={wireframe}
          onSelect={onSelect}
        />
      </DeckFinish.Provider>
    </>
  );
});

// Normalized local geometry lets TransformControls resize a whole compound
// piece without losing its doorway or turning a ramp into a bounding box.
export function PieceModel({
  item,
  riverFlow,
  ghost = false,
  selected = false,
  wireframe = false,
  collisionOnly = false,
  forceDetail = false,
  partsOnly = false,
}: {
  item: LayoutObject;
  riverFlow?: RiverFlow;
  partsOnly?: boolean;
  ghost?: boolean;
  selected?: boolean;
  wireframe?: boolean;
  collisionOnly?: boolean;
  forceDetail?: boolean;
}) {
  const geometries = useGeometries();
  const detail = useEditorPreferences((s) => s.detail);
  const field = useTerrainField(!wireframe && !collisionOnly && (forceDetail || detail !== "low") && !!naturalSurface(item));
  const fences = useFenceKit(isFence(item.piece) && !wireframe && !collisionOnly && (forceDetail || detail!=="low"));
  const kit = kitAsset(item.piece);
  const geographicTree = geographicTreeDefinition(item);
  const bounds = localBounds(item),
    center = bounds.min.map(
      (n, i) => (n + bounds.max[i]) / 2 / item.size[i],
    ) as [number, number, number],
    extent = bounds.min.map((n, i) => (bounds.max[i] - n) / item.size[i]) as [
      number,
      number,
      number,
    ];
  const selectedSigns = useMemo(() => waterfrontSign(item) ? [item] : [], [item]);
  const bank=useMemo(()=>!partsOnly && !ghost && !wireframe && !collisionOnly && item.piece.startsWith("stage-berth-bank-")
    ? bankBoats({...item,position:[0,0,0],yaw:0,size:[1,1,1]}) : undefined,
    [item,partsOnly,ghost,wireframe,collisionOnly]);
  const aquarium = !ghost && !wireframe && !collisionOnly && hasAquariumHalls(item);
  const parts = (aquarium ? aquariumTrim(item.parts) : wireframe || collisionOnly ? item.parts : freewaySurfaceParts(item))
        .filter(
          (part) => !collisionOnly || (item.solid && part.solid !== false),
        )
        .map((part, i) => {
          if(item.finishes && !ghost && !wireframe && !collisionOnly) return <PaintedPanel key={i} item={item}/>;
          const facade = !ghost && !wireframe && !collisionOnly && waterfrontFinish(item, part);
          return <mesh
            key={i}
            geometry={geometries[part.shape]}
            matrixAutoUpdate={false}
            matrix={new Matrix4().set(
              part.size[0], 0, 0, part.position[0],
              part.rise ?? 0, part.size[1], 0, part.position[1],
              0, 0, part.size[2], part.position[2],
              0, 0, 0, 1,
            )}
          >
            {!ghost && !wireframe && !collisionOnly && inlandWaterSurface(item, part) ?
              <InlandWaterMaterial color={part.color ?? item.color} flow={riverFlow}/> : <meshStandardMaterial
              color={ghost ? "#60e0bd" : (part.color ?? item.color)}
              {...(facade ? {onBeforeCompile: waterfrontShaders[facade], customProgramCacheKey: () => "waterfront-" + facade} : {})}
              roughness={facade === "glass" ? .27 : .9}
              metalness={0.025}
              transparent={ghost || item.piece==="breakaway-glass"}
              opacity={ghost ? .48 : item.piece==="breakaway-glass" && !collisionOnly ? .42 : 1}
              depthWrite={!ghost && item.piece!=="breakaway-glass"}
              wireframe={wireframe}
            />}
          </mesh>;
        });
  if (partsOnly) return <>{parts}</>;
  return (
    <>
      {kit && <KitMesh item={item} asset={kit} ghost={ghost} collisionOnly={collisionOnly} wireframe={wireframe} forceDetail={forceDetail}/>}
      {item.vehicle && (
        <VehicleMesh
          item={item}
          ghost={ghost}
          collisionOnly={collisionOnly}
          forceDetail={forceDetail}
        />
      )}
      {item.model && (
        <ModelMesh
          item={item}
          ghost={ghost}
          wireframe={wireframe}
          collisionOnly={collisionOnly}
          proxy={!forceDetail && detail === "low"}
        />
      )}
      {item.road && (
        <RoadModel
          item={item}
          collisionOnly={collisionOnly}
          wireframe={wireframe}
          ghost={ghost}
        />
      )}
      {fences ? <FenceModel kit={fences} item={item} ghost={ghost}/> : item.terrain && (!collisionOnly || item.solid) ? <TerrainSurface item={item} field={field} wireframe={wireframe}/> :
       bank ? <StagingSceneryPlacements items={bank} live={false} low={detail==="low"} limitCityScenery={false}
         renderFallback={boat=><SceneryProxy item={boat}/>}/> :
       selected && isGrass(item) && !wireframe ? null :
       geographicTree && !ghost && !wireframe && !collisionOnly ? <GeographicTreePreview item={item} definition={geographicTree} low={detail === "low" && !forceDetail}/> :
       scenicProp(item) && !wireframe && !collisionOnly ? <ScenicProps items={[item]} local pine={item.piece!=="scenic-rock"} species={item.piece} broadleaf={item.piece==="street-tree"}/> :
       item.piece === "harbor-liner" && !wireframe && !collisionOnly && !ghost ?
       <HarborLiner item={{ ...item, position: [0, 0, 0], size: [1, 1, 1], yaw: 0 }} /> :
       item.piece==="coastal-road" && !wireframe && !collisionOnly ? <HarborStreet item={item}/> :
       item.piece==="coastal-building" && !wireframe && !collisionOnly && !ghost ?
       <HarborBuildings items={[{...item,position:[0,0,0],size:[1,1,1],yaw:0}]} fallback={parts}/> :
       item.piece===CARRIER && !collisionOnly && !wireframe && !ghost ? <BigEDocked fallback={<>{parts}</>}/> : item.piece===DESTROYER && !collisionOnly && !wireframe && !ghost ? <ArleighBurke fallback={<>{parts}</>}/> : item.piece===HAWAII_DOCKED && !collisionOnly && !wireframe && !ghost ? <HawaiiDocked fallback={<>{parts}</>}/> : item.piece===LOUISIANA_DOCKED && !collisionOnly && !wireframe && !ghost ? <LouisianaDocked fallback={<>{parts}</>}/> : streetProp(item.piece) && !collisionOnly && !wireframe && !ghost ?
        <StreetPropPreview piece={item.piece} fallback={parts}/> :
       stagingSceneryFor(item.piece) && !collisionOnly && !wireframe && !ghost ?
        <StagingSceneryMesh piece={item.piece} moored={isMooredMarinaBoat(item)} low={detail === "low"}
          fallback={isMooredMarinaBoat(item) ? <SceneryProxy item={item}/> : parts}/> : parts}
      {(aquarium || (!ghost && !wireframe && !collisionOnly && hasGeiselStructure(item))) && <CoastalLandmarkExterior item={item} local/>}
      {!!selectedSigns.length && !wireframe && !collisionOnly && !ghost && <WaterfrontSigns items={selectedSigns} local/>}
      {selected && (
        <mesh position={center} scale={extent} renderOrder={10}>
          <boxGeometry args={[1.025, 1.025, 1.025]} />
          <meshBasicMaterial
            color="#55caff"
            wireframe
            depthTest={false}
            transparent
            opacity={0.8}
          />
        </mesh>
      )}
    </>
  );
}
