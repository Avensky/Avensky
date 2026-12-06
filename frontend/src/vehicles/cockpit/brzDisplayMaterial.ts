import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace } from "three";

export function brzDisplayTexture(canvas: HTMLCanvasElement) {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Keep the native display faces sharp at the seated eye. A full mip level
 * can halve already-small glyphs. Bias by a fraction of a level while keeping
 * trilinear filtering and anisotropy for head turns and oblique views. */
export function brzDisplayMaterial(canvas: HTMLCanvasElement) {
  const map = brzDisplayTexture(canvas);
  const material = new MeshBasicMaterial({ map, toneMapped: false, fog: false });
  material.onBeforeCompile = shader => {
    if (shader.fragmentShader) shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>", "diffuseColor *= texture2D(map, vMapUv, -0.65);",
    );
  };
  material.customProgramCacheKey = () => "brz-display-v1";
  return { material, texture: map };
}
