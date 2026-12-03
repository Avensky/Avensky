import { useEffect, useMemo, type RefObject } from "react";
import { DataTexture, FloatType, RedFormat, Vector2, type BufferGeometry, type LineSegments, type ShaderMaterial } from "three";
import { coverSize, coverSpan, rainHeightField } from "./rainCover";
import { useWorldStore } from "../store/world/worldStore";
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
  varying vec3 pointOnStreak;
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
    pointOnStreak = cameraPosition + local;
    gl_Position = projectionMatrix * viewMatrix * vec4(pointOnStreak, 1.);
  }`;
const fragmentShader = `
  uniform sampler2D roofHeight;
  uniform vec2 roofOrigin;
  varying vec3 pointOnStreak;
  varying float alpha;
  void main() {
    // Clip the visible part of each streak, including one crossing a roof edge.
    vec2 uv = (pointOnStreak.xz - roofOrigin) / ${coverSpan.toFixed(1)};
    float above = texture2D(roofHeight, uv).r - pointOnStreak.y;
    if (above > 0. && above <= 120.) discard;
    gl_FragColor = vec4(.63, .78, .93, alpha);
    #include <colorspace_fragment>
  }`;

export function WorldRain({ rainRef }: { rainRef: RefObject<RainMesh | null> }) {
  const fast = useRenderSettingsStore(s => s.cityQuality === "fast");
  const seeds = useMemo(() => rainSeeds(fast ? 3200 : 6400), [fast]);
  const map = useWorldStore(s => s.map);
  const field = useMemo(() => rainHeightField(map), [map]);
  const uniforms = useMemo(() => ({
    seconds: { value: 0 }, wind: { value: new Vector2() }, rain: { value: 0 },
    roofOrigin: { value: new Vector2() },
    roofHeight: { value: new DataTexture(field.heights, coverSize, coverSize, RedFormat, FloatType) },
  }), [field]);
  useEffect(() => () => uniforms.roofHeight.value.dispose(), [uniforms]);
  return <lineSegments ref={rainRef} name="world-rain" frustumCulled={false} raycast={() => {}}
    onBeforeRender={(_renderer, _scene, camera, _geometry, material) => {
      if (!field.update(camera.position.x, camera.position.z)) return;
      const u = (material as ShaderMaterial).uniforms as typeof uniforms;
      u.roofOrigin.value.set(field.left, field.top);
      u.roofHeight.value.needsUpdate = true;
    }}>
    <bufferGeometry key={seeds.length}>
      <bufferAttribute attach="attributes-position" args={[seeds, 3]} />
    </bufferGeometry>
    <shaderMaterial transparent depthWrite={false} toneMapped={false}
      uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} />
  </lineSegments>;
}
