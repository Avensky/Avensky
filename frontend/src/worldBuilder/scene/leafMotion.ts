import type { Material } from "three";

// The per-instance matrix carries the same wind that inclines the crown.
// Only a frond or spray tip ripples. Roots and woody limbs stay registered to
// their authored transforms. Depth silhouettes receive the same deformation.
export function leafMotion(time: { value: number }): Material["onBeforeCompile"] {
  return shader => {
    shader.uniforms.canopyTime = time;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      attribute float leafFlex;
      uniform float canopyTime;
      varying float vLeafFlex;`).replace("#include <begin_vertex>", `#include <begin_vertex>
      vLeafFlex = leafFlex;
      float wind = length(instanceMatrix[1].xz) / max(.01, instanceMatrix[1].y);
      float wave = sin(canopyTime * 3.1 + dot(instanceMatrix[3].xz, vec2(.29,.14)) + position.y * 14.0 + position.x * 8.0);
      transformed.y += leafFlex * min(wind, .18) * wave * .12;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      varying float vLeafFlex;`).replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
      if (vLeafFlex > .0) normal *= faceDirection;`);
  };
}
