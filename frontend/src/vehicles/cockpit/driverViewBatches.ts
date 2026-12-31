import {
  Box3, BufferAttribute, Frustum, Material, Matrix4, Mesh, MeshStandardMaterial,
  Object3D, PerspectiveCamera, Vector3, type Camera,
} from "three";

// Static siblings share one index buffer. Test consecutive runs at either end,
// stopping at the first possible hit. Keep interior gaps, triangle order and
// all vertex/index buffers intact. No additional draws or uploads.
const run = 16 * 3;
const point = new Vector3(), clip = new Matrix4(), frustum = new Frustum();

function bindBatch(mesh: Mesh, view: { camera: Camera | null }) {
  if (mesh.constructor !== Mesh || !mesh.frustumCulled || mesh.children.length ||
      mesh.onBeforeRender !== Object3D.prototype.onBeforeRender ||
      mesh.onAfterRender !== Object3D.prototype.onAfterRender) return;
  const { geometry } = mesh, { index, drawRange } = geometry;
  const position = geometry.getAttribute("position");
  if (!index || !index.count || index.count % 3 || !(position instanceof BufferAttribute) ||
      position.itemSize !== 3 || geometry.morphAttributes.position || geometry.hasAttribute("skinIndex")) return;
  const indexVersion = index.version, positionVersion = position.version;
  const runs = Math.ceil(index.count / run), boxes: Box3[] = [];
  // Evaluate lazily. A visible edge usually needs only the first 16 triangles.
  function potentiallyVisible(slot: number) {
    let box = boxes[slot];
    if (!box) {
      box = new Box3();
      const end = Math.min((slot + 1) * run, index!.count);
      for (let i = slot * run; i < end; i++)
        box.expandByPoint(point.fromBufferAttribute(position, index!.getX(i)));
      boxes[slot] = box.expandByScalar(.001);
    }
    return frustum.intersectsBox(box);
  }

  const range = { start: 0, count: 0 };
  const restore = () => {
    if (geometry.drawRange === range) geometry.drawRange = drawRange;
  };
  const before: Mesh["onBeforeRender"] = (renderer, scene, camera, current, material) => {
    restore();
    if (camera !== view.camera || !(camera instanceof PerspectiveCamera) || renderer.getRenderTarget() ||
        renderer.xr.isPresenting || scene.overrideMaterial || geometry !== current || geometry.drawRange !== drawRange ||
        drawRange.start !== 0 || drawRange.count !== Infinity || index !== geometry.index || index.version !== indexVersion ||
        position !== geometry.getAttribute("position") || position.version !== positionVersion ||
        !(material instanceof MeshStandardMaterial) || material.displacementMap || material.transparent || material.wireframe ||
        material.onBeforeCompile !== Material.prototype.onBeforeCompile || material.onBeforeRender !== Material.prototype.onBeforeRender) return;
    clip.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld).premultiply(camera.projectionMatrix);
    frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
    let first = 0, last = runs - 1;
    while (first <= last && !potentiallyVisible(first)) first++;
    while (last > first && !potentiallyVisible(last)) last--;
    if (!first && last === runs - 1) return;
    // As with road draws, WebGLRenderer skips a disjoint range entirely.
    range.start = first === runs ? index.count + 3 : first * run;
    range.count = Math.max(0, Math.min(index.count, (last + 1) * run) - range.start);
    geometry.drawRange = range;
  };
  mesh.onBeforeRender = before;
  mesh.onAfterRender = restore;
  return {
    restore,
    dispose() {
      restore();
      if (mesh.onBeforeRender === before) mesh.onBeforeRender = Object3D.prototype.onBeforeRender;
      if (mesh.onAfterRender === restore) mesh.onAfterRender = Object3D.prototype.onAfterRender;
    },
  };
}

/** Batches can mount after the local cockpit, or be replaced during alignment.
 * Restrict the hooks to the BRZ root's own static leaves. Offscreen mirror
 * cameras, external views, articulated parts and shadow draws stay independent. */
export function prepareDriverViewBatches(root: Object3D) {
  const view = { camera: null as Camera | null };
  const bindings = new Map<Mesh, NonNullable<ReturnType<typeof bindBatch>>>();
  return {
    update(camera: Camera | null) {
      view.camera = camera;
      for (const [mesh, binding] of bindings) {
        binding.restore(); // recover a range if a frame aborted before onAfterRender
        if (mesh.parent !== root) {
          binding.dispose();
          bindings.delete(mesh);
        }
      }
      if (!camera) return;
      for (const mesh of root.children) {
        if (!(mesh instanceof Mesh) || !Array.isArray(mesh.userData.staticVehicleParts) || bindings.has(mesh)) continue;
        const binding = bindBatch(mesh, view);
        if (binding) bindings.set(mesh, binding);
      }
    },
    dispose() {
      for (const binding of bindings.values()) binding.dispose();
      bindings.clear();
      view.camera = null;
    },
  };
}
