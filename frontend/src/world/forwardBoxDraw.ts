import {
  BoxGeometry, DynamicDrawUsage, FrontSide, Frustum, InstancedBufferAttribute, InstancedMesh,
  Matrix4, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, WebGLCoordinateSystem,
  type Camera, type Scene, type WebGLRenderer,
} from "three";
import { boxOutsideFrustum, copyBoxSlots } from "./rearBoxDraw.ts";

// The measured gain is on SwiftShader. Hardware and unidentified contexts
// retain the original draw without allocating a proxy or installing render hooks.
type ContextCapability = { enabled: boolean; release: Set<() => void> };
const capabilities = new WeakMap<WebGLRenderingContext, ContextCapability>();
function swiftShaderContext(renderer: WebGLRenderer) {
  const gl = renderer.getContext?.();
  if (!gl || gl.isContextLost()) return;
  const cached = capabilities.get(gl);
  if (cached) return cached;
  let enabled = false;
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    enabled = typeof name === "string" && /\bSwiftShader\b/i.test(name);
  } catch { /* Restricted renderer information keeps the original mesh. */ }
  const capability: ContextCapability = { enabled, release: new Set() };
  capabilities.set(gl, capability);
  gl.canvas.addEventListener("webglcontextlost", () => {
    capabilities.delete(gl);
    capability.enabled = false;
    for (const stop of capability.release) stop();
  }, { once: true });
  return capability;
}

type Prepare = (renderer: WebGLRenderer, camera: Camera) => void;
const owners = new WeakMap<Scene, { entries: Set<Prepare>; restore: () => void }>();

// Three calls this after scene/camera world matrices and before WebGLObjects
// uploads per-instance attributes. Cooperate with other owners of this scene.
function observe(scene: Scene, prepare: Prepare) {
  let owner = owners.get(scene);
  if (!owner) {
    const entries = new Set<Prepare>(), previous = scene.onBeforeRender;
    const hook: typeof previous = function (this: Scene, ...args) {
      previous.apply(this, args);
      for (const run of entries) run(args[0], args[2]);
    };
    scene.onBeforeRender = hook;
    owner = { entries, restore() { if (scene.onBeforeRender === hook) scene.onBeforeRender = previous; } };
    owners.set(scene, owner);
  }
  owner.entries.add(prepare);
  return () => {
    owner.entries.delete(prepare);
    if (!owner.entries.size) { owner.restore(); owners.delete(scene); }
  };
}

function collapsedBox(matrices: Float32Array, slot: number) {
  const start = slot * 16;
  for (let i = start; i < start + 12; i++) if (matrices[i] !== 0) return false;
  return true;
}

