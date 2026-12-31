import { Box3, DoubleSide, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, Vector3, type Texture } from "three";
import { geographicTreeCanopy } from "../worldBuilder/scene/geographicTreeCanopy.ts";
import { leafMotion } from "../worldBuilder/scene/leafMotion.ts";

/** Native photographed foliage. The shared atlas remains loader-owned; this
 * layer owns only its derived geometry, materials and instance buffers. */
export function createSouthBayUnderstorey(texture: Texture, coarse = false) {
  const time = { value: 0 };
  function geometry(species: "chamise" | "laurel-sumac") {
    const mesh = geographicTreeCanopy(species, coarse ? "coarse" : "middle");
    mesh.computeBoundingBox();
    const box = mesh.boundingBox as Box3, size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
    mesh.translate(-center.x, -box.min.y, -center.z);
    mesh.scale(1 / size.x, 1 / size.y, 1 / size.z);
    mesh.computeBoundingBox(); mesh.computeBoundingSphere();
    return mesh;
  }
  const geometries = { chamise: geometry("chamise"), "laurel-sumac": geometry("laurel-sumac") };
  const material = new MeshStandardMaterial({ map: texture, alphaTest: .3, alphaToCoverage: true,
    side: DoubleSide, vertexColors: true, roughness: .92 });
  material.onBeforeCompile = (...args) => leafMotion(time)(...args);
  material.customProgramCacheKey = () => "south-bay-understorey-v1";
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: texture, alphaTest: .3, side: DoubleSide });
  depth.onBeforeCompile = (...args) => leafMotion(time)(...args);
  depth.customProgramCacheKey = () => "south-bay-understorey-depth-v1";
  return { geometries, material, depth,
    updateTime(seconds: number) { time.value = seconds; },
    triangles: Object.fromEntries(Object.entries(geometries).map(([id, mesh]) => [id, mesh.index!.count / 3])),
    dispose() { Object.values(geometries).forEach(mesh => mesh.dispose()); material.dispose(); depth.dispose(); },
  };
}
