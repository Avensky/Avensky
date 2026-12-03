import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import type { MeshStandardMaterial } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { weatherSchedule } from "../weather";
import { weatherField } from "../weatherShader";

// Reuse standard lighting, shadows, sky reflections and the local rain history.
// Sample at road vertices so the fragment cost is independent of the map size.
function materialSettings() {
  const clock = { value: 0 };
  const compile: MeshStandardMaterial["onBeforeCompile"] = shader => {
    shader.uniforms.roadClock = clock;
    shader.vertexShader = `
      uniform float roadClock;
      varying float wet;
      ${weatherField}
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec2 street = (modelMatrix * instanceMatrix * vec4(position, 1.)).xz;
      wet = max(normal.y, 0.) * (conditionsAt(street, roadClock).x +
        conditionsAt(street, roadClock - 10.).x + conditionsAt(street, roadClock - 20.).x) / 3.;
    `);
    shader.fragmentShader = "varying float wet;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        diffuseColor.rgb *= 1. - .32 * wet;
      `)
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .26, wet);
      `);
  };
  return { setTime(seconds: number) { clock.value = seconds % weatherSchedule; }, compile };
}

export function WetPavement() {
  const { setTime, compile } = useMemo(() => materialSettings(), []);
  useFrame(() => {
    setTime(vehiclePresentationSeconds(useNetworkStore.getState().snapshot));
  });
  return <meshStandardMaterial roughness={.9} metalness={.025} onBeforeCompile={compile} />;
}
