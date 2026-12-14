import { runoffFor } from "./roadWater";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Points, ShaderMaterial } from "three";
import { useFleetPoseReader, vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useWorldStore } from "../store/world/worldStore";
import { rainCover } from "./rainCover";
import { spinning, sprayCandidates, TireSprayPool } from "./tireSprayPool";
import { roadWetness } from "./weather";
import { surfaceWeatherAt, tornadoSite } from "./tornadoTrack";
import { nightAt } from "./nightSky";
import { vertexShader, fragmentShader } from "./tireParticleShader";

export function TireSpray() {
  const fast = useRenderSettingsStore(s => s.cityQuality === "fast");
  const map = useWorldStore(s => s.map);
  const fall = useMemo(() => runoffFor(map), [map]);
  const sheltered = useMemo(() => rainCover(map), [map]);
  const pool = useMemo(() => new TireSprayPool(fast), [fast]);
  useEffect(() => () => pool.dispose(), [pool]);
  const material = useMemo(() => ({
    seconds: { value: 0 }, pixels: { value: 1 }, light: { value: 1 },
  }), []);
  const spray = useRef<Points<TireSprayPool, ShaderMaterial>>(null);
  const read = useFleetPoseReader();

  useFrame(({ camera, size, viewport }) => {
    const field = spray.current;
    if (!field) return;
    const { snapshot, connected, room_id } = useNetworkStore.getState();
    if (!connected || !snapshot || (snapshot.received_at_ms !== undefined &&
        performance.now() - snapshot.received_at_ms > 250)) {
      field.visible = false;
      pool.beginSample(null, 0);
      return;
    }
    const now = vehiclePresentationSeconds(snapshot);
    if (pool.beginSample(room_id, now)) {
      for (const { id } of sprayCandidates(snapshot.entities, camera.position, pool.carLimit)) {
        const pose = read(id);
        if (!pose) continue;
        const [x, y, z] = pose.position;
        const rain = roadWetness(now, x, z);
        const nearStream = fall && Math.abs(y-fall.y) <= 5 && Math.hypot(x-fall.x,z-fall.z) <= 40;
        const wet = rain > .01 && !sheltered(x, y, z) ? rain : 0;
        if (!wet && !nearStream && !spinning(pose)) continue;
        const wind = surfaceWeatherAt(tornadoSite(map), now, x, z, y, map);
        pool.emit(pose, wet, wind.windX, wind.windZ, fall);
      }
    }
    field.visible = pool.active(now);
    if (field.visible) {
      field.material.uniforms.seconds.value = now;
      field.material.uniforms.pixels.value = size.height * viewport.dpr * .5;
      field.material.uniforms.light.value = .8 - .64 * nightAt(map?.sky ?? "starry_night", map?.map_id, now);
    }
  });

  return <points ref={spray} name="tire-spray" geometry={pool} frustumCulled={false} raycast={() => {}}>
    <shaderMaterial uniforms={material} vertexShader={vertexShader} fragmentShader={fragmentShader}
      transparent depthWrite={false} toneMapped={false} />
  </points>;
}
