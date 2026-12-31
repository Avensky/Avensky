import { daytimeSun, type WorldSun } from "./sunlight";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { BackSide, Color, Vector3, type Mesh, type ShaderMaterial, type SphereGeometry } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { cloudNoise } from "./cloudNoise";
import type { StormFlash } from "./stormFlash";
import { weatherSchedule } from "./weather";
import { afterRain } from "./landscapeWeather";
import { skyFragment } from "./skyShader";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { daylight } from "./worldSkyLighting";
import type { visibilityAt } from "./visibility";
import { skySunTransmission } from "./skySunTransmission";

const vertexShader = `
  varying vec3 direction;
  void main() {
    direction = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }`;

/** Far-depth sky runs only behind opaque scenery. Night retains the authored star field. */
export function WeatherSky({ flash, night, visibility, sun, sunTransmissionRef }: {
  flash: RefObject<StormFlash>; night: RefObject<number>; visibility: RefObject<ReturnType<typeof visibilityAt> | null>;
  sun: RefObject<WorldSun>;
  sunTransmissionRef: RefObject<number>;
}) {
  const fast = useRenderSettingsStore(s => s.cityQuality === "fast");
  const mesh = useRef<Mesh<SphereGeometry, ShaderMaterial>>(null);
  const uniforms = useMemo(() => ({
    horizon: { value: new Color() }, zenith: { value: new Color() },
    sunDirection: { value: new Vector3(...daytimeSun) }, sunVisibility: { value: 0 },
    coastSunset: { value: 0 }, night: { value: 0 }, localCloud: { value: 0 }, sceneHorizon: { value: new Color() },
    seconds: { value: 0 }, haze: { value: 0 }, horizonBand: { value: .065 }, clearing: { value: 0 }, afterShower: { value: 0 },
    clouds: { value: cloudNoise() }, strike: { value: new Vector3() },
  }), []);
  useEffect(() => () => uniforms.clouds.value.dispose(), [uniforms]);
  useFrame(({ scene, camera }) => {
    if (!mesh.current || !visibility.current) return;
    // A clear night uses just stars and the aurora. Transition from the
    // existing background without adding a permanent draw to night worlds.
    mesh.current.visible = night.current < 1 || visibility.current.cloud > 0 || flash.current.level > 0;
    if (!mesh.current.visible) return;
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { cloud, fog } = visibility.current;
    const u = mesh.current.material.uniforms;
    daylight(u.horizon.value, cloud, u.zenith.value);
    u.night.value = night.current;
    u.coastSunset.value = sun.current.sunset;
    u.sunDirection.value.fromArray(sun.current.direction);
    u.sunVisibility.value = sun.current.visibility;
    sunTransmissionRef.current = fast || sun.current.visibility < .001 ? 0 : skySunTransmission(
      uniforms.clouds.value.image, time, camera.position, sun.current.direction,
      visibility.current.haze, visibility.current.horizonBand);
    u.localCloud.value = cloud;
    if (scene.background instanceof Color) u.sceneHorizon.value.copy(scene.background);
    u.afterShower.value = afterRain(time, camera.position.x, camera.position.z, night.current);
    u.seconds.value = time % weatherSchedule;
    u.haze.value = visibility.current.haze;
    u.horizonBand.value = visibility.current.horizonBand;
    // Warm rim light peaks as the fog breaks. Rain and storm have enough
    // cloud cover to keep it suppressed while the front is overhead.
    u.clearing.value = 4 * fog * (1 - fog) * Math.max(0, 1 - cloud * 1.6);
    u.strike.value.set(flash.current.x, flash.current.z, flash.current.level);
  }, -.05);
  return <mesh ref={mesh} name="weather-sky" frustumCulled={false} renderOrder={900} raycast={() => {}}>
    <sphereGeometry args={[1, 24, 16]} />
    <shaderMaterial key={fast ? "fast" : "detailed"} side={BackSide} depthWrite={false} toneMapped={false}
      uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fast ? "#define FAST_SKY\n" + skyFragment : skyFragment} />
  </mesh>;
}
