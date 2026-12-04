import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import type { MeshStandardMaterial } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { weatherSchedule } from "../weather";
import { weatherField } from "../weatherShader";

// Reuse standard lighting, shadows, sky reflections and the local rain history.
// Sample at road vertices so the fragment cost is independent of the map size.
function materialSettings() {
  const clock = { value: 0 }, flow = { value: 0 };
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const compile: MeshStandardMaterial["onBeforeCompile"] = shader => {
    shader.uniforms.roadClock = clock;
    shader.uniforms.flowClock = flow;
    shader.vertexShader = `
      uniform float roadClock;
      varying float wet;
      varying vec4 drainage;
      ${weatherField}
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec2 street = (modelMatrix * instanceMatrix * vec4(position, 1.)).xz;
      vec3 grade = mat3(modelMatrix) * instanceMatrix[0].xyz;
      drainage = vec4(street, -grade.xz * grade.y / max(.001, dot(grade.xz,grade.xz)));
      wet = max(normal.y, 0.) * (conditionsAt(street, roadClock).x +
        conditionsAt(street, roadClock - 10.).x + conditionsAt(street, roadClock - 20.).x) / 3.;
    `);
    shader.fragmentShader = "varying float wet; varying vec4 drainage; uniform float flowClock;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        float film = 0.;
        if (wet > .01) {
          vec2 p = drainage.xy;
          float slope = length(drainage.zw);
          vec2 down = drainage.zw / max(.001,slope);
          float drain = smoothstep(.012,.085,slope);
          vec2 warp = p + .31*sin(p.yx*1.74) + .075*sin(p.yx*5.6 + p*.68);
          float hollow = .59*sin(dot(warp,vec2(1.83,.51))) * cos(warp.y*1.31);
          hollow += .26*sin(dot(warp,vec2(-.72,2.82))) + .22*cos(warp.x*4.3+warp.y*3.8);
          hollow += .105*sin(dot(p,vec2(8.3,-9.7))) + .064*cos(warp.y*19.+warp.x*8.);
          float pool = smoothstep(.81,.93,hollow + wet*.60);
          float along = dot(p,down), across = dot(p,vec2(-down.y,down.x));
          float channel = across*12. + 1.32*sin(across*3.7+along*.41) + .46*sin(along*2.2);
          float pulse = sin(along*5. - flowClock*6.2831853 + 2.*sin(across*7.));
          float stream = smoothstep(.78,.98,sin(channel)) * smoothstep(-.34,.28,hollow);
          film = wet * mix(pool, stream*(.46+.30*pulse) + pool*.17, drain);
        }
        diffuseColor.rgb *= 1. - .32 * wet - .16 * film;
        diffuseColor.rgb += vec3(.034,.05,.066) * film;
      `)
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor, .26, wet), .065, film);
      `);
  };
  function setTime(seconds: number) {
    clock.value = seconds % weatherSchedule;
    flow.value = reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : seconds % 60;
  }
  return { setTime, compile };
}

export function WetPavement() {
  const { setTime, compile } = useMemo(() => materialSettings(), []);
  useFrame(() => {
    setTime(vehiclePresentationSeconds(useNetworkStore.getState().snapshot));
  });
  return <meshStandardMaterial roughness={.9} metalness={.025} onBeforeCompile={compile} />;
}
