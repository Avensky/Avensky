import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace } from "three";

/** Keep the native display faces sharp at the seated eye. A full mip level
 * can halve already-small glyphs. Bias by a fraction of a level while keeping
 * trilinear filtering and anisotropy for head turns and oblique views. */
export function brzDisplayMaterial(canvas: HTMLCanvasElement) {
  const map = displayTexture(canvas);
  const material = new MeshBasicMaterial({ map, toneMapped: false, fog: false });
  material.onBeforeCompile = shader => {
    if (shader.fragmentShader) shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>", "diffuseColor *= texture2D(map, vMapUv, -0.65);",
    );
  };
  material.customProgramCacheKey = () => "brz-display-v1";
  return { material, texture: map };
}

function displayTexture(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

type PaintedFace = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D | null;
  texture: CanvasTexture;
  key?: string;
  available?: boolean;
};

export type DisplayCapability = () => { enabled: boolean; release: Set<() => void> } | undefined;

function releaseFace(face: PaintedFace) {
  face.texture.dispose();
  face.canvas.width = face.canvas.height = 1;
}

/** SwiftShader can reuse the complete mip chain when the same live reading
 * follows a missed sample. Allocate the other image only on a real transition. */
export function telemetryDisplay(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D | null,
  capability?: DisplayCapability) {
  const {material, texture} = brzDisplayMaterial(canvas);
  let first: PaintedFace = {canvas, context, texture}, second: PaintedFace | undefined;
  let current = first;
  let owner: ReturnType<DisplayCapability>;
  function releaseAlternate() {
    if (second) {
      releaseFace(current === first ? second : first);
      first = current;
      second = undefined;
    }
    owner?.release.delete(releaseAlternate);
    owner = undefined;
  }
  return {
    material,
    get canvas() { return current.canvas; },
    leaveCockpit() {
      releaseAlternate();
      // The existing sampled image can take the first reading on return.
      first.available = undefined;
    },
    paint(available: boolean, key: string, allowNewFace = true) {
      const device = capability?.();
      current = first;
      if (device?.enabled && first.available !== undefined && available !== first.available) {
        if (!second && allowNewFace) {
          const other = document.createElement("canvas");
          other.width = first.canvas.width;
          other.height = first.canvas.height;
          const ctx = other.getContext("2d");
          if (ctx) {
            second = {canvas: other, context: ctx, texture: displayTexture(other)};
            owner = device;
            owner.release.add(releaseAlternate);
          }
        }
        current = second ?? first;
      }
      current.available = available;
      material.map = current.texture;
      if (key === current.key || !current.context) return null;
      current.key = key;
      current.texture.needsUpdate = true;
      return current.context;
    },
    dispose() {
      releaseAlternate();
      releaseFace(first);
    },
  };
}
