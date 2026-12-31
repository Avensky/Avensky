import { Mesh, type MeshStandardMaterial, type Scene } from "three";
import { detailPalmMaterials } from "../../world/palmMaterials.ts";
import { palmStation } from "../../world/palmStation.ts";

// Use the same station builder and forecourt as Free Drive. These meshes
// belong to this preview only. No road sectors, admission or occupancy.
export function mountBenchPreview(scene: Scene, materials: MeshStandardMaterial[]) {
  const releaseDetail = detailPalmMaterials(materials);
  const meshes = palmStation().map(({ geometry, layer }) => {
    const mesh = new Mesh(geometry, materials[layer - 1]);
    mesh.receiveShadow = layer === 2 || layer === 7;
    scene.add(mesh);
    return mesh;
  });
  return () => {
    for (const mesh of meshes) {
      scene.remove(mesh);
      mesh.geometry.dispose();
    }
    releaseDetail();
  };
}
