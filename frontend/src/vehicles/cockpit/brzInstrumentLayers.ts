import { CanvasTexture, Mesh, MeshBasicMaterial, SRGBColorSpace, type BufferGeometry } from "three";
import { brzDisplayMaterial } from "./brzDisplayMaterial";

/**
 * Keep vehicle-specific printed scales in a full-resolution static texture.
 * The moving needles, digital LCDs and telltales share a smaller transparent
 * layer at the driver's normal seating distance. No extra scene render pass.
 */
export function prepareBrzInstrumentLayers(mesh: Mesh, geometry: BufferGeometry,
  width = 1024, height = 512) {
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

  const { material, texture: staticTexture } = brzDisplayMaterial(staticCanvas);
  const liveTexture = new CanvasTexture(liveCanvas);
  liveTexture.colorSpace = SRGBColorSpace;
  liveTexture.anisotropy = 4;
  const liveMaterial = new MeshBasicMaterial({
    map: liveTexture, transparent: true, depthWrite: false,
    toneMapped: false, fog: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const liveMesh = new Mesh(geometry, liveMaterial);
  liveMesh.name = "FRS_Instrument_Live";
  liveMesh.userData.dynamic = true;
  liveMesh.frustumCulled = mesh.frustumCulled;
  liveMesh.renderOrder = mesh.renderOrder + 1;
  // The gauge face geometry already matches the installed model. As a child,
  // this pass uses that same mesh-local transform and follows cockpit motion.
  mesh.add(liveMesh);
  let revision = 1, detailRevision = -1;
  return {
    material,
    staticContext,
    liveContext,
    get detailCanvas() {
      // CSS detail uses this combined canvas; do not re-upload static art to GPU.
      if (detailRevision !== revision) {
        detailContext.clearRect(0, 0, width, height);
        detailContext.drawImage(staticCanvas, 0, 0);
        detailContext.drawImage(liveCanvas, 0, 0, width, height);
        detailRevision = revision;
      }
      return detailCanvas;
    },
    setBrightness(value: number) {
      material.color.setScalar(value);
      liveMaterial.color.setScalar(value);
    },
    // Compact selects layer pixel density, never a rearranged gauge design.
    resizeLive(compact: boolean) {
      const targetWidth = compact ? Math.floor(width / 2) : width;
      const targetHeight = compact ? Math.floor(height / 2) : height;
      if (liveCanvas.width === targetWidth && liveCanvas.height === targetHeight) return false;
      liveCanvas.width = targetWidth;
      liveCanvas.height = targetHeight;
      revision++;
      return true;
    },
    beginLive() {
      liveContext.resetTransform();
      liveContext.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
    },
    markStatic() { staticTexture.needsUpdate = true; revision++; },
    finishLive() { liveTexture.needsUpdate = true; revision++; },
    dispose() {
      liveMesh.removeFromParent();
      staticTexture.dispose(); liveTexture.dispose();
      material.dispose(); liveMaterial.dispose();
      staticCanvas.width = staticCanvas.height = 1;
      liveCanvas.width = liveCanvas.height = 1;
      detailCanvas.width = detailCanvas.height = 1;
    },
  };
}
