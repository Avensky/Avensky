import { ShaderChunk, type Material } from "three";

// Linear zoom with a bounded rate when ranks change, a tile arrives or the
// camera moves quickly. Distance is in metres. Time is in milliseconds.
export function detailWeight(metres:number, radius:number) {
  return Math.max(0,Math.min(1,(radius-metres)/(.32*radius)));
}

export function approachWeight(current:number,target:number,elapsed:number) {
  const step=Math.max(0,Math.min(elapsed,64))/280;
  return current+Math.max(-step,Math.min(step,target-current));
}

// Use Three's per-mesh instanceColor buffer as coverage data. Geometry,
// texture maps and alpha cutouts remain shared. Never tint the leaves.
// The two passes partition the same opaque pixels, including when reversing.
export function coverageMaterial(source:Material,far:boolean,arrival={value:1}) {
  const mat=source.clone();
  const prior=source.customProgramCacheKey();
  mat.customProgramCacheKey=()=>prior+(far?"-plant-card-v2":"-plant-mesh-v2");
  mat.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    shader.vertexShader="varying vec2 vPlantCoverage;\n"+shader.vertexShader.replace(
      "#include <color_vertex>",ShaderChunk.color_vertex.replace(/\binstanceColor\b/g,"vec3(1.0)")+
      "\n vPlantCoverage=instanceColor.rg;\n");
    shader.uniforms.plantArrival=arrival;
    shader.fragmentShader="uniform float plantArrival;\nvarying vec2 vPlantCoverage;\n"+shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",`#include <clipping_planes_fragment>
      float samplePlant=fract(52.982 * fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
      if (samplePlant >= plantArrival) discard;
      samplePlant /= max(plantArrival,0.00001);
      if (samplePlant >= vPlantCoverage.y || samplePlant ${far?"<":">="} vPlantCoverage.x) discard;`);
  };
  return mat;
}
