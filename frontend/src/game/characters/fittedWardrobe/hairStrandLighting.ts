import { FrontSide, type BufferGeometry, type MeshStandardMaterial } from "three";

// These cuts share the closed Wave strands primitive from the native curve recipes.
const nativeCuts = new Set([
  "Amber_01", "Bridget_01", "Camille_01", "Elara_01", "Hazel_01", "Iris_01",
  "Isabelle_01", "Jasmine_01", "Luna_01", "Pixie_01", "Ruby_01", "Scarlett_01",
  "Sophie_01", "Yuki_01",
]);

// [blend at the crown, first groom section excluded, start and end heights]
const crownProfiles: Readonly<Record<string, readonly [number, number, number, number]>> = {
  Amber_01: [.92, 4, 1.53, 1.635],
  Camille_01: [.92, 4, 1.47, 1.59],
  Elara_01: [.91, 7, 1.45, 1.60],
  Iris_01: [.90, 7, 1.55, 1.64],
  Jasmine_01: [.92, 2, 1.53, 1.635],
  Luna_01: [.92, 4, 1.53, 1.63],
};
const defaultCrown = [.82, 4, 1.57, 1.65] as const;

export function softenHairStrandLighting(cut: string, geometry: BufferGeometry, material: MeshStandardMaterial) {
  const native = nativeCuts.has(cut) && material.name === "Wave strands";
  const baked = cut === "Flora_01" && material.name === "Wave strands";
  const mia = cut === "Mia_01" && !material.transparent && material.alphaTest === 0;
  const groom = geometry.getAttribute("_avensky_groom");
  if ((!native && !baked && !mia) || groom?.itemSize !== 3 || groom.count !== geometry.getAttribute("position")?.count) return;

  // Flora already has this blend baked into its normals. Match its lock envelope
  // in glTF coordinates before skinning. Keep Mia's authored two-sided material.
  if (native) material.side = FrontSide;
  const bob = native && cut === "Bridget_01";
  const lowBuns = native && cut === "Camille_01";
  const softenCrest = native && (cut === "Jasmine_01" || cut === "Luna_01" || cut === "Iris_01");
  const [strength, sectionLimit, start, end] = crownProfiles[cut] ?? defaultCrown;
  if (bob) material.roughness = Math.max(material.roughness, .67);
  else if (native || baked) material.roughness = Math.max(material.roughness, .64);
  const prepare = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + (native
    ? `|native-strand-light:${strength},${sectionLimit},${start},${end},${Number(bob)},${Number(lowBuns)},${Number(softenCrest)}`
    : baked ? "|baked-strand-finish" : "|mia-strand-light");
  material.onBeforeCompile = function (shader, renderer) {
    prepare.call(this, shader, renderer);
    if (!baked) shader.vertexShader = shader.vertexShader.replace("#include <beginnormal_vertex>", `
      #include <beginnormal_vertex>
      vec3 lockNormal = position - vec3(0.0, 1.56, 0.006);
      lockNormal.y = max(0.0, lockNormal.y) * 0.92;
      lockNormal.z *= 0.78;
      ${lowBuns ? `
        // Use each bun's own envelope, centered on its authored bind bounds.
        float bun = step(6.5, _avensky_groom.z) * (1.0 - step(7.5, _avensky_groom.z));
        vec3 bunCenter = vec3(mix(-0.086, 0.088, step(0.0, position.x)), 1.522, -0.058);
        lockNormal = mix(lockNormal, position - bunCenter, bun);
      ` : ""}
      float lockLength = length(lockNormal);
      if (lockLength > 0.00001) {
        float lockBlend = ${native ? "0.70" : "0.38"};
        if (_avensky_groom.z < 0.5) lockBlend *= ${softenCrest ? "0.93" : "0.48"};
        ${native ? `
          float crownSection = 1.0 - step(${sectionLimit - .5}, _avensky_groom.z);
          float crownHeight = smoothstep(${start}, ${end}, position.y);
          lockBlend = mix(lockBlend, ${strength}, crownSection * crownHeight);
        ` : ""}
        ${bob ? `
          // Keep relief in the main lengths while smoothing the cut ends.
          float bobTip = smoothstep(0.72, 0.98, _avensky_groom.x);
          lockBlend = mix(lockBlend, 0.87, bobTip);
        ` : ""}
        ${lowBuns ? `
          float sideLength = step(0.5, _avensky_groom.z) * (1.0 - step(3.5, _avensky_groom.z));
          lockBlend = max(lockBlend, mix(0.70, 0.87, sideLength));
          lockBlend = mix(lockBlend, 0.82, bun);
        ` : ""}
        ${native && !bob ? `
          // Blend the exposed fibers into each lock. Preserve more relief in the weave.
          float braid = step(3.5, _avensky_groom.z) * (1.0 - step(4.5, _avensky_groom.z));
          float lengthFinish = smoothstep(0.30, 0.95, _avensky_groom.x);
          lockBlend = max(lockBlend, lengthFinish * mix(0.88, 0.76, braid));
        ` : ""}
        objectNormal = normalize(mix(objectNormal, lockNormal / lockLength, lockBlend));
      }
    `);
    if (native || baked) {
      shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        // Broad highlights are less prone to flickering across subpixel fibers.
        float tipRoughness = smoothstep(${bob ? "0.55" : "0.50"}, 0.95, vAvenskyGroom.x);
        ${baked ? "tipRoughness *= step(0.5, vAvenskyGroom.z);" : ""}
        roughnessFactor = mix(roughnessFactor, 0.92, tipRoughness);
      `);
    }
  };
}
