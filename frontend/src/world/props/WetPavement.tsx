import type { MeshStandardMaterial } from "three";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import { pavementFinish, usePavementWeather } from "./pavementWeather";
import { useWetStreetReflection, type StreetMirrorSource } from "./useWetStreetReflection";

type Compile = MeshStandardMaterial["onBeforeCompile"];

export function WetPavement({surface, scanned, packed, street}: {scanned?: boolean; packed?: boolean; surface?: Compile; street?: StreetMirrorSource} = {}) {
  const weather = usePavementWeather(true)!;
  const allowMirror = useRenderSettingsStore(s => s.reflections && !s.lowDetail && s.cityQuality !== "fast");
  const reflection = useWetStreetReflection(allowMirror ? street : undefined);
  const finish = pavementFinish(weather, surface);
  const key = (packed ? "wet-asphalt-scan" : scanned ? "wet-asphalt-photo" : surface ? "wet-asphalt" : "wet-pavement") + (reflection ? "-mirror" : "");
  return <meshStandardMaterial key={key} roughness={.9} metalness={.025}
    onBeforeCompile={reflection ? pavementFinish(finish, reflection) : finish} customProgramCacheKey={() => key}/>;
}
