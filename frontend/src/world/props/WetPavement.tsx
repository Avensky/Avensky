import type { MeshStandardMaterial } from "three";
import { pavementFinish, usePavementWeather } from "./pavementWeather";

type Compile = MeshStandardMaterial["onBeforeCompile"];

export function WetPavement({surface,scanned}:{scanned?:boolean;surface?:Compile}={}) {
  const weather = usePavementWeather(true)!;
  return <meshStandardMaterial roughness={.9} metalness={.025} onBeforeCompile={pavementFinish(weather, surface)}
    customProgramCacheKey={()=>scanned?"wet-asphalt-photo":surface?"wet-asphalt":"wet-pavement"}/>;
}
