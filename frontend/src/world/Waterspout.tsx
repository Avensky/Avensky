import { useContext, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MathUtils, type Mesh, type PlaneGeometry, type ShaderMaterial } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useNetworkStore } from "../store/session/networkStore";
import { useWorldStore } from "../store/world/worldStore";
import { cloudNoise } from "./cloudNoise";
import { StormFlashContext } from "./stormFlash";
import { waterspoutAt, waterspoutSite } from "./waterspoutTrack";

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

// One upright, depth-tested plane. Sample the same noise at three scales
// around the funnel, then let the condensation descend toward the spray.
const fragmentShader = `
  uniform sampler2D clouds;
  uniform float age, strength, opacity, flash, daylight;
  varying vec2 vUv;
  void main() {
    float h = vUv.y;
    float bend = h * (.056 * sin(h * 6. + age * .27) - .087);
    float x = vUv.x - .5 - bend;
    float width = .023 + .021 * h + .28 * h * h * h;
    float s = x / width;
    vec2 p = vec2(.19 * s + .061 * age - .74 * h, h * 2.3 - .15 * s - .057 * age);
    float mass = texture2D(clouds, p).r;
    float folds = texture2D(clouds, p * vec2(1.8, 3.3) + age * .035).r;
    float wisps = texture2D(clouds, p * 7.1 - age * .05).r;
    float billow = mass * .55 + folds * .29 + wisps * .16;
    float d = abs(s + (mass - .5) * .6);
    float tube = 1. - smoothstep(.24, 1.33, d + (.52 - billow) * 1.9);
    tube *= smoothstep(-.11, .07, h - .65 * (1. - strength)) * (1. - smoothstep(.64, 1., h));
    float rim = smoothstep(-.48, .9, s) * .55 + .45 * min(d, 1.);
    float tint = clamp((billow - .50) * 1.7 + .68 * rim + .04, 0., 1.);
    vec3 color = mix(vec3(.009, .017, .026), vec3(.21, .27, .32), tint);

    // Sample the spray across the plane. Mapping it through the funnel's narrow
    // stem would make a row of sharp streaks at the waterline.
    float mist = texture2D(clouds, vec2(x * 4.5 - age * .1, h * 3. - age * .24)).r;
    float spray = 1. - smoothstep(.06, 1., length(vec2(x * 5.3, h * 6.8)) + (.5 - mist) * .54);
    spray *= strength * strength * (.43 + .57 * mist);
    color = mix(color, vec3(.41, .52, .62), spray);
    color = color * daylight + flash * vec3(.32, .41, .54) * (.32 + rim);
    float alpha = max(tube, spray) * smoothstep(0., .016, h) * strength * opacity;
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`;

export function Waterspout() {
  const map = useWorldStore(s => s.map);
  const site = useMemo(() => waterspoutSite(map), [map]);
  return site ? <Funnel site={site} day={map?.sky === "foggy_day"} /> : null;
}

function Funnel({ site, day }: { site: NonNullable<ReturnType<typeof waterspoutSite>>; day: boolean }) {
  const mesh = useRef<Mesh<PlaneGeometry, ShaderMaterial>>(null);
  const flash = useContext(StormFlashContext);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const uniforms = useMemo(() => ({
    age: { value: 0 }, strength: { value: 0 }, opacity: { value: 0 }, flash: { value: 0 },
    daylight: { value: 1 }, clouds: { value: cloudNoise() },
  }), []);
  useEffect(() => () => uniforms.clouds.value.dispose(), [uniforms]);
  useFrame(({ camera }) => {
    const plane = mesh.current;
    if (!plane) return;
    const spout = waterspoutAt(site, vehiclePresentationSeconds(useNetworkStore.getState().snapshot));
    plane.visible = false;
    if (!spout) return;
    const dx = camera.position.x - spout.x, dz = camera.position.z - spout.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 20 || distance > 900) return;
    plane.visible = true;
    plane.rotation.y = Math.atan2(dx, dz);
    plane.position.set(spout.x, spout.y + 51, spout.z);
    const still = reduced?.matches || usePreferencesStore.getState().reducedMotion;
    const u = plane.material.uniforms;
    u.age.value = still ? 0 : spout.age;
    u.strength.value = spout.strength;
    u.opacity.value = MathUtils.smoothstep(distance, 20, 70)
      * (1 - MathUtils.smoothstep(distance, 270, 900)) * .94;
    u.flash.value = still ? 0 : flash?.current.level ?? 0;
    u.daylight.value = day ? 1 : .08;
  });
  return <mesh ref={mesh} name="offshore-waterspout" visible={false} raycast={() => {}}>
    <planeGeometry args={[180, 102]} />
    <shaderMaterial uniforms={uniforms} transparent depthWrite={false} toneMapped={false}
      vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </mesh>;
}
