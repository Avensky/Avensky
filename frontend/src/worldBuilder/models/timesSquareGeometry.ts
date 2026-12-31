import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { fittedCityBuildings, fittedCityModels, timesSquareFit } from "./timesSquareFit.mjs";

// Keep the proxy, the clickable preview and Rapier on the same measured faces.
// A material group or an artist mesh may span several different buildings.
export function timesSquareGeometry(onlyBuilding?: string) {
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const sections: { id: string; endFace: number }[] = [];
  const color = new Color();
  for (const { asset: id, position } of timesSquareFit.placements) {
    if (onlyBuilding && id !== onlyBuilding) continue;
    const asset = fittedCityModels.get(id)!;
    const building = fittedCityBuildings.has(id);
    for (const mesh of asset.colliders) {
      const start = vertices.length / 3;
      color.set(building ? (mesh.role === "roof" ? "#858586" : "#8b8480")
        : /curb|sidewalk|pavement/i.test(id) ? "#989494" : "#4c5157");
      for (const vertex of mesh.vertices) {
        vertices.push(vertex[0] + position[0], vertex[1] + position[1], vertex[2] + position[2]);
        colors.push(color.r, color.g, color.b);
      }
      for (const face of mesh.indices) indices.push(start + face[0], start + face[1], start + face[2]);
    }
    sections.push({ id, endFace: indices.length / 3 });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, sections };
}
