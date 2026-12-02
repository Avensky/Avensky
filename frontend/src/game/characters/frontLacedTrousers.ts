import { Mesh, MeshStandardMaterial, ShaderChunk, type Object3D } from "three";

/** The opaque cloth atlas stores the lacing and eyelet dye weight in inverse alpha. */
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
        diffuseColor.rgb = mix(diffuseColor.rgb, trouserTrim, 1.0 - sampledDiffuseColor.a) * sampledDiffuseColor.rgb;
      `),
    );
  };
  cloth.customProgramCacheKey = () => "front-laced-trouser-dye-v1";
  cloth.needsUpdate = true;
}
