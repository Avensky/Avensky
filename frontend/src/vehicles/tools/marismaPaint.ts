import type { MeshStandardMaterial } from "three";

// Both EK9 exports use the same local coordinates on the door, quarter
// and rubbing strip. Project one mirrored design across their UV seams.
export function marismaPaint(paint: MeshStandardMaterial) {
  paint.customProgramCacheKey = () => "marisma-undertow";
  paint.onBeforeCompile = shader => {
    const varying = "varying vec3 marismaPoint;\n";
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nmarismaPoint = position;");
    shader.fragmentShader = varying + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      #ifndef AV_MARISMA_SOLID
      {
        vec3 p = marismaPoint;
        float x = abs(p.x);
        float t = smoothstep(-.84, 1.58, p.z);
        float crest = .184 + .49 * t;
        float keel = .184 - .035 * smoothstep(-.84, -.17, p.z) + .525 * smoothstep(.13, 1.58, p.z);
        float width = max(crest - keel, 0.);
        float d = crest - p.y;
        float aa = max(.0005, .55 * fwidth(d));
        float flank = smoothstep(.70, .76, x) * smoothstep(0., .008, width);
        float stripe = smoothstep(-aa, aa, min(d, width - d));
        float ivory = 1. - smoothstep(-aa, aa, d - .36 * width);
        float pin = smoothstep(-aa, aa, min(-d - .012, d + .025))
                  * smoothstep(-.6, .28, p.z) * (1. - smoothstep(1.28, 1.55, p.z));
        vec3 ink = vec3(.004, .018, .05);
        vec3 pearl = vec3(.91, .93, .81);
        vec3 copper = vec3(.95, .32, .085);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(ink, pearl, ivory), flank * stripe);
        diffuseColor.rgb = mix(diffuseColor.rgb, copper, flank * pin);
      }
      #endif
    `);
  };
}
