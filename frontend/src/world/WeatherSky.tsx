import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BackSide, Color, type Mesh, type ShaderMaterial, type SphereGeometry } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { weatherAt, weatherPeriod } from "./weather";
import { weatherField } from "./weatherShader";
import { daylight } from "./worldSkyLighting";

const vertexShader = `
  varying vec3 direction;
  void main() {
    direction = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }`;
const fragmentShader = `
  uniform vec3 horizon, zenith;
  ${weatherField}
  uniform float seconds, haze;
  varying vec3 direction;
  float hash(vec2 p) {
    // Integer octave multiples wrap after the front travels one full cycle.
    p.x = mod(p.x, 19.);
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
    vec2 above = cameraPosition.xz + ray.xz * (260. / max(.18, elevation));
    vec3 front = conditionsAt(above, seconds);
    vec2 p = vec2(dot(above, frontAxis) - seconds * frontSpeed,
                  dot(above, vec2(-frontAxis.y, frontAxis.x))) * (19. / (cycleLength * frontSpeed));
    float field = noise(p) * .57 + noise(p * 2.) * .29 + noise(p * 4.) * .14;
    float cover = smoothstep(.58 - front.y * .53, .89 - front.y * .46, field);
    vec3 sky = mix(horizon, zenith, smoothstep(0., .57, elevation));
    vec3 clouds = mix(vec3(.94, .97, 1.), vec3(.045, .061, .076), front.y) * (.5 + .8 * field);
    sky = mix(sky, clouds, cover * smoothstep(.0, .16, elevation));
    float curtain = front.x * (1. - smoothstep(.02, .24, elevation)) * (.35 + .4 * field);
    sky = mix(sky, vec3(.091, .131, .183), curtain * smoothstep(.0, .045, elevation));
    gl_FragColor = vec4(mix(sky, horizon, haze * haze), 1.);
    #include <colorspace_fragment>
  }`;

/** Far-depth sky runs only behind opaque scenery. Night retains the authored star field. */
export function WeatherSky() {
  const mesh = useRef<Mesh<SphereGeometry, ShaderMaterial>>(null);
  const uniforms = useMemo(() => ({
    horizon: { value: new Color() }, zenith: { value: new Color() },
    seconds: { value: 0 }, haze: { value: 0 },
  }), []);
  useFrame(({ camera }) => {
    if (!mesh.current) return;
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { cloud, fog } = weatherAt(time, camera.position.x, camera.position.z);
    const u = mesh.current.material.uniforms;
    daylight(u.horizon.value, cloud, u.zenith.value);
    u.seconds.value = time % weatherPeriod;
    u.haze.value = fog;
  });
  return <mesh ref={mesh} name="daylight-sky" frustumCulled={false} renderOrder={900} raycast={() => {}}>
    <sphereGeometry args={[1, 24, 16]} />
    <shaderMaterial side={BackSide} depthWrite={false} toneMapped={false}
      uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </mesh>;
}
