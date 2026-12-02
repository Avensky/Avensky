import type { MeshStandardMaterial } from "three";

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

export function fitCurlyCards(cut: string, material: MeshStandardMaterial) {
  const drape = Object.hasOwn(freeLocks, cut) ? freeLocks[cut] : undefined;
  if (!drape || material.map?.channel !== 3) return;
  const shortSides = cut !== "Curly_01";
  const previous = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + "|curly-fit-" + cut;
  material.roughness = Math.max(material.roughness, 0.78);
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
