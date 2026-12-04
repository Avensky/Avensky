import { runoffFor } from "./roadWater";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Points, ShaderMaterial } from "three";
import { useFleetPoseReader, vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useWorldStore } from "../store/world/worldStore";
import { rainCover } from "./rainCover";
import { sprayCandidates, TireSprayPool } from "./tireSprayPool";
import { roadWetness } from "./weather";
import { surfaceWeatherAt, tornadoSite } from "./tornadoTrack";
import { nightAt } from "./nightSky";

const vertexShader = `
  attribute vec3 velocity;
  attribute vec2 birth;
  uniform float seconds, pixels;
  varying float opacity;
  void main() {
    float age = seconds - birth.x;
    float life = age / .46;
    vec3 p = position + velocity * age;
    p.y -= 4.905 * age * age;
    vec4 v = viewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * v;
    bool mist = gl_VertexID % 3 != 0;
    float size = mist ? .24 + .92 * life : .026;
    gl_PointSize = clamp(size * pixels * projectionMatrix[1][1] / max(1., -v.z), 1., 92.);
    float fade = smoothstep(1.2, 3., -v.z) * (1. - smoothstep(32., 55., -v.z));
    opacity = (mist ? .14 : .44) * birth.y * fade * (1. - smoothstep(.04, 1., life));
    if (life >= 1. || life < 0.) gl_Position = vec4(2., 2., 2., 1.);
  }`;

const fragmentShader = `
  varying float opacity;
  uniform float light;
  void main() {
    vec2 d = gl_PointCoord * 2. - 1.;
    float blur = max(0., 1. - dot(d,d));
    gl_FragColor = vec4(vec3(.68, .81, .89) * light, opacity * blur * blur);
    #include <colorspace_fragment>
  }`;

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
        const wet = roadWetness(now, x, z);
        if ((wet <= .01 && (!fall || Math.abs(y-fall.y) > 5 || Math.hypot(x-fall.x,z-fall.z) > 40)) || sheltered(x, y, z)) continue;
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
