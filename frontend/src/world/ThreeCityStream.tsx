import { useWorldStore } from "../store/world/worldStore";
import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DoubleSide, Group, Vector3, type PerspectiveCamera, type OrthographicCamera } from "three";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument";
import { resolveCityViewDistance } from "./cityViewDistance";
import { indexCitySectors, isCitySkyline, nearbyCityObjects, sectorAt, threeCityRanges, visibleCityDistrict } from "./threeCityStreaming";
import { cityBackdrop } from "./cityBackdrop";
import { GrassCover } from "../worldBuilder/scene/GrassCover";
import { isGrass } from "../worldBuilder/generation/grass";
import { regionalGrassTiles } from "./regionalGrass";
import { MiniSanDiegoSurface } from "./MiniSanDiegoSurface";
import { CoastalPlanting } from "./CoastalPlanting";
import { isRegionalLand, isRegionalWater } from "./regionalSurfaceGeometry";
import { SouthBayGroundContext, southBayBroadGround } from "./southBayGreenResidency";

function setFarPlane(camera: PerspectiveCamera | OrthographicCamera, distance: number) {
  camera.far = distance;
  camera.updateProjectionMatrix();
}

export function ThreeCityStream({layout,showSkyline,children}: {
  showSkyline: boolean;
  layout: WorldLayout;
  children: (visible: WorldLayout) => ReactNode;
}) {
  const camera = useThree(state => state.camera);
  const quality = useRenderSettingsStore(s => s.cityQuality);
  const viewDistance = useRenderSettingsStore(s => s.cityViewDistance);
  const localRange = resolveCityViewDistance(quality, viewDistance);
  const touch = useMemo(() => window.matchMedia?.("(pointer: coarse)")?.matches ?? false, []);
  const [aerial,setAerial] = useState(false);
  const regionalTrial = useWorldStore(s => !!s.map?.regionalLand);
  const regionalModelOrder = useWorldStore(s => s.map?.regionalModels?.order);
  const regionalModelIds = useMemo(() => regionalModelOrder ? new Set(regionalModelOrder) : undefined,
    [regionalModelOrder]);
  const binational = layout.map_id === "binational_practice";
  const { skyline, clip } = threeCityRanges(localRange, viewDistance === "auto", touch, layout.map_id,aerial,regionalTrial);
  const surveyed = showSkyline && (layout.map_id === "mini_san_diego" || binational);
  const district = useMemo(() => surveyed ? { ...layout,
    objects: layout.objects.filter(item => !isRegionalLand(item) && !isRegionalWater(item) && !isGrass(item) &&
      (!item.model || !regionalModelIds || regionalModelIds.has(item.id)))
  } : layout, [layout, surveyed, regionalModelIds]);
  const grass = useMemo(() => surveyed ? regionalGrassTiles(layout.objects) : [], [surveyed, layout.objects]);
  const index = useMemo(() => indexCitySectors(district.objects), [district.objects]);
  const greenGround = useMemo(() => indexCitySectors(binational && surveyed ? southBayBroadGround(layout.objects) : []),
    [binational, surveyed, layout.objects]);
  const buildings = useMemo(() => district.objects.filter(isCitySkyline), [district.objects]);
  const root = useRef<Group>(null);
  const point = useMemo(() => new Vector3(), []);
  const [sector, setSector] = useState(() => [sectorAt(camera.position.x), sectorAt(camera.position.z)]);
  useLayoutEffect(() => {
    const original = camera.far;
    if (!showSkyline || clip <= original) return;
    setFarPlane(camera,clip);
    return () => setFarPlane(camera,original);
  }, [camera, clip, showSkyline]);
  useFrame(() => {
    if (!root.current) return;
    if (binational && viewDistance==="auto") {
      const high = camera.getWorldPosition(point).y > (aerial ? 240 : 320);
      if(high!==aerial) setAerial(high);
    }
    if (!grass.length && !Number.isFinite(localRange)) return;
    const local = root.current.worldToLocal(camera.getWorldPosition(point));
    const col = sectorAt(local.x), row = sectorAt(local.z);
    if (col !== sector[0] || row !== sector[1]) setSector([col, row]);
  });
  const visible = useMemo(() => Number.isFinite(localRange)
    ? {...district, objects: showSkyline
        ? visibleCityDistrict(index, buildings, sector[0], sector[1], localRange, skyline)
        : nearbyCityObjects(index, sector[0], sector[1], localRange)}
    : district, [district, index, buildings, localRange, skyline, sector, showSkyline]);
  const residentGreenGround = useMemo(() => nearbyCityObjects(greenGround,sector[0],sector[1],
    Number.isFinite(localRange) ? localRange : skyline), [greenGround,sector,localRange,skyline]);
  const farSurface = useMemo(() => showSkyline && skyline > localRange ? cityBackdrop(district.objects) : undefined,
    [district.objects, showSkyline, skyline, localRange]);
  useLayoutEffect(() => {
    farSurface?.update(new Set(visible.objects),sector[0],sector[1],skyline);
  }, [farSurface,visible.objects,sector,skyline]);
  useLayoutEffect(() => () => farSurface?.geometry.dispose(), [farSurface]);
  return <group ref={root}>
    {surveyed && <MiniSanDiegoSurface key={layout.map_id} objects={layout.objects} binational={binational} />}
    {surveyed && !aerial && <CoastalPlanting objects={layout.objects} regional={binational} />}
    {!aerial && grass.filter(tile => sector[0] >= tile.left-1 && sector[0] <= tile.right+1 &&
      sector[1] >= tile.top-1 && sector[1] <= tile.bottom+1).map(tile =>
      <GrassCover key={tile.key} objects={tile.objects} totalPatches={tile.totalPatches}/>)}
    {farSurface && <mesh geometry={farSurface.geometry} name="district-distant-ground">
      <meshStandardMaterial vertexColors roughness={1} side={DoubleSide}/>
    </mesh>}
    <SouthBayGroundContext.Provider value={residentGreenGround}>{children(visible)}</SouthBayGroundContext.Provider>
  </group>;
}