export function registerForwardBoxes(scene: Scene, renderer: WebGLRenderer, source: InstancedMesh, buildingLod = false) {
  const { geometry, material, instanceMatrix, instanceColor, count: capacity } = source;
  if (capacity < (buildingLod ? 512 : 2048) || capacity > 16384 || !renderer.renderBufferDirect ||
      !(geometry instanceof BoxGeometry) || !(material instanceof MeshStandardMaterial) ||
      material.onBeforeRender !== MeshStandardMaterial.prototype.onBeforeRender ||
      !instanceColor || instanceColor.itemSize !== 3 || !(instanceColor.array instanceof Float32Array) ||
      instanceColor.normalized || !(instanceMatrix.array instanceof Float32Array)) return;
  const matrices = instanceMatrix.array;
  if (!(matrices instanceof Float32Array)) return;
  const { width, height, depth } = geometry.parameters;
  if (width !== 1 || height !== 1 || depth !== 1) return;
  const position = geometry.getAttribute("position"), index = geometry.index;
  if (!index || !("version" in position)) return;

  const capability = swiftShaderContext(renderer);
  if (!capability?.enabled) return;

  // This sibling only uploads buffers. Its invisible material never enters a
  // color render list. It casts no shadows, and it cannot produce ray hits.
  const placeholder = new MeshBasicMaterial({ visible: false });
  const proxy = new InstancedMesh(geometry, placeholder, capacity);
  proxy.name = buildingLod ? "forward-visible-building-boxes" : "forward-visible-boxes";
  proxy.layers.enableAll();
  proxy.frustumCulled = false;
  proxy.matrixAutoUpdate = false;
  proxy.raycast = () => {};
  proxy.instanceMatrix.setUsage(DynamicDrawUsage);
  const colors = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
  proxy.instanceColor = colors;
  proxy.count = 0;
  scene.add(proxy);

  const frustum = new Frustum(), projection = new Matrix4(), selectedView = new Matrix4();
  const slots = new Uint16Array(capacity);
  let cameraSelected: Camera | null = null, sourceCount = -1, matrixVersion = -1, colorVersion = -1;
  let count = -1, acknowledgedMatrix = -1, acknowledgedColor = -1;
  let activeRenderer: WebGLRenderer | null = null;
  proxy.instanceMatrix.onUpload(() => { if (activeRenderer === renderer) acknowledgedMatrix = proxy.instanceMatrix.version; });
  colors.onUpload(() => { if (activeRenderer === renderer) acknowledgedColor = colors.version; });
  const supported = (camera: Camera) => {
    return camera instanceof PerspectiveCamera && !("isArrayCamera" in camera) && camera.coordinateSystem === WebGLCoordinateSystem &&
      !camera.reversedDepth && !renderer.xr.isPresenting &&
      renderer.getRenderTarget() === null && !scene.overrideMaterial && proxy.visible && source.visible &&
      source.layers.test(camera.layers) && source.geometry === geometry && source.material === material &&
      source.instanceMatrix === instanceMatrix && instanceMatrix.array === matrices && source.instanceColor === instanceColor &&
      source.count > 0 && source.count <= capacity && !source.morphTexture &&
      material.onBeforeCompile === MeshStandardMaterial.prototype.onBeforeCompile &&
      material.visible && !material.transparent && material.side === FrontSide && !material.wireframe && !material.displacementMap &&
      geometry.getAttribute("position") === position && position.version === 0 && geometry.index === index &&
      index.version === 0 && !geometry.morphAttributes.position && geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity;
  };
  function project(camera: Camera) {
    return projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(source.matrixWorld);
  }
  const stop = observe(scene, (current, camera) => {
    activeRenderer = current;
    if (current !== renderer || renderer.getRenderTarget() !== null) return;
    if (!supported(camera)) { cameraSelected = null; return; }
    const view = project(camera);
    if (cameraSelected === camera && selectedView.equals(view) && sourceCount === source.count &&
        matrixVersion === instanceMatrix.version && colorVersion === instanceColor.version) return;
    frustum.setFromProjectionMatrix(view, camera.coordinateSystem, camera.reversedDepth);
    let visible = 0, changed = false;
    for (let i = 0; i < source.count; i++) {
      // The near and far building proxy tiers collapse their complementary LOD
      // masks in place. With three zero matrix columns, every triangle is a point.
      if (buildingLod && collapsedBox(matrices, i)) continue;
      if (boxOutsideFrustum(frustum, matrices, i)) continue;
      if (slots[visible] !== i) changed = true;
      slots[visible++] = i;
    }
    if (visible < source.count && visible > 0 && (changed || visible !== count || matrixVersion !== instanceMatrix.version || colorVersion !== instanceColor.version)) {
      copyBoxSlots(instanceMatrix, proxy.instanceMatrix, slots, visible);
      copyBoxSlots(instanceColor, colors, slots, visible);
    }
    cameraSelected = camera; selectedView.copy(view); sourceCount = source.count;
    matrixVersion = instanceMatrix.version; colorVersion = instanceColor.version;
    proxy.count = count = visible;
  });

  // Only this ordinary source material arms the next direct draw. Three r181
  // calls renderBufferDirect immediately after this callback for opaque FrontSide.
  // Remove the one-shot route *before* drawing, also on exceptions. Rendering
  // still occupies the authoritative item's original sort position.
  let disarm: (() => void) | undefined;
  const before = material.onBeforeRender;
  const select: typeof before = function (this: MeshStandardMaterial, current, targetScene, camera, drawGeometry, object, group) {
    before.call(this, current, targetScene, camera, drawGeometry, object, group);
    if (current !== renderer || object !== source || targetScene !== scene || camera !== cameraSelected ||
        count >= source.count || !supported(camera) || source.count !== sourceCount ||
        matrixVersion !== instanceMatrix.version || colorVersion !== instanceColor.version || !selectedView.equals(project(camera)) ||
        (count > 0 && (acknowledgedMatrix !== proxy.instanceMatrix.version || acknowledgedColor !== colors.version))) return;
    const direct = renderer.renderBufferDirect;
    const route: typeof direct = function (this: WebGLRenderer, actualCamera, actualScene, geom, mat, obj, drawGroup) {
      disarm?.();
      if (actualCamera !== camera || actualScene !== scene || geom !== geometry || mat !== material || obj !== source)
        return direct.call(this, actualCamera, actualScene, geom, mat, obj, drawGroup);
      if (count === 0) return;
      proxy.matrixWorld.copy(source.matrixWorld);
      proxy.modelViewMatrix.copy(source.modelViewMatrix);
      proxy.normalMatrix.copy(source.normalMatrix);
      proxy.receiveShadow = source.receiveShadow;
      try { return direct.call(this, camera, scene, geometry, material, proxy, drawGroup); }
      finally { proxy.receiveShadow = false; }
    };
    disarm = () => { if (renderer.renderBufferDirect === route) renderer.renderBufferDirect = direct; disarm = undefined; };
    renderer.renderBufferDirect = route;
  };
  material.onBeforeRender = select;
  const release = () => {
    if (!capability.release.delete(release)) return;
    stop(); disarm?.();
    if (material.onBeforeRender === select) material.onBeforeRender = before;
    proxy.removeFromParent(); proxy.dispose(); placeholder.dispose();
  };
  capability.release.add(release);
  return release;
}
