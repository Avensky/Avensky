import {
  BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshStandardMaterial, SRGBColorSpace, TextureLoader, Vector3,
  type Object3D, type Texture,
} from "three";
import { cropIndex, cropShader, printFrame } from "./printCrop.ts";
import { isVehicleBodyMaterial } from "../../game/preview/garageVehiclePaint.ts";
import { garageWrap, supportsGarageWraps, WRAP_FITS, type WrapFit } from "./garageStyles.ts";

/** The same source artwork goes onto both sides. Match the door centre and
 * each axle independently, so an asymmetric wheelbase doesn't move the face
 * onto a fender. Geometry follows doors rather than sliding as a door opens. */
export function projectPanel(point: Vector3, target: WrapFit, source: WrapFit) {
  const offset = -point.z - target.center;
  const axle = offset > 0 ? "rear" : "front";
  const span = target[axle] - target.center;
  const scale = (source[axle] - source.center) / span;
  // Keep the central subject proportional on tall or long donor cars.
  // Leave close fits untouched and ease back to the axle mapping before
  // the wheels. Limit compression so the outer artwork never folds over.
  const ratio = (source.top - source.bottom) / (target.top - target.bottom) / scale;
  const delta = Math.abs(ratio - 1) < .12 ? 0 : Math.max(-.32, Math.min(.32, ratio - 1));
  const t = Math.min(1, Math.max(0, (offset / span - .28) / .60));
  const longitudinal = source.center + offset * scale * (1 + delta * (1 - t*t*(3 - 2*t)));
  const panel = (point.y - target.bottom) / (target.top - target.bottom);
  const vertical = source.bottom + panel * (source.top - source.bottom);
  return point.set(.5 + longitudinal / source.length, (vertical - source.floor) / source.height, point.x / target.side);
}

