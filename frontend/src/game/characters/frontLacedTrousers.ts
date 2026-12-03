import { Mesh, MeshStandardMaterial, ShaderChunk, type Object3D } from "three";

/** The atlas stores cord and eyelet dye weight in inverse alpha. The eyelet bands stay opaque. */
export function applyFrontLacedTrim(garment: Object3D) {
  const fabric = garment.getObjectByName("CLOTH_PANTS_01_FABRIC");
  if (!(fabric instanceof Mesh) || !(fabric.material instanceof MeshStandardMaterial)) return;
  const cloth = fabric.material;
  if (!cloth.map || !cloth.userData.frontLacedTrimMask) return;
  const button = garment.getObjectByName("CLOTH_PANTS_01_TRIM");
  if (!(button instanceof Mesh) || !(button.material instanceof MeshStandardMaterial)) return;
  const trimColor = button.material.color;
  cloth.onBeforeCompile = shader => {
    shader.uniforms.trouserTrim = { value: trimColor };
    shader.fragmentShader = "uniform vec3 trouserTrim;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>", ShaderChunk.map_fragment.replace("diffuseColor *= sampledDiffuseColor;", `
        // These two narrow UV strips run from the upper eyelets to the last ankle crossing.
        vec2 laceUv = vMapUv;
        float center = laceUv.x < 0.60 ? 0.4885 : 0.7205;
        bool betweenBands = abs(laceUv.x - center) < 0.011 && laceUv.y > 0.528 && laceUv.y < 0.901;
        if (betweenBands && sampledDiffuseColor.a > 0.945) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, trouserTrim, 1.0 - sampledDiffuseColor.a) * sampledDiffuseColor.rgb;
      `),
    );
  };
  cloth.customProgramCacheKey = () => "front-laced-trouser-dye-v2";
  cloth.needsUpdate = true;
}
