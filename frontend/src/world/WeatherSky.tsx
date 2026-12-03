import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BackSide, Color, type Mesh, type ShaderMaterial, type SphereGeometry } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { weatherAt, weatherPeriod } from "./weather";

// Linear colors also used by the water reflection and the distance fog.
const clear = new Color("#b9d7e7"), overcast = new Color("#637381");
const blue = new Color("#397ec1"), slate = new Color("#233241");
export function daylight(horizon: Color, cloud: number, zenith?: Color) {
  horizon.copy(clear).lerp(overcast, Math.sqrt(cloud));
  zenith?.copy(blue).lerp(slate, Math.sqrt(cloud));
}

const vertexShader = `
  varying vec3 direction;
  void main() {
    direction = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }`;
const fragmentShader = `
  uniform vec3 horizon, zenith;
  uniform float cloud, phase, haze;
  varying vec3 direction;
  float hash(vec2 p) {
    vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
    h += dot(h, h.yzx + 33.33);
    return fract((h.x + h.y) * h.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
               mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
  }
  void main() {
    vec3 ray = normalize(direction);
    float elevation = max(0., ray.y);
    vec2 p = ray.xz / (.16 + elevation) * 1.65 + vec2(cos(phase), sin(phase)) * 1.7;
    float field = noise(p) * .57 + noise(p * 2.13) * .29 + noise(p * 4.31) * .14;
    float cover = smoothstep(.58 - cloud * .53, .89 - cloud * .46, field);
    vec3 sky = mix(horizon, zenith, smoothstep(0., .57, elevation));
    vec3 clouds = mix(vec3(.94, .97, 1.), vec3(.045, .061, .076), cloud) * (.5 + .8 * field);
    sky = mix(sky, clouds, cover * smoothstep(.0, .16, elevation));
    gl_FragColor = vec4(mix(sky, horizon, haze * haze), 1.);
    #include <colorspace_fragment>
  }`;

/** Far-depth sky runs only behind opaque scenery. Night retains the authored star field. */
export function WeatherSky() {
  const mesh = useRef<Mesh<SphereGeometry, ShaderMaterial>>(null);
  const uniforms = useMemo(() => ({
    horizon: { value: new Color() }, zenith: { value: new Color() },
    cloud: { value: 0 }, phase: { value: 0 }, haze: { value: 0 },
  }), []);
  useFrame(() => {
    if (!mesh.current) return;
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { cloud, fog } = weatherAt(time);
    const u = mesh.current.material.uniforms;
    daylight(u.horizon.value, cloud, u.zenith.value);
    u.cloud.value = cloud;
    u.phase.value = (time % weatherPeriod) * 2 * Math.PI / weatherPeriod;
    u.haze.value = fog;
  });
  return <mesh ref={mesh} name="daylight-sky" frustumCulled={false} renderOrder={900} raycast={() => {}}>
    <sphereGeometry args={[1, 24, 16]} />
    <shaderMaterial side={BackSide} depthWrite={false} toneMapped={false}
      uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </mesh>;
}
