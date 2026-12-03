import { useMemo, type RefObject } from "react";
import { Vector2, type BufferGeometry, type LineSegments, type ShaderMaterial } from "three";
import { weatherPeriod } from "./weather";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";

export type RainMesh = LineSegments<BufferGeometry, ShaderMaterial>;

// Both endpoints share the same wrapped position. Otherwise a drop wrapping
// through the floor would draw a full-height streak for one frame.
function rainSeeds(count: number) {
  const seeds = new Float32Array(count * 6);
  let state = 271828;
  for (let i = 0; i < seeds.length; i += 6) {
    for (let j = 0; j < 3; j++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      seeds[i + j] = seeds[i + j + 3] = state / 4294967296;
    }
  }
  return seeds;
}

const vertexShader = `
  uniform float seconds, rain;
  uniform vec2 wind;
  varying float alpha;
  void main() {
    float tip = float(gl_VertexID % 2);
    // Whole falls per cycle prevent a visible jump when the global clock wraps.
    float speed = floor((15.1 + position.x * 6.) * ${weatherPeriod.toFixed(1)} / 26.) * 26. / ${weatherPeriod.toFixed(1)};
    vec3 span = vec3(42., 26., 42.);
    vec3 local = position * span - cameraPosition;
    local.y = mod(local.y - seconds * speed + 13., 26.) - 13.;
    vec2 drift = wind / speed;
    local.xz = mod(local.xz - local.y * drift + 21., 42.) - 21.;
    float distanceToEye = length(local);
    float fade = smoothstep(1.4, 4., distanceToEye) * (1. - smoothstep(12., 21., distanceToEye));
    alpha = fade * rain * mix(.06, .49, tip);
    float lengthM = (.24 + .30 * position.z) * tip;
    local.xz += drift * lengthM;
    local.y -= lengthM;
    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + local, 1.);
  }`;
const fragmentShader = `
  varying float alpha;
  void main() {
    gl_FragColor = vec4(.63, .78, .93, alpha);
    #include <colorspace_fragment>
  }`;

export function WorldRain({ rainRef }: { rainRef: RefObject<RainMesh | null> }) {
  const fast = useRenderSettingsStore(s => s.cityQuality === "fast");
  const seeds = useMemo(() => rainSeeds(fast ? 3200 : 6400), [fast]);
  const uniforms = useMemo(() => ({ seconds: { value: 0 }, wind: { value: new Vector2() }, rain: { value: 0 } }), []);
  return <lineSegments ref={rainRef} name="world-rain" frustumCulled={false} raycast={() => {}}>
    <bufferGeometry key={seeds.length}>
      <bufferAttribute attach="attributes-position" args={[seeds, 3]} />
    </bufferGeometry>
    <shaderMaterial transparent depthWrite={false} toneMapped={false}
      uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </lineSegments>;
}
