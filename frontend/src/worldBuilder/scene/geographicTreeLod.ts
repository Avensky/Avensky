import { Box3, Float32BufferAttribute, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";
import type { LayoutObject } from "../document/layoutDocument.ts";
import type { StagingScenery } from "../props/stagingScenery.ts";

// Only the close tier may fetch the original high-detail file. Missing
// intermediate files fall through to the visible stand or its portable mesh.
export function treeSources(definition: Pick<StagingScenery, "urls">, available: (url: string) => boolean) {
  const [near, ...reduced] = definition.urls;
  const coarse = reduced.filter(available).slice(-1);
  const middle = reduced.length > 1 && available(reduced[0]) && reduced[0] !== coarse[0] ? [reduced[0]] : [];
  return { close: [near, ...reduced].filter(url => url && available(url)), middle, coarse };
}

// Small spatial batches keep an entire district's foliage out of a single
// bounding sphere. The source primitive is shared by every tile of its species.
export function treeTiles(items: LayoutObject[]) {
  const tiles = new Map<string, LayoutObject[]>();
  for (const item of items) {
    const [x, , z] = item.position;
    const key = Math.floor(x / 96) + ":" + Math.floor(z / 96);
    const tile = tiles.get(key);
    if (tile) tile.push(item);
    else tiles.set(key, [item]);
  }
  return tiles;
}

// Kit models and staging species use different axes, scales and root offsets.
// Precise world bounds include the GLB root and the skinned bind pose.
export function treeFrame(scene: Object3D): Pick<StagingScenery, "origin" | "rawSize"> {
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene, true);
  const center = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
  if (box.isEmpty() || !size.toArray().every(value => Number.isFinite(value) && value > 0)) {
    throw Error("Installed tree bounds unavailable");
  }
  return { origin: [center.x, box.min.y, center.z], rawSize: size.toArray() };
}

// Freeze the actual source pose once per GLB. Mesh.getVertexPosition includes
// bind matrices, bone weights and morphs; nested node transforms still apply.
// Keep the source material, UVs, vertex colors and the artist's leaf normals.
export function restTreePrimitives(scene: Object3D, definition: Pick<StagingScenery, "rawSize" | "origin">) {
  const {rawSize: [w, h, d], origin: [x, y, z]} = definition;
  const frame = new Matrix4().makeScale(1 / w, 1 / h, 1 / d)
    .multiply(new Matrix4().makeTranslation(-x, -y, -z));
  const primitives: { geometry: Mesh["geometry"]; material: Mesh["material"] }[] = [];
  scene.updateMatrixWorld(true);
  const point = new Vector3(), transform = new Matrix4();
  scene.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    const geometry = node.geometry.clone();
    const count = geometry.getAttribute("position").count;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) node.getVertexPosition(i, point).toArray(positions, 3 * i);
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    // Match Three's skin normal transform at the snapshot pose. Preserve
    // custom leaf normals, including on rigs with a rotated rest skeleton.
    if (node instanceof SkinnedMesh && geometry.hasAttribute("normal")) {
      const indices = node.geometry.getAttribute("skinIndex"), weights = node.geometry.getAttribute("skinWeight");
      const frames = node.skeleton.bones.map((bone, i) => node.bindMatrixInverse.clone()
        .multiply(bone.matrixWorld).multiply(node.skeleton.boneInverses[i]).multiply(node.bindMatrix));
      const normals = geometry.getAttribute("normal"), n = new Vector3();
      for (let i = 0; i < count; i++) {
        n.fromBufferAttribute(normals, i);
        point.set(0, 0, 0);
        for (let j = 0; j < 4; j++) {
          const weight = weights.getComponent(i, j);
          if (!weight) continue;
          const e = frames[indices.getComponent(i, j)].elements;
          point.x += weight * (e[0] * n.x + e[4] * n.y + e[8] * n.z);
          point.y += weight * (e[1] * n.x + e[5] * n.y + e[9] * n.z);
          point.z += weight * (e[2] * n.x + e[6] * n.y + e[10] * n.z);
        }
        point.normalize();
        normals.setXYZ(i, point.x, point.y, point.z);
      }
    }
    geometry.deleteAttribute("skinIndex");
    geometry.deleteAttribute("skinWeight");
    geometry.morphAttributes = {};
    geometry.applyMatrix4(transform.multiplyMatrices(frame, node.matrixWorld));
    geometry.computeBoundingSphere();
    primitives.push({ geometry, material: node.material });
  });
  if (!primitives.length) throw Error("Tree model has no visible mesh");
  return primitives;
}
