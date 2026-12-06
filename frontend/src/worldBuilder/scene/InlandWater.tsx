import { useFrame } from "@react-three/fiber";
import { useCallback, useMemo, useRef } from "react";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { DoubleSide, type MeshStandardMaterial } from "three";

// Keep the physical waterline flat. Both instanced rows and the selected
// editor piece sample ripples in metres, so there is no seam at a tile edge.
export function InlandWaterMaterial({ color = "#ffffff" }: { color?: string }) {
  const time = useRef({ value: 0 });
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ clock }) => {
    time.current.value = reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : clock.elapsedTime;
  });
  const compile = useCallback<MeshStandardMaterial["onBeforeCompile"]>(shader => {
    shader.uniforms.inlandTime = time.current;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `
      #include <common>
      varying vec3 inlandWorld;
      varying float inlandTop;
    `).replace("#include <project_vertex>", `
      #include <project_vertex>
      inlandTop = normal.y;
      vec4 inlandPoint = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        inlandPoint = instanceMatrix * inlandPoint;
      #endif
      inlandWorld = (modelMatrix * inlandPoint).xyz;
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
      #include <common>
      varying vec3 inlandWorld;
      varying float inlandTop;
      uniform float inlandTime;
    `).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      // Tile sides describe the water volume. At touching row boundaries
      // they would draw internal faces all the way across the surface.
      if (inlandTop < 0.9) discard;
      vec2 p = inlandWorld.xz;
      vec2 swellAxis = vec2(2.3, 1.6), rippleAxis = vec2(-4.1, 7.8);
      float drift = sin(dot(p, vec2(0.41, -0.26)) + inlandTime * 0.35);
      float a = dot(p, swellAxis) + drift + inlandTime * 0.70;
      float b = dot(p, rippleAxis) + 1.3 * drift - inlandTime * 1.18;
      // Fade each wavelength before it becomes smaller than a pixel.
      float coarse = cos(a) * (1.0 - smoothstep(0.7, 3.14, fwidth(a)));
      float fine = cos(b) * (1.0 - smoothstep(0.7, 3.14, fwidth(b)));
      vec2 tilt = normalize(swellAxis) * 0.065 * coarse + normalize(rippleAxis) * 0.036 * fine;
      normal = normalize(normal + mat3(viewMatrix) * vec3(tilt.x, 0.0, tilt.y));
      float grazing = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
      // Even a clear pond reflects more open sky when viewed edge-on.
      vec3 horizon = vec3(0.39, 0.52, 0.57);
      #ifdef USE_FOG
        horizon = fogColor;
      #endif
      diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.65, 0.86, 0.94), horizon, 0.48 * grazing);
      float distant = smoothstep(10.0, 65.0, length(vViewPosition));
      diffuseColor.a = mix(0.64, 0.99, max(grazing, distant));
    `);
  }, []);
  return <meshStandardMaterial color={color} roughness={.22} metalness={.04} side={DoubleSide} forceSinglePass transparent depthWrite={false}
    onBeforeCompile={compile} customProgramCacheKey={() => "inland-water"}/>;
}
