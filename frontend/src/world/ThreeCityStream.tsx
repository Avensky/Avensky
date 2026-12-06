import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Group, Vector3 } from "three";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument";
import { resolveCityViewDistance } from "./cityViewDistance";
import { indexCitySectors, nearbyCityObjects, sectorAt } from "./threeCityStreaming";

export function ThreeCityStream({layout,children}: {
  layout: WorldLayout;
  children: (visible: WorldLayout) => ReactNode;
}) {
  const camera = useThree(state=>state.camera);
  const quality = useRenderSettingsStore(s=>s.cityQuality);
  const viewDistance = useRenderSettingsStore(s=>s.cityViewDistance);
  const range = resolveCityViewDistance(quality,viewDistance);
  const index = useMemo(()=>indexCitySectors(layout.objects),[layout.objects]);
  const root = useRef<Group>(null);
  const point = useMemo(()=>new Vector3(),[]);
  const [sector,setSector] = useState(()=>[sectorAt(camera.position.x),sectorAt(camera.position.z)]);
  useFrame(()=>{
    if (!Number.isFinite(range) || !root.current) return;
    const local = root.current.worldToLocal(camera.getWorldPosition(point));
    const col=sectorAt(local.x),row=sectorAt(local.z);
    if (col!==sector[0] || row!==sector[1]) setSector([col,row]);
  });
  const visible=useMemo(()=>Number.isFinite(range)
    ? {...layout, objects:nearbyCityObjects(index,sector[0],sector[1],range)} : layout,
    [layout,index,range,sector]);
  return <group ref={root}>{children(visible)}</group>;
}
