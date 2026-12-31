import { Box3, Group, Vector3, type Object3D } from "three";
import type { useAssetGLTF } from "../../assets/useAssetGLTF";
import type { ShopModel } from "./garageShop";
import { garageDisplayLift } from "./garageDisplayLift.ts";

type GLTF = ReturnType<typeof useAssetGLTF>;
const libraries = new WeakMap<GLTF, Map<number, Object3D>>();

// Only index an exterior library once. A copy owns its transform, while the
// loader owns the geometry, textures and materials shared by the room and tiles.
export function garageShopModel(gltf: GLTF, model: ShopModel) {
  if (model.displayLift) return garageDisplayLift(gltf.scene, model);
  let source: Object3D | undefined = gltf.scene;
  if (typeof model.node === "string") {
    // Workshop bundles have stable named roots so re-exporting can reorder nodes.
    source = gltf.scene.children.find(child => child.name === model.node);
  } else if (model.node !== undefined) {
    let nodes = libraries.get(gltf);
    if (!nodes) {
      const index = new Map<number, Object3D>();
      gltf.scene.traverse(child => {
        const node = gltf.parser.associations.get(child)?.nodes;
        if (node !== undefined) index.set(node, child);
      });
      libraries.set(gltf, index);
      nodes = index;
    }
    source = nodes.get(model.node);
  }
  if (!source) throw Error("Missing workshop model " + model.node);
  source.updateWorldMatrix(true, false);
  const copy = source.clone(true);
  copy.matrix.copy(source.matrixWorld);
  copy.matrixAutoUpdate = false;
  const group = new Group();
  group.name = model.label;
  group.add(copy);
  const bounds = new Box3().setFromObject(group, true);
  if (bounds.isEmpty()) throw Error("Empty workshop model " + model.code);
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  // Existing library roots use their authored fit box. Prepared interior GLBs
  // already use metres: preserve proportions and actual thickness, then align
  // the local floor/footprint center for the garage's x/z/yaw placement schema.
  if (model.normalization !== "authored-meters")
    group.scale.fromArray(model.size).divide(size.max(new Vector3(.0001, .0001, .0001)));
  group.position.set(-center.x, -bounds.min.y, -center.z).multiply(group.scale);
  return group;
}
