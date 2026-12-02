import type { MeshStandardMaterial } from "three";
import { curlyBorder, curlyEdgeUniform, isCurlyCut } from "./curlyScalp.ts";

// Offsets use Vesper's glTF bind space, before the head and upper spine turn.
const freeLocks: Readonly<Record<string, string | undefined>> = {
  Curly_01: `
    float nape = (1.0 - smoothstep(1.39, 1.51, position.y))
               * (1.0 - smoothstep(-0.102, -0.055, position.z));
    // The lowest tips fall over Vesper’s shoulder. Taper their inward travel there.
    nape *= mix(0.48, 1.0, smoothstep(1.39, 1.435, position.y));
    transformed.z += 0.022 * nape;
    transformed.y -= 0.004 * nape;
  `,
  Curly_02: `
    float tail = 1.0 - smoothstep(-0.172, -0.085, position.z);
    transformed.y -= 0.025 * tail;
    transformed.z += 0.013 * tail;
  `,
  Curly_03: `
    float fringe = (1.0 - smoothstep(-0.089, -0.047, position.x))
                 * smoothstep(0.042, 0.093, position.z);
    transformed.x += 0.006 * fringe;
    transformed.y -= 0.005 * fringe;
    transformed.z -= 0.004 * fringe;
  `,
};

export function fitCurlyCards(cut: string, material: MeshStandardMaterial, newScalp = false, contact?: number[]) {
  const drape = Object.hasOwn(freeLocks, cut) ? freeLocks[cut] : undefined;
  if (!drape || !isCurlyCut(cut) || material.map?.channel !== 3) return;
  const shortSides = !newScalp && cut !== "Curly_01";
  const previous = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + "|curly-fit-" + cut + (newScalp ? "-traced" : "") + (contact ? "-contact" : "");
  material.roughness = newScalp ? Math.min(material.roughness, 0.60) : Math.max(material.roughness, 0.78);
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.vertexShader = "varying vec3 vCurlyEnvelope;\n" + shader.vertexShader
      .replace("#include <defaultnormal_vertex>", `
        #include <defaultnormal_vertex>
        vec3 outward = position - vec3(0.0, 1.565, 0.009);
        outward.y = max(0.0, outward.y) * 0.69;
        outward.z *= 0.78;
        outward = normalize(outward + vec3(0.0, 0.0001, 0.0));
        vec3 litDirection = outward;
        #ifdef USE_SKINNING
          litDirection = mat3(skinMatrix) * outward;
        #endif
        vCurlyEnvelope = normalMatrix * litDirection;
      `)
      .replace("#include <begin_vertex>", `
        #include <begin_vertex>
        ${drape}
        ${shortSides ? `
          // The short temple and nape wisps occupy the lower strip of this atlas.
          transformed -= 0.0017 * outward * smoothstep(0.67, 0.76, vMapUv.y);
        ` : ""}
      `);
    shader.fragmentShader = "varying vec3 vCurlyEnvelope;\n" + shader.fragmentShader
      .replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        // Thin cards show both faces. Keep their curl relief with a shared outer light direction.
        vec3 envelope = normalize(vCurlyEnvelope);
        float inward = max(0.0, -dot(normal, envelope));
        normal = normalize(normal + envelope * (0.22 + 0.62 * inward));
      `);
    if (newScalp) {
      shader.uniforms.curlyEdge = contact ? { value: contact } : curlyEdgeUniform(cut);
      shader.fragmentShader = curlyBorder + shader.fragmentShader.replace("#include <alphatest_fragment>", `
        // Fade the seated ends into the traced base; standing ringlets keep their full silhouette.
        vec3 headOffset = vAvenskyHairRest - vec3(0.,1.565,.009);
        float shell = length(headOffset / vec3(.073,.100,.087));
        float seated = (1.-smoothstep(1.09,1.21,shell)) * smoothstep(1.53,1.575,vAvenskyHairRest.y);
        float depth = vAvenskyHairRest.y - curlyHairline(atan(headOffset.x, headOffset.z+.000001));
        float rim = 1. - smoothstep(.007,.027,depth);
        ${cut === "Curly_02" ? `
        // Ends of the swept-back pony cards are broad rectangles in the atlas. At the
        // front, let the fine underlayer show through until the cards lift into curls.
        float pull = smoothstep(-.018,.033,headOffset.z) * smoothstep(1.548,1.585,vAvenskyHairRest.y);
        float lift = 1.-smoothstep(1.09,1.18,shell);
        float fiber = sin(192.*atan(headOffset.x,headOffset.y-.58*headOffset.z+.004));
        float transition = smoothstep(.024,.061,depth + .003*fiber);
        diffuseColor.a *= 1. - .99*max(seated*rim,pull*lift*(1.-transition));
        ` : cut === "Curly_01" && contact ? `
        // The mane's front roots touch the skin. Retain their authored opacity at contact.
        float front = smoothstep(.27,.47,normalize(headOffset.xz).y);
        diffuseColor.a *= 1. - .76 * seated * rim * (1. - front);
        // Feather along the strand atlas so the first curl can cross the forehead.
        float fiber = .5 + .5*cos(950.*vMapUv.x + 4.*sin(19.*vMapUv.y));
        float emergence = smoothstep(.068+.026*fiber,.113+.028*fiber,vMapUv.y);
        diffuseColor.a *= mix(1.,emergence,seated*front);
        ` : "diffuseColor.a *= 1. - .76 * seated * rim;"}
        #include <alphatest_fragment>
      `);
    }
    if (shortSides) {
      shader.fragmentShader = shader.fragmentShader.replace("#include <alphatest_fragment>", `
        // Preserve the faint short hairs at the edge of the undercut.
        diffuseColor.a = mix(diffuseColor.a, sqrt(diffuseColor.a), smoothstep(0.67, 0.76, vMapUv.y));
        #include <alphatest_fragment>
      `);
    }
  };
  material.needsUpdate = true;
}
