import { useEffect, useMemo } from "react";
import { DoubleSide } from "three";
import { fittedCityBuildings, timesSquareFit } from "../models/timesSquareFit.mjs";
import { timesSquareGeometry } from "../models/timesSquareGeometry";

function useCitySurfaces(building?: string) {
  const surface = useMemo(() => timesSquareGeometry(building), [building]);
  useEffect(() => () => surface.geometry.dispose(), [surface]);
  return surface;
}

export function TimesSquareProxy() {
  const { geometry } = useCitySurfaces();
  const [width, height, depth] = timesSquareFit.source.size;
  return <mesh geometry={geometry} scale={[1 / width, 1 / height, 1 / depth]}>
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={.9}/>
  </mesh>;
}

function Highlight({ building }: { building: string }) {
  const { geometry } = useCitySurfaces(building);
  return <mesh geometry={geometry} renderOrder={2}>
    <meshBasicMaterial color="#ffbd42" transparent opacity={.65} side={DoubleSide}
      depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2}/>
  </mesh>;
}

export function TimesSquarePickSurfaces({ building, onPick }: { building: string; onPick: (id: string) => void }) {
  const { geometry, sections } = useCitySurfaces();
  // The preview uses source GLB units. Undo the survey's ground offset and
  // uniform scale exactly once to overlay the fitted triangles on the art.
  return <group position={timesSquareFit.source.origin} scale={1 / timesSquareFit.source.scale}>
    <mesh geometry={geometry} onClick={event => {
      if (event.button !== 0 || event.delta >= 5 || event.faceIndex == null) return;
      event.stopPropagation();
      const face = event.faceIndex;
      const hit = sections.find(section => face < section.endFace);
      onPick(hit && fittedCityBuildings.has(hit.id) ? hit.id : "");
    }}>
      <meshBasicMaterial visible={false} side={DoubleSide}/>
    </mesh>
    {building && <Highlight building={building}/>}
  </group>;
}
