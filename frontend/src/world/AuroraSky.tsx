import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, BackSide, type Mesh, type ShaderMaterial, type SphereGeometry } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useNetworkStore } from "../store/session/networkStore";
import { auroraAt, auroraShader } from "./aurora";

const vertexShader = `
  varying vec3 direction;
  void main() {
    direction = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }`;
const fragmentShader = `
  varying vec3 direction;
  uniform float time, intensity;
  ${auroraShader}
  void main() {
    vec3 light = auroraLight(normalize(direction), time);
    gl_FragColor = vec4(light * intensity, 1.);
    #include <colorspace_fragment>
  }`;

/** One distant layer behind the existing stars. Skip the draw on quiet nights. */
export function AuroraSky({ night }: { night?: RefObject<number> }) {
  const sky = useRef<Mesh<SphereGeometry, ShaderMaterial>>(null);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const uniforms = useMemo(() => ({
    time: { value: 0 }, intensity: { value: 0 },
  }), []);
  useFrame(({ camera }) => {
    if (!sky.current) return;
    const darkness = night?.current ?? 1;
    if (darkness <= 0) {
      sky.current.visible = false;
      return;
    }
    const seconds = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const { intensity, time } = auroraAt(seconds, camera.position.x, camera.position.z);
    const brightness = intensity * darkness;
    sky.current.visible = brightness > .001;
    if (!sky.current.visible) return;
    const u = sky.current.material.uniforms;
    u.time.value = reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : time;
    u.intensity.value = brightness;
  });
  return <mesh ref={sky} name="night-aurora" frustumCulled={false} renderOrder={-101} raycast={() => {}}>
    <sphereGeometry args={[1, 24, 16]} />
    <shaderMaterial side={BackSide} transparent blending={AdditiveBlending} depthWrite={false} toneMapped={false}
      uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </mesh>;
}
