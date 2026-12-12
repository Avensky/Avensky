import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode } from "react";
import { PointLight, Vector3 } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { useWorldStore } from "../store/world/worldStore";
import { roadProfile } from "../worldBuilder/roads/roadProfiles";
import { lampStations } from "../worldBuilder/generation/highwayLamps";
import { brightness } from "../worldBuilder/scene/fixtureLighting";
import { streetLampPower } from "../worldBuilder/scene/streetLampPower";
import { StreetLamps, type LampBatch } from "./streetLampBatch";
import { nightAt } from "./nightSky";
import { weatherAt } from "./weather";

// Two unshadowed lights for the entire driving scene. Visible tiles register
// their actual lamp faces, including repeated tiles and neighborhood streaming.
export function StreetLampLighting({children}: {children: ReactNode}) {
  const power = useRef(0);
  const field = useMemo(() => ({batches: new Set<LampBatch>(), power}), []);
  const layout = useWorldStore(state => state.map?.authored_layout);
  const hasOutdoorLights = useMemo(() => layout?.objects.some(item =>
    item.piece === "downtown-signal-post" || roadProfile(item.piece)?.control==="signal" ||
    item.piece === "harbor-lamp" || item.piece === "lamp" || lampStations(item.piece).length > 0), [layout]);
  const first = useRef<PointLight>(null), second = useRef<PointLight>(null);
  const next = useRef(0);
  const scratch = useMemo(() => new Vector3(), []);
  const cameraPosition = useMemo(() => new Vector3(), []);
  const positions = useMemo(() => [new Vector3(), new Vector3()], []);
  useFrame(({camera, clock}) => {
    if (clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + .15;
    if (!first.current || !second.current) return;
    first.current.intensity = second.current.intensity = 0;
    if (!field.batches.size) return;

    const snapshot = useNetworkStore.getState().snapshot;
    const time = vehiclePresentationSeconds(snapshot);
    const map = useWorldStore.getState().map;
    camera.getWorldPosition(cameraPosition);
    const weather = weatherAt(time, cameraPosition.x, cameraPosition.z);
    power.current = streetLampPower(nightAt(map?.sky ?? "starry_night", map?.map_id, time), weather.cloud, weather.fog);
    if (!power.current) return;

    let near = 45 ** 2, far = near, firstPower = 0, secondPower = 0;
    for (const {mesh, faces, hidden} of field.batches) {
      if (!mesh.visible) continue;
      mesh.updateWorldMatrix(true, false);
      for (const face of faces) {
        if (hidden?.has(face.id)) continue;
        const hp = snapshot?.asset_health?.[face.key] ?? snapshot?.asset_health?.[face.source] ?? face.maxHp;
        if (hp <= 0) continue;
        scratch.fromArray(face.position).applyMatrix4(mesh.matrixWorld);
        const distance = scratch.distanceToSquared(cameraPosition);
        if (distance >= far) continue;
        const intensity = 90 * power.current * brightness(face, hp, time, true) * Math.min(1, (45 - Math.sqrt(distance)) / 12);
        if (distance < near) {
          far = near; near = distance;
          secondPower = firstPower; firstPower = intensity;
          positions[1].copy(positions[0]); positions[0].copy(scratch);
        } else {
          far = distance; secondPower = intensity; positions[1].copy(scratch);
        }
      }
    }
    first.current.position.copy(positions[0]); first.current.intensity = firstPower;
    second.current.position.copy(positions[1]); second.current.intensity = secondPower;
  }, -.1);
  return <StreetLamps.Provider value={field}>
    {children}
    {hasOutdoorLights && <>
      <pointLight ref={first} name="nearest-street-lamp" color="#ffe6ab" distance={18} intensity={0}/>
      <pointLight ref={second} name="second-street-lamp" color="#ffe6ab" distance={18} intensity={0}/>
    </>}
  </StreetLamps.Provider>;
}
