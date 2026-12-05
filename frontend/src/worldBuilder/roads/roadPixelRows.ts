import {
  Box3, BufferAttribute, Material, Matrix4, MeshStandardMaterial, PerspectiveCamera, Vector4,
  type BufferGeometry, type Mesh, type WebGLRenderer,
} from "three";

const viewport = new Vector4(), clip = new Matrix4();
const singleSample = new WeakMap<WebGLRenderer, boolean>();

function canvasHasSingleSample(renderer: WebGLRenderer) {
  let supported = singleSample.get(renderer);
  if (supported === undefined) {
    supported = renderer.getContextAttributes()?.antialias === false &&
      renderer.capabilities.precision === "highp";
    singleSample.set(renderer, supported);
  }
  return supported;
}

// With positive clip W, the projected Y extrema of a box occur at corners.
// A whole box inside the middle half of the gap between two sample centers
// cannot cover a pixel. Reserve 1/4 pixel on both sides for raster rounding.
export function betweenPixelRows(box: Box3, projection: Matrix4, height: number) {
  if (!Number.isInteger(height) || height < 1 || height > 2160) return false;
  const e = projection.elements;
  let gap = 0;
  for (let i = 0; i < 8; i++) {
    const x = (i & 1 ? box.max : box.min).x;
    const y = (i & 2 ? box.max : box.min).y;
    const z = (i & 4 ? box.max : box.min).z;
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (!(w > 32) || !Number.isFinite(w)) return false;
    const row = (1 + (e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * height * .5;
    if (!i) gap = Math.round(row);
    if (!(Math.abs(row - gap) < .25)) return false;
  }
  return true;
}

// One pair of callbacks per cached, rigid catalog draw. Evaluate at draw time
// so the nested mirror and any transmission pass see their own target.
export function roadPixelRows(geometry: BufferGeometry, material: Material) {
  const position = geometry.getAttribute("position"), index = geometry.index;
  if (!(position instanceof BufferAttribute) || !index || !(material instanceof MeshStandardMaterial) ||
      geometry.morphAttributes.position?.length) return;
  const bounds = new Box3().setFromBufferAttribute(position);
  const version = position.version, original = geometry.drawRange;
  // WebGLRenderer intersects the range with the index buffer. A disjoint
  // range skips submission entirely, whereas (0, 0) issues a zero-count draw.
  const empty = { start: index.count + 3, count: 0 };
  const restore = () => {
    if (geometry.drawRange === empty) geometry.drawRange = original;
  };
  const before: Mesh["onBeforeRender"] = function (this: Mesh, renderer, scene, camera, current, slot) {
    restore(); // Also recover if a previous render aborted before onAfterRender.
    if (renderer.getRenderTarget() || scene.overrideMaterial || renderer.xr.isPresenting ||
        !(camera instanceof PerspectiveCamera) || !canvasHasSingleSample(renderer) ||
        current !== geometry || slot !== material || geometry.drawRange !== original ||
        original.start !== 0 || original.count !== Infinity || geometry.index !== index ||
        geometry.getAttribute("position") !== position || position.version !== version ||
        (material.precision !== null && material.precision !== "highp") ||
        material.wireframe || material.displacementMap || material.transparent ||
        material.onBeforeCompile !== Material.prototype.onBeforeCompile ||
        material.onBeforeRender !== Material.prototype.onBeforeRender) return;
    renderer.getCurrentViewport(viewport);
    if (!Number.isInteger(viewport.y)) return;
    clip.multiplyMatrices(camera.matrixWorldInverse, this.matrixWorld).premultiply(camera.projectionMatrix);
    if (betweenPixelRows(bounds, clip, viewport.w)) geometry.drawRange = empty;
  };
  return { before, restore };
}
