import { FrontSide, type BufferGeometry, type MeshStandardMaterial } from "three";

// These cuts share the closed Wave strands primitive from the native curve recipes.
const nativeCuts = new Set([
  "Amber_01", "Bridget_01", "Camille_01", "Elara_01", "Hazel_01", "Iris_01",
  "Isabelle_01", "Jasmine_01", "Luna_01", "Pixie_01", "Ruby_01", "Scarlett_01",
  "Sophie_01", "Yuki_01",
]);

export function softenHairStrandLighting(cut: string, geometry: BufferGeometry, material: MeshStandardMaterial) {
  const native = nativeCuts.has(cut) && material.name === "Wave strands";
  const mia = cut === "Mia_01" && !material.transparent && material.alphaTest === 0;
  const groom = geometry.getAttribute("_avensky_groom");
  if ((!native && !mia) || groom?.itemSize !== 3 || groom.count !== geometry.getAttribute("position")?.count) return;

  // Flora already has this blend baked into its normals. Match its lock envelope
  // in glTF coordinates before skinning. Keep Mia's authored two-sided material.
  if (native) material.side = FrontSide;
  const prepare = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + (native ? "|native-strand-light" : "|mia-strand-light");
  material.onBeforeCompile = function (shader, renderer) {
    prepare.call(this, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <beginnormal_vertex>", `
      #include <beginnormal_vertex>
      vec3 lockNormal = position - vec3(0.0, 1.56, 0.006);
      lockNormal.y = max(0.0, lockNormal.y) * 0.92;
      lockNormal.z *= 0.78;
      float lockLength = length(lockNormal);
      if (lockLength > 0.00001) {
        float lockBlend = ${native ? "0.70" : "0.38"};
        if (_avensky_groom.z < 0.5) lockBlend *= 0.48;
        objectNormal = normalize(mix(objectNormal, lockNormal / lockLength, lockBlend));
      }
    `);
  };
}
