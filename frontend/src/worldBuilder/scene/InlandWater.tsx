import { useFrame } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { DoubleSide, Vector4, type MeshStandardMaterial } from "three";
import type { RiverFlow } from "../generation/riverFlow";

// Keep the physical waterline flat. Both instanced rows and the selected
// editor piece sample ripples in metres, so there is no seam at a tile edge.
export function InlandWaterMaterial({ color = "#ffffff", flow }: { color?: string; flow?:RiverFlow }) {
  const time = useRef({ value: 0 });
  const channel=useMemo(()=>({
    riverStart:{value:new Vector4(0,0,0,0)}, riverEnd:{value:new Vector4(0,0,0,0)},
    riverTangent:{value:new Vector4(0,0,0,0)}, riverBand:{value:new Vector4(0,0,0,0)},
  }),[]);
  useLayoutEffect(()=>{
    channel.riverStart.value.fromArray(flow?.start ?? [0,0,0,0]);
    channel.riverEnd.value.fromArray(flow?.end ?? [0,0,0,0]);
    channel.riverTangent.value.fromArray(flow?.tangent ?? [0,0,0,0]);
    channel.riverBand.value.fromArray(flow?.band ?? [0,0,0,0]);
  },[channel,flow]);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ clock }) => {
    time.current.value = reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : clock.elapsedTime;
  });
  const compile = useCallback<MeshStandardMaterial["onBeforeCompile"]>(shader => {
    shader.uniforms.inlandTime = time.current;
    Object.assign(shader.uniforms,channel);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `
      #include <common>
      varying vec3 inlandWorld;
      varying float inlandTop;
      varying vec4 riverFrame;
      varying vec2 riverDirection, riverPoint;
      #ifdef USE_INSTANCING
        attribute vec4 riverStart, riverEnd, riverTangent, riverBand;
      #else
        uniform vec4 riverStart, riverEnd, riverTangent, riverBand;
      #endif
    `).replace("#include <project_vertex>", `
      #include <project_vertex>
      inlandTop = normal.y;
      vec4 inlandPoint = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        inlandPoint = instanceMatrix * inlandPoint;
      #endif
      inlandWorld = (modelMatrix * inlandPoint).xyz;
      // Batch coordinates precede the world tile translation; a selected
      // editor piece instead has its own transform in modelMatrix.
      #ifdef USE_INSTANCING
        riverPoint = inlandPoint.xz;
      #else
        riverPoint = inlandWorld.xz;
      #endif
      float riverT = clamp((dot(riverPoint, riverBand.xy) - riverBand.z) / max(.001, riverBand.w), 0., 1.);
      riverFrame = mix(riverStart, riverEnd, riverT);
      riverDirection = mix(riverTangent.xy, riverTangent.zw, riverT);
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
      #include <common>
      varying vec3 inlandWorld;
      varying float inlandTop;
      uniform float inlandTime;
      varying vec4 riverFrame;
      varying vec2 riverDirection, riverPoint;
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
      float riffle = 0., shallow = 0., riverGlint = 0.;
      if (riverFrame.w > .001) {
        vec2 downstream = normalize(riverDirection);
        vec2 across = vec2(downstream.y, -downstream.x);
        float crossChannel = dot(riverPoint - riverFrame.xy, across);
        float distance = riverFrame.z;
        shallow = smoothstep(.52, .96, abs(crossChannel) / riverFrame.w);
        float narrow = 1. - smoothstep(10., 18., riverFrame.w);
        // Short shallow runs interrupt long, quiet pools. The distance and
        // frame agree on both sides of every strip, including around bends.
        riffle = pow(max(0., sin(distance * .075 + sin(distance * .017) * 1.5)), 8.);
        riffle *= (.26 + .74 * narrow) * (.55 + .45 * shallow);
        float a = distance * 2.2 + sin(crossChannel * .48) * .4 - inlandTime * 2.6;
        float b = distance * 6.7 - crossChannel * 1.1 + sin(distance * .27) * .6 - inlandTime * 5.1;
        float large = cos(a) * (1. - smoothstep(.7, 3.14, fwidth(a)));
        float small = cos(b) * (1. - smoothstep(.7, 3.14, fwidth(b)));
        tilt = downstream * large * (.023 + .017 * narrow + .065 * riffle)
          + across * small * (.010 + .035 * riffle);
        riverGlint = pow(max(0., large * small), 5.) * riffle;
        roughnessFactor = .18 + .16 * riffle;
      }
      normal = normalize(normal + mat3(viewMatrix) * vec3(tilt.x, 0.0, tilt.y));
      float grazing = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
      // Even a clear pond reflects more open sky when viewed edge-on.
      vec3 horizon = vec3(0.39, 0.52, 0.57);
      #ifdef USE_FOG
        horizon = fogColor;
      #endif
      diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.65, 0.86, 0.94), horizon, 0.48 * grazing);
      if (riverFrame.w > .001) {
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.11, .15, .10), shallow * .26 * (1. - grazing));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .65, .61), riverGlint * .10);
      }
      float distant = smoothstep(10.0, 65.0, length(vViewPosition));
      diffuseColor.a = mix(0.64, 0.99, max(grazing, distant));
    `);
  }, [channel]);
  return <meshStandardMaterial color={color} roughness={.22} metalness={.04} side={DoubleSide} forceSinglePass transparent depthWrite={false}
    onBeforeCompile={compile} customProgramCacheKey={() => "inland-water-flow-2"}/>;
}
