import { CanvasTexture, SRGBColorSpace } from "three";
import { needleFragment, prepareNeedles } from "./brzInstrumentNeedles";
import { brzDisplayMaterial } from "./brzDisplayMaterial";

/**
 * Keep vehicle-specific printed scales in a full-resolution static texture.
 * The digital LCDs and telltales share a smaller transparent
 * layer at the driver's normal seating distance. No extra scene render pass.
 */
export function prepareBrzInstrumentLayers(width = 1024, height = 512) {
  const staticCanvas = document.createElement("canvas");
  staticCanvas.width = width; staticCanvas.height = height;
  const liveCanvas = document.createElement("canvas");
  liveCanvas.width = width / 2; liveCanvas.height = height / 2;
  const detailCanvas = document.createElement("canvas");
  detailCanvas.width = width; detailCanvas.height = height;
  const staticContext = staticCanvas.getContext("2d");
  const liveContext = liveCanvas.getContext("2d");
  const detailContext = detailCanvas.getContext("2d");
  if (!staticContext || !liveContext || !detailContext) return null;

  const { material } = brzDisplayMaterial(staticCanvas);
  const needles = prepareNeedles();
  function makeLiveTexture() {
    const texture = new CanvasTexture(liveCanvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
  const liveSampler = { value: makeLiveTexture() };
  // Both layers use the authored face UVs. Keep the printed mip bias and
  // the live layer's normal filtering. Blend in the target color space, as
  // the former transparent draw did, without submitting a second mesh.
  const compileFace = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compileFace.call(material, shader, renderer);
    shader.uniforms.brzLive = liveSampler;
    shader.uniforms.brzNeedles = needles.uniform;
    shader.fragmentShader = "uniform vec4 brzNeedles[4];\nuniform sampler2D brzLive;\n" + shader.fragmentShader.replace(
      "#include <colorspace_fragment>",
      `#include <colorspace_fragment>
       ${needleFragment}
       vec4 reading = texture2D(brzLive, vMapUv);
       vec3 litReading = linearToOutputTexel(vec4(reading.rgb * diffuse, 1.0)).rgb;
       gl_FragColor.rgb = mix(gl_FragColor.rgb, litReading, reading.a);`,
    );
  };
  material.customProgramCacheKey = () => "brz-layered-instruments-v2";
  let revision = 1, detailRevision = -1, needleRevision = -1;
  return {
    material,
    needles,
    staticContext,
    liveContext,
    get detailCanvas() {
      // CSS detail uses this combined canvas; do not re-upload static art to GPU.
      if (detailRevision !== revision || needleRevision !== needles.revision) {
        if (detailCanvas.width !== staticCanvas.width) {
          detailCanvas.width = staticCanvas.width;
          detailCanvas.height = staticCanvas.height;
        }
        // The printed backing is opaque and fills the face.
        detailContext.drawImage(staticCanvas, 0, 0);
        needles.paint(detailContext);
        detailContext.drawImage(liveCanvas, 0, 0, detailCanvas.width, detailCanvas.height);
        needleRevision = needles.revision;
        detailRevision = revision;
      }
      return detailCanvas;
    },
    setBrightness(value: number) {
      material.color.setScalar(value);
    },
    // Promote the print just once on a large close-up. Keep using this
    // calibrated texture for subsequent zooms. Only the LCD and warnings
    // receive data updates, so needle motion never uploads the 2K plate.
    promotePrint() {
      if (staticCanvas.width >= width * 2) return false;
      const original = material.map!;
      const next = original.clone();
      original.dispose();
      staticCanvas.width = width * 2;
      staticCanvas.height = height * 2;
      material.map = next;
      return true;
    },
    // Compact selects layer pixel density, never a rearranged gauge design.
    resizeLive(compact: boolean) {
      const targetWidth = compact ? Math.floor(width / 2) : width;
      const targetHeight = compact ? Math.floor(height / 2) : height;
      if (liveCanvas.width === targetWidth && liveCanvas.height === targetHeight) return false;
      // WebGL allocates immutable mip storage on upload. A new density
      // needs fresh storage, including when returning to compact mode.
      liveSampler.value.dispose();
      liveCanvas.width = targetWidth;
      liveCanvas.height = targetHeight;
      liveSampler.value = makeLiveTexture();
      revision++;
      return true;
    },
    beginLive() {
      liveContext.resetTransform();
      liveContext.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
    },
    markStatic() { material.map!.needsUpdate = true; revision++; },
    finishLive() { liveSampler.value.needsUpdate = true; revision++; },
    dispose() {
      material.map!.dispose(); liveSampler.value.dispose();
      material.dispose();
      staticCanvas.width = staticCanvas.height = 1;
      liveCanvas.width = liveCanvas.height = 1;
      detailCanvas.width = detailCanvas.height = 1;
    },
  };
}
