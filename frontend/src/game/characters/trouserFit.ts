import { BufferGeometry, DoubleSide, MathUtils, Ray, Triangle, Vector3, type SkinnedMesh } from "three";
import { triangleWeights } from "./gownBodiceFit";
import { blendGownSkin } from "./gownDrape";
import { wardrobeCoverageSurface } from "./wardrobeCoverage";

/** Keep the front bands over the leg and transfer the donor's knee bend to the cords. */
export function fitFrontLacing(mesh: SkinnedMesh, body: BufferGeometry) {
  const surface = wardrobeCoverageSurface(body, [.1, .76]);
  if (!surface) return;
  const index = surface.geometry.getIndex()!;
  const skin = body.getAttribute("position"), normals = body.getAttribute("normal");
  const geometry = mesh.geometry.clone(), positions = geometry.getAttribute("position");
  const point = new Vector3(), normal = new Vector3(), temp = new Vector3(), bary = new Vector3();
  const hit = { point: new Vector3(), faceIndex: 0, distance: 0 };
  const tri = new Triangle();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    const blend = MathUtils.smoothstep(point.y, .12, .165) * (1 - MathUtils.smoothstep(point.y, .66, .735));
    if (!blend || !surface.closestPointToPoint(point, hit, 0, .042)) continue;
    const face = hit.faceIndex * 3;
    const vertices = [index.getX(face), index.getX(face + 1), index.getX(face + 2)];
    tri.setFromAttributeAndIndices(skin, vertices[0], vertices[1], vertices[2]);
    if (!tri.getBarycoord(hit.point, bary)) continue;
    normal.set(0, 0, 0);
    for (const [k, v] of vertices.entries()) normal.addScaledVector(temp.fromBufferAttribute(normals, v), bary.getComponent(k));
    normal.normalize();
    const front = blend * MathUtils.smoothstep(normal.z, -.3, .4);
    if (!front) continue;
    const gap = temp.subVectors(point, hit.point).dot(normal);
    point.addScaledVector(normal, front * Math.max(0, .005 - gap));
    positions.setXYZ(i, point.x, point.y, point.z);
    blendGownSkin(geometry, i, triangleWeights(body, vertices, bary, front), 1 - front);
  }
  surface.geometry.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

/** This UV island is the fourth rear flounce, exported inside the trouser material. */
export function isBottomFlounce(u: number, v: number) {
  return u < .45 && v < .39;
}

/** Keep the layered back clear of the seat, including inside the deep folds. */
export function fitRibbonFlares(meshes: SkinnedMesh[]) {
  const pants = meshes.find(mesh => mesh.name === "CLOTH_PANTS_04_FABRIC");
  const trim = meshes.find(mesh => mesh.name === "CLOTH_PANTS_04_TRIM");
  if (!pants || !trim) return [];
  const source = pants.geometry, index = source.getIndex(), uv = source.getAttribute("uv");
  if (!index || !uv || !trim.geometry.hasAttribute("uv")) return [];
  const seat = new BufferGeometry().setAttribute("position", source.getAttribute("position"));
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    if (!isBottomFlounce(uv.getX(a), uv.getY(a))) faces.push(a, index.getX(i + 1), index.getX(i + 2));
  }
  const surface = wardrobeCoverageSurface(seat.setIndex(faces), [.79, 1.01]);
  seat.dispose();
  if (!surface) return [];
  const ray = new Ray(), point = new Vector3();
  const fitted: BufferGeometry[] = [];
  for (const mesh of [pants, trim]) {
    const geometry = mesh.geometry.clone();
    const positions = geometry.getAttribute("position"), pattern = geometry.getAttribute("uv");
    for (let i = 0; i < positions.count; i++) {
      const u = pattern.getX(i), v = pattern.getY(i);
      if (mesh === pants && !isBottomFlounce(u, v)) continue;
      point.fromBufferAttribute(positions, i);
      if (point.z > .035 || point.y > 1.005) continue;
      // Extend the hidden edge under the preceding tier. Preserve the scalloped hems.
      if (v > .24) {
        const edge = v < .285 ? .241 : v < .333 ? .289 : .337;
        point.y += .019 * (1 - MathUtils.smoothstep(v, edge, edge + .029));
        positions.setY(i, point.y);
      }
      ray.origin.set(0, point.y, .016);
      ray.direction.subVectors(point, ray.origin);
      const radius = ray.direction.length();
      if (!radius) continue;
      ray.direction.normalize();
      // Cast inward to use the outside of the seat even where trouser panels overlap.
      ray.origin.addScaledVector(ray.direction, .26);
      ray.direction.negate();
      const hit = surface.raycastFirst(ray, DoubleSide, .02, .20);
      if (!hit) continue;
      const clearance = mesh === pants ? .006 : v < .235 ? .015 : v < .285 ? .012 : .009;
      if (radius >= .26 - hit.distance + clearance) continue;
      ray.at(hit.distance - clearance, point);
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    geometry.computeBoundingSphere();
    mesh.geometry = geometry;
    fitted.push(geometry);
  }
  surface.geometry.dispose();
  return fitted;
}
