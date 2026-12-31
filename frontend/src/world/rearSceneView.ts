import {
  BoxGeometry, Frustum, Matrix4, MeshStandardMaterial, PlaneGeometry, ShaderMaterial,
  type Camera, type InstancedMesh, type Scene,
} from "three";
import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };
import { createRearBoxDraw } from "./rearBoxDraw.ts";
import { swells } from "./coastalWaves.ts";

// conditionsAt mixes these amplitudes, then the water vertex shader adds
// the displacement in world Y after applying the instance and model matrices.
const waveHeight = swells.reduce((sum, wave) => sum + Math.abs(wave.amplitude), 0) * Math.max(
  ...cycle.phases.map(p => p.swell), ...cycle.regions.map(r => r.swell),
  cycle.cyclone.eyeSwell, cycle.cyclone.wallSwell,
);

type Clip = (viewProjection: Matrix4) => (() => void) | undefined;
const scenes = new WeakMap<Scene, Set<Clip>>();

function register(scene: Scene, mesh: InstancedMesh, clip: Clip) {
  const { geometry, material } = mesh;
  const position = geometry.getAttribute("position"), index = geometry.index;
  const apply: Clip = projection => {
    if (!mesh.visible || mesh.count <= 0 || mesh.count > mesh.instanceMatrix.count ||
        mesh.geometry !== geometry || mesh.material !== material || geometry.index !== index ||
        geometry.getAttribute("position") !== position || !index || index.version !== 0 ||
        !("version" in position) || position.version !== 0 || geometry.drawRange.start !== 0 ||
        geometry.drawRange.count !== Infinity) return;
    return clip(projection);
  };
  let entries = scenes.get(scene);
  if (!entries) scenes.set(scene, entries = new Set());
  entries.add(apply);
  return () => { entries.delete(apply); };
}

/** Only the nested exterior view owns these limits. Keep the original slot
 * order, transforms, colors, damage masks and forward GPU buffers intact. */
export function withRearSceneView<T>(scene: Scene, camera: Camera, render: () => T): T {
  const entries = scenes.get(scene);
  if (!entries?.size || scene.overrideMaterial) return render();
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const restore: (() => void)[] = [];
  try {
    for (const apply of entries) {
      const undo = apply(projection);
      if (undo) restore.push(undo);
    }
    return render();
  } finally {
    for (let i = restore.length - 1; i >= 0; i--) restore[i]();
  }
}

export function registerCoastalWater(scene: Scene, mesh: InstancedMesh) {
  const { geometry, material } = mesh;
  const frustum = new Frustum(), tile = new Matrix4();
  const shader = material instanceof ShaderMaterial && material.vertexShader;
  return register(scene, mesh, projection => {
    if (!(geometry instanceof PlaneGeometry) || !(material instanceof ShaderMaterial) ||
        material.vertexShader !== shader || material.wireframe) return;
    const { width, height, widthSegments: cols, heightSegments: rows } = geometry.parameters;
    if (width !== 1 || height !== 1 || geometry.index?.count !== 6 * cols * rows) return;
    frustum.setFromProjectionMatrix(projection);
    const count = mesh.count;
    let end = 0, first = rows, last = 0;
    for (let i = 0; i < count; i++) {
      mesh.getMatrixAt(i, tile);
      const e = tile.premultiply(mesh.matrixWorld).elements;
      // PlaneGeometry rows run from local Z = -.5 to +.5 in the shader.
      // Bound each plane over the entire row width and maximum storm swell.
      // The remaining signed distance is linear in the row coordinate.
      let lo = 0, hi = 1;
      for (const { normal: { x, y, z }, constant } of frustum.planes) {
        const span = x * e[8] + y * e[9] + z * e[10];
        const center = x * e[12] + y * e[13] + z * e[14] + constant;
        const reach = .5 * Math.abs(x * e[0] + y * e[1] + z * e[2]) + waveHeight * Math.abs(y) + .05;
        const a = center + reach - .5 * span, b = center + reach + .5 * span;
        if (!Number.isFinite(a + b)) return;
        if (a < 0 && b < 0) { lo = 2; break; }
        if (a < 0) lo = Math.max(lo, a / (a - b));
        if (b < 0) hi = Math.min(hi, a / (a - b));
      }
      if (lo > hi) continue;
      end = i + 1;
      first = Math.min(first, Math.floor(lo * rows));
      last = Math.max(last, Math.ceil(hi * rows));
    }
    // One shared index range and an instance prefix. Interior gaps are
    // deliberately retained so this remains one draw with no buffer uploads.
    if (end === count && first === 0 && last === rows) return;
    mesh.count = end;
    if (end) geometry.setDrawRange(first * cols * 6, (last - first) * cols * 6);
    return () => { mesh.count = count; geometry.setDrawRange(0, Infinity); };
  });
}

export function registerRearBoxes(scene: Scene, mesh: InstancedMesh) {
  const { geometry, material } = mesh;
  const frustum = new Frustum(), local = new Matrix4();
  const draw = createRearBoxDraw(mesh);
  const unregister = register(scene, mesh, projection => {
    if (!(geometry instanceof BoxGeometry) || !(material instanceof MeshStandardMaterial) ||
        mesh.morphTexture || geometry.morphAttributes.position || material.transparent ||
        material.wireframe || material.displacementMap ||
        material.onBeforeCompile !== MeshStandardMaterial.prototype.onBeforeCompile) return;
    const { width, height, depth } = geometry.parameters;
    if (width !== 1 || height !== 1 || depth !== 1) return;
    frustum.setFromProjectionMatrix(local.multiplyMatrices(projection, mesh.matrixWorld));
    return draw.apply(frustum);
  });
  return () => { unregister(); draw.dispose(); };
}
