import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DoubleSide, Group, Vector3, type PerspectiveCamera, type OrthographicCamera } from "three";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument";
import { resolveCityViewDistance } from "./cityViewDistance";
import { indexCitySectors, isCitySkyline, nearbyCityObjects, sectorAt, threeCityRanges, visibleCityDistrict } from "./threeCityStreaming";
import { cityBackdrop } from "./cityBackdrop";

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
  const { skyline, clip } = threeCityRanges(localRange, viewDistance === "auto", touch);
  const index = useMemo(() => indexCitySectors(layout.objects), [layout.objects]);
  const buildings = useMemo(() => layout.objects.filter(isCitySkyline), [layout.objects]);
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
    if (!Number.isFinite(localRange) || !root.current) return;
    const local = root.current.worldToLocal(camera.getWorldPosition(point));
    const col = sectorAt(local.x), row = sectorAt(local.z);
    if (col !== sector[0] || row !== sector[1]) setSector([col, row]);
  });
  const visible = useMemo(() => Number.isFinite(localRange)
    ? {...layout, objects: showSkyline
        ? visibleCityDistrict(index, buildings, sector[0], sector[1], localRange, skyline)
        : nearbyCityObjects(index, sector[0], sector[1], localRange)}
    : layout, [layout, index, buildings, localRange, skyline, sector, showSkyline]);
  const farSurface = useMemo(() => showSkyline && skyline > localRange ? cityBackdrop(layout.objects) : undefined,
    [layout.objects, showSkyline, skyline, localRange]);
  useLayoutEffect(() => {
    farSurface?.update(new Set(visible.objects),sector[0],sector[1],skyline);
  }, [farSurface,visible.objects,sector,skyline]);
  useLayoutEffect(() => () => farSurface?.geometry.dispose(), [farSurface]);
  return <group ref={root}>
    {farSurface && <mesh geometry={farSurface.geometry} name="district-distant-ground">
      <meshStandardMaterial vertexColors roughness={1} side={DoubleSide}/>
    </mesh>}
    {children(visible)}
  </group>;
}