// Three can reuse a material's earlier compiled program after a reset. Keep
// the uniform object stable, without retaining a released image.
const uniforms = new WeakMap<MeshStandardMaterial, { value: Texture | null }>();
function printOn(material: MeshStandardMaterial, texture: Texture, studio: boolean, crop: string, id: string) {
  const shape = cropIndex(crop);
  const uniform = uniforms.get(material) ?? { value: null };
  uniform.value = texture;
  uniforms.set(material, uniform);
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey;
  const key = previousKey.call(material);
  material.customProgramCacheKey = () => key + "|garage-side-print-v3-" + shape + (studio ? "-studio" : "");
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.avenskyPrint = uniform;
    shader.uniforms.avSideFrame = {value:printFrame(id,crop)};
    shader.vertexShader = "attribute vec3 avenskyPanel;\nvarying vec3 vPanel;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vPanel = avenskyPanel;");
    shader.fragmentShader = (shape ? cropShader("avSideCrop") + "uniform vec4 avSideFrame;\n" : "") +
      "uniform sampler2D avenskyPrint;\nvarying vec3 vPanel;\n" +
      shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec4 vinyl = ${shape ? `avSideCrop(avenskyPrint, vPanel.xy, avSideFrame, ${shape}.0)` : "texture2D(avenskyPrint, vPanel.xy)"};
        float ink = vinyl.a * smoothstep(0.995, 1.01, abs(vPanel.z))
          ${shape ? "" : "* step(0.0, min(vPanel.x, vPanel.y)) * step(max(vPanel.x, vPanel.y), 1.0)"};
        diffuseColor.rgb = mix(diffuseColor.rgb, vinyl.rgb, ink);
      `).replace("#include <metalnessmap_fragment>", `
        #include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.12, ink);
      `);
    // A studio bounce keeps ink readable on highly occluded door panels.
    // Preserve highlights, clear coat, unprinted paint and world lighting.
    if (studio) shader.fragmentShader = shader.fragmentShader.replace("#include <aomap_fragment>", `
      #include <aomap_fragment>
      reflectedLight.indirectDiffuse += ink * max(
        vinyl.rgb * 0.30 - reflectedLight.indirectDiffuse - reflectedLight.directDiffuse, vec3(0.0));
    `);
  };
  material.needsUpdate = true;
  return () => {
    uniform.value = null;
    material.onBeforeCompile = previous;
    material.customProgramCacheKey = previousKey;
    material.needsUpdate = true;
  };
}

/** The root must be a prepared visual with instance-owned body materials.
 * Never attach a projection to cached GLTF geometry. Only the UV attribute
 * belongs to the temporary geometry, which borrows all other GPU buffers. */
export function applyPanelPrint(root: Object3D, model: string, source: WrapFit, texture: Texture, studio = false, crop = "factory", id = "") {
  if (!supportsGarageWraps(model)) return () => {};
  const fit = WRAP_FITS[model];
  const cropped = cropIndex(crop) !== 0;
  const radius = (fit.top - fit.bottom)*.46;
  const restore: Array<() => void> = [];
  const painted = new Set<MeshStandardMaterial>();
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const local = new Matrix4(), point = new Vector3();
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const selected = materials.filter((material): material is MeshStandardMaterial =>
      material instanceof MeshStandardMaterial && isVehicleBodyMaterial(material.name, model));
    if (!selected.length) return;
    const original = mesh.geometry;
    const position = original.getAttribute("position");
    if (!position) return;
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    const uv = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(local);
      if (cropped) point.set((-point.z-fit.center)/radius,
        (point.y-(fit.top+fit.bottom)*.5)/radius,point.x/fit.side);
      else projectPanel(point, fit, source);
      point.toArray(uv, i * 3);
    }
    // A geometry wrapper retains the exact group/index layout of split doors,
    // multi-material panels and draw-call batches.
    const geometry = new BufferGeometry();
    geometry.index = original.index;
    geometry.attributes = { ...original.attributes, avenskyPanel: new BufferAttribute(uv, 3) };
    geometry.morphAttributes = original.morphAttributes;
    geometry.morphTargetsRelative = original.morphTargetsRelative;
    geometry.groups = original.groups;
    geometry.drawRange = original.drawRange;
    geometry.boundingBox = original.boundingBox;
    geometry.boundingSphere = original.boundingSphere;
    mesh.geometry = geometry;
    selected.forEach(material => painted.add(material));
    restore.push(() => {
      if (mesh.geometry === geometry) mesh.geometry = original;
      geometry.index = null;
      geometry.attributes = { avenskyPanel: geometry.attributes.avenskyPanel };
      geometry.morphAttributes = {};
      geometry.dispose();
    });
  });
  for (const material of painted) restore.push(printOn(material, texture, studio, crop, id));
  return () => { for (const undo of restore.splice(0)) undo(); };
}

const activeImages = new Map<string, { image: Promise<Texture>; users: number }>();
/** Share each decoded print between the preview and a portrait bake, retiring
 * its GPU allocation when the last owner switches design or leaves. */
export function acquireGaragePrint(url: string) {
  const entry = activeImages.get(url) ?? {
    image: new TextureLoader().loadAsync(url).then(texture => {
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      return texture;
    }), users: 0,
  };
  entry.users++;
  activeImages.set(url, entry);
  return {
    image: entry.image,
    release() {
      if (--entry.users) return;
      activeImages.delete(url);
      void entry.image.then(texture => texture.dispose(), () => {});
    },
  };
}

export function mountGarageWrap(root: Object3D, model: string, id?: string,
  { studio = false, invalidate, crop = "factory" }: { crop?: string; studio?: boolean; invalidate?: () => void } = {}) {
  const wrap = garageWrap(id);
  if (!wrap || !supportsGarageWraps(model)) return;
  const handle = acquireGaragePrint(wrap.url);
  let live = true, restore: (() => void) | undefined;
  let project: (() => () => void) | undefined;
  const ready = handle.image.then(texture => {
    if (!live) return false;
    project = () => applyPanelPrint(root, model, WRAP_FITS[wrap.source], texture, studio, crop, wrap.id);
    restore = project();
    invalidate?.();
    return true;
  }, () => {
    if (live) console.warn("Unable to load garage wrap", wrap.id);
    return false;
  });
  return {
    ready,
    // Each print borrows the fitted positions. Remove its UV wrapper
    // before replacing those positions, then reuse the decoded texture.
    refit<T>(update: () => T): T {
      if (!live || !project) return update();
      restore?.();
      restore = undefined;
      try { return update(); }
      finally { if (live && project) restore = project(); }
    },
    dispose() {
      if (!live) return;
      live = false;
      restore?.();
      project = undefined;
      handle.release();
    }
  };
}
