import {
  BufferGeometry, Frustum, Matrix4, Mesh, MeshStandardMaterial, StaticDrawUsage,
  type BufferAttribute, type InterleavedBufferAttribute, type Object3D, type PerspectiveCamera,
} from "three";
import { sidePreparation } from "./sidePreparation.ts";

type Attribute = BufferAttribute | InterleavedBufferAttribute;
const storage = (a: Attribute) => "data" in a ? a.data : a;
const tolerance = .0001;

// A door, lens and chassis usually move as a single rigid body. Record which
// triangles can reach this sensor once, in object coordinates. Only reject a
// triangle when all three vertices lie beyond the SAME homogeneous clip plane.
function* prepare(mesh: Mesh, position: Attribute, index: BufferAttribute, clip: Matrix4) {
  const source = mesh.geometry;
  const initial = clip.clone(), e = initial.elements;
  const positions = storage(position), version = positions.version, revision = index.version;
  const flags = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    if ((i & 511) === 0) yield;
    const a = position.getX(i), b = position.getY(i), c = position.getZ(i);
    const x = a * e[0] + b * e[4] + c * e[8] + e[12];
    const y = a * e[1] + b * e[5] + c * e[9] + e[13];
    const w = a * e[3] + b * e[7] + c * e[11] + e[15];
    // Each coefficient of x/y and w can drift by tolerance. Retain an
    // additional border for float rounding and the vehicle's paint surface.
    const edge = w + 2 * tolerance * (Math.abs(a) + Math.abs(b) + Math.abs(c) + 1) + .002;
    flags[i] = (x < -edge ? 1 : 0) | (x > edge ? 2 : 0) | (y < -edge ? 4 : 0) | (y > edge ? 8 : 0);
  }
  const batch = Array.isArray(mesh.userData.staticVehicleParts) && index.count > 3000;
  const kept: number[] = [];
  let visible = false;
  for (let i = 0; i < index.count; i += 3) {
    if ((i & 511) === 0) yield;
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (flags[a] & flags[b] & flags[c]) continue;
    visible = true;
    if (!batch) break;
    kept.push(a, b, c);
  }
  let subset: BufferGeometry | undefined;
  if (kept.length && kept.length < index.count / 2) {
    subset = new BufferGeometry();
    subset.attributes = source.attributes;
    subset.setIndex(kept);
    // Preserve the full geometry's sort center and conservative sphere.
    subset.boundingSphere = source.boundingSphere;
  }
  return {
    mesh, source, visible, subset,
    valid() {
      return source === mesh.geometry && source.index === index && index.version === revision &&
        source.attributes.position === position && storage(position) === positions && positions.version === version;
    },
    matches(current: Matrix4) {
      for (let i = 0; i < 16; i++) if (!(Math.abs(current.elements[i] - e[i]) <= tolerance)) return false;
      return true;
    },
    dispose() {
      if (!subset) return;
      // The display owns only the compact index. Three must not release the
      // vertex buffers shared with the original body or another vehicle.
      subset.attributes = {};
      subset.dispose();
    },
  };
}

function rigid(mesh: Mesh) {
  const { material, geometry } = mesh;
  return mesh.constructor === Mesh && !mesh.children.length && mesh.frustumCulled &&
    material instanceof MeshStandardMaterial && !material.displacementMap && !material.wireframe &&
    material.onBeforeCompile === MeshStandardMaterial.prototype.onBeforeCompile &&
    material.onBeforeRender === MeshStandardMaterial.prototype.onBeforeRender &&
    !geometry.morphAttributes.position && !geometry.hasAttribute("skinIndex") && !geometry.groups.length &&
    geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity;
}

export function createSideCameraMask(root: Object3D, camera: PerspectiveCamera) {
  type Entry = ReturnType<typeof prepare> extends Generator<void, infer T> ? T : never;
  const cache: Entry[] = [], changed: Entry[] = [];
  const projection = new Matrix4(), clip = new Matrix4(), frustum = new Frustum();
  function* scan() {
    // Ignore moving wheel and accessory subtrees. The body and lens both
    // move in world space between slices, so refresh their relative pose.
    for (const mesh of [...root.children]) {
      if (!(mesh instanceof Mesh) || !rigid(mesh) || !mesh.visible || !mesh.layers.test(camera.layers)) continue;
      const { index, attributes: { position } } = mesh.geometry;
      if (!index || !index.count || index.count % 3 || index.usage !== StaticDrawUsage ||
          !position || position.itemSize !== 3 || storage(position).usage !== StaticDrawUsage) continue;
      camera.updateWorldMatrix(true, false);
      mesh.updateWorldMatrix(true, false);
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
      if (!frustum.intersectsObject(mesh)) continue;
      const entry = yield* prepare(mesh, position, index, clip.multiplyMatrices(projection, mesh.matrixWorld));
      if (!entry.visible || entry.subset) cache.push(entry);
    }
  }
  return {
    warm: sidePreparation(scan()),
    draw(render: () => void) {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      try {
        for (const entry of cache) {
          const { mesh } = entry;
          if (mesh.parent !== root || !mesh.visible || !entry.valid() || !rigid(mesh) ||
              !entry.matches(clip.multiplyMatrices(projection, mesh.matrixWorld))) continue;
          if (!entry.visible) mesh.visible = false;
          else if (entry.subset) mesh.geometry = entry.subset;
          changed.push(entry);
        }
        render();
      } finally {
        for (const { mesh, visible, source, subset } of changed) {
          if (!visible) mesh.visible = true;
          else if (mesh.geometry === subset) mesh.geometry = source;
        }
        changed.length = 0;
      }
    },
    dispose() { for (const entry of cache) entry.dispose(); cache.length = 0; },
  };
}
