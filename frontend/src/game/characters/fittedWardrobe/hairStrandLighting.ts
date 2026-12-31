import { FrontSide, type BufferGeometry, type MeshStandardMaterial } from "three";

// These fifteen fits use the three-sided Wave strands from the native curve exporter.
const nativeCuts = new Set([
  "Amber_01", "Bridget_01", "Camille_01", "Elara_01", "Flora_01", "Hazel_01",
  "Iris_01", "Isabelle_01", "Jasmine_01", "Luna_01", "Pixie_01", "Ruby_01",
  "Scarlett_01", "Sophie_01", "Yuki_01",
]);

export function softenHairStrandLighting(cut: string, geometry: BufferGeometry, material: MeshStandardMaterial) {
  const rook = cut.startsWith("Rook_");
  const recipe = rook ? cut.slice(5) + "_01" : cut;
  const native = nativeCuts.has(recipe) && material.name === "Wave strands";
  const mia = recipe === "Mia_01" && material.name !== "Mia ponytail tie" && !material.transparent;
  const miaCards = mia && material.alphaTest > 0 && !!material.map;
  const miaStrands = mia && material.alphaTest === 0;
  if (!native && !miaCards && !miaStrands) return;
  const groom = geometry.getAttribute("_avensky_groom");
  if (groom?.itemSize !== 3 || groom.count !== geometry.getAttribute("position")?.count) return;

  const flora = recipe === "Flora_01";
  const lowBuns = recipe === "Camille_01";
  const rearFall = cut === "Sophie_01";
  material.roughness = Math.max(material.roughness, .82);
  if (native) material.side = FrontSide;
  if (miaCards) {
    // Mia uses a mipmapped opacity atlas. Keep more of each filtered fiber and
    // reduce the high-frequency normal detail across both faces of its cards.
    material.alphaTest *= .8;
    material.normalScale.multiplyScalar(.55);
  }
  const prepare = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + `|strand-finish-v3:${rook},${native},${flora},${lowBuns},${rearFall},${miaCards}`;
  material.onBeforeCompile = function (shader, renderer) {
    prepare.call(this, shader, renderer);
    if (!miaCards) shader.vertexShader = shader.vertexShader.replace("#include <beginnormal_vertex>", `
      #include <beginnormal_vertex>
      vec3 lockNormal = position - vec3(${rook ? "-0.0016, 1.667, 0.043" : "0.0, 1.56, 0.006"});
      lockNormal.y = max(0.0, lockNormal.y) * 0.92;
      lockNormal.z *= 0.78;
      ${lowBuns ? `
        // Light each bun around its own center in the bind pose.
        if (abs(_avensky_groom.z - 7.0) < 0.5) {
          vec3 bunCenter = vec3(mix(-0.086, 0.088, step(0.0, position.x)), ${rook ? "1.629, -0.021" : "1.522, -0.058"});
          lockNormal = position - bunCenter;
        }
      ` : ""}
      float lockLength = length(lockNormal);
      if (lockLength > 0.00001) {
        float alongLock = smoothstep(0.0, 1.0, _avensky_groom.x);
        // Flora already blends its exported normals. Its crown braid is section zero.
        bool woven = ${flora ? "_avensky_groom.z < 0.5" : "abs(_avensky_groom.z - 4.5) < 0.9"};
        float lockBlend = ${flora
          ? "woven ? 0.70 : mix(0.53, 0.68, alongLock)"
          : "woven ? mix(0.83, 0.88, alongLock) : mix(0.91, 0.94, alongLock)"};
        objectNormal = normalize(mix(objectNormal, lockNormal / lockLength, lockBlend));
      }
    `);
    if (native) shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      // Widen the actual closed fibers in bind space, using the original export normal.
      // The first ring stays attached and the thinnest ends get the largest allowance.
      float anchored = smoothstep(0.0, 0.12, _avensky_groom.x);
      float fiberWidth = mix(0.00055, 0.00105, smoothstep(0.55, 1.0, _avensky_groom.x));
      transformed += normal * (anchored * fiberWidth);
      ${rearFall ? `
        // Sophie 5.under and 6.back share section 6. Ease only their outer arc
        // in front of its old silhouette, leaving clearance over Vesper's upper back.
        if (abs(_avensky_groom.z - 6.0) < 0.5) {
          float belowNape = 1.0 - smoothstep(1.49, 1.55, position.y);
          float torso = 1.0 - smoothstep(1.37, 1.45, position.y);
          float excess = max(0.0, -position.z - mix(0.085, 0.107, torso));
          transformed.z += anchored * belowNape * 0.85 * excess * excess / (excess + 0.008);
        }
      ` : ""}
    `);
    shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      roughnessFactor = max(roughnessFactor, mix(0.82, 0.94, smoothstep(0.0, 1.0, vAvenskyGroom.x)));
    `);
  };
}
