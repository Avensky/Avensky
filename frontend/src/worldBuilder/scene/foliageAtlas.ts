import { useLoader } from "@react-three/fiber";
import { SRGBColorSpace, TextureLoader } from "three";

export const foliageImage = new URL("../../assets/terrain/city-foliage.webp", import.meta.url).href;

class FoliageTextureLoader extends TextureLoader {
  override load(...args: Parameters<TextureLoader["load"]>) {
    const texture = super.load(...args);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
}

export function useFoliageAtlas() {
  return useLoader(FoliageTextureLoader, foliageImage);
}
