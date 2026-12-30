import { CatmullRomCurve3, MathUtils, Mesh, MeshStandardMaterial, TubeGeometry, Vector3, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Fitted seal centerlines in millimeters, relative to TT27_Sprung. Fit to the
// body/flare junction across 105 radial cuts per arch. The body centerline
// is 1.5 mm right of the sprung origin, and the two sides share a profile.
const front = [
  [975,587,1236], [947,629,1233], [941,706,1233], [943,800,1242], [943,910,1261],
  [949,980,1300], [950,1048,1380], [951,1077,1437], [990,1091,1561], [1017,1096,1671],
  [1030,1096,1794], [1024,1086,1914], [1004,1068,2022], [974,1017,2151], [944,956,2244],
  [933,910,2291], [958,823,2326], [978,775,2338], [989,731,2348],
];
const rear = [
  [1085,669,-2040], [1072,713,-2039], [1053,793,-2021], [1005,889,-1998], [948,1005,-1965],
  [937,1060,-1906], [927,1118,-1807], [934,1132,-1746], [963,1134,-1618], [980,1133,-1504],
  [983,1125,-1374], [970,1111,-1243], [960,1097,-1173], [962,1079,-1133], [966,987,-996],
  [999,890,-948], [1035,817,-931], [1068,721,-907], [1084,631,-905],
];

const paint = "Midnight blue | TRD metallic", orange = "Flare | competition orange";
// Verify one outboard landmark per part in the sprung frame before fitting.
const panels = new Map<string, [string, number, number, number, number, number, number]>([
  ["fenders_00", [paint, 4384, 20136, 2848, 1.071, .580, 1.248]],
  ["bumper_front_01", [paint, 1343, 5004, 556, 1.024, .706, 2.310]],
  ["fenders_01", [orange, 3455, 16356, 2934, 1.188, 1.021, 1.647]],
  ["trunk_43", [paint, 9851, 44664, 4253, 1.101, .613, -1.996]],
  ["trunk_42", [orange, 3036, 15108, 1220, 1.177, .795, -1.936]],
]);

export function fitBajaPanels(root: Object3D) {
  const sprung = root.getObjectByName("TT27_Sprung");
  if (!sprung || sprung.getObjectByName("TT27_ArchSeals")) return;
  const found = new Map<string, Mesh>();
  let duplicate = false;
  sprung.updateWorldMatrix(true, false);
  const inverse = sprung.matrixWorld.clone().invert();
  sprung.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const name = mesh.parent?.name ?? "", expected = panels.get(name);
    if (!expected) return;
    const [material, vertices, indices, landmark, x, y, z] = expected;
    const positions = mesh.geometry.getAttribute("position");
    if (mesh.material.name !== material || positions?.count !== vertices || mesh.geometry.index?.count !== indices) return;
    mesh.updateWorldMatrix(true, false);
    const p = new Vector3().fromBufferAttribute(positions, landmark).applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
    if (!(p.distanceTo(new Vector3(x,y,z)) < .002)) return;
    if (found.has(name)) duplicate = true;
    found.set(name, mesh);
  });
  if (duplicate || found.size !== panels.size) return;

  const tubes = [front, rear].flatMap(profile => [-1, 1].map(side => {
    const path = profile.map(([x,y,z]) => new Vector3(side * x + 1.5, y, z).multiplyScalar(.001));
    return new TubeGeometry(new CatmullRomCurve3(path), 64, .0055, 5);
  }));
  const geometry = mergeGeometries(tubes);
  for (const tube of tubes) tube.dispose();
  if (!geometry) return;
  const material = new MeshStandardMaterial({ name: "Baja arch rubber", color: 0x14171a, roughness: .82 });
  const trim = new Mesh(geometry, material);
  trim.name = "TT27_ArchSeals";
  sprung.add(trim);
  const frontRestore = softenShoulder(sprung, found.get("fenders_00")!, true);
  const rearRestore = softenShoulder(sprung, found.get("trunk_43")!, false);
  return () => {
    frontRestore?.();
    rearRestore?.();
    trim.removeFromParent();
    geometry.dispose();
    material.dispose();
  };
}

// The wide-body extension leaves a sharp reflection above the rear edge of
// each arch. Soften only those four patches on the two painted outer panels.
// Keep the original positions, UVs, panel edges, and tangent handedness.
function softenShoulder(sprung: Object3D, mesh: Mesh, front: boolean) {
  const source = mesh.geometry;
  const { position, normal, tangent } = source.attributes;
  if (!normal || !tangent) return;

  // Measure in the sprung frame so that garage and driving transforms cancel.
  mesh.updateWorldMatrix(true, false);
  const frame = sprung.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const y = front ? 1.094 : 1.149, z = front ? 1.41 : -1.934;
  const p = new Vector3(), n = new Vector3();
  const patch: { i: number; side: number; weight: number }[] = [], average = new Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(frame);
    if (Math.abs(p.x) < .7 || Math.abs(p.y - y) > .156 || Math.abs(p.z - z) > .29) continue;
    const side = Math.sign(p.x);
    n.fromBufferAttribute(normal, i);
    const edge = Math.hypot((p.y - y) / .156, (p.z - z) / .29);
    const weight = (1 - MathUtils.smoothstep(edge, .15, 1)) * MathUtils.smoothstep(n.x * side, .51, .8);
    if (weight <= 0) continue;
    n.x *= side;
    average.addScaledVector(n, weight);
    patch.push({ i, side, weight });
  }
  if (!patch.length) return;
  average.normalize();
  const copy = source.clone();
  for (const a of patch) {
    p.copy(average);
    p.x *= a.side;
    n.fromBufferAttribute(normal, a.i);
    const strength = .8 * a.weight * MathUtils.smoothstep(n.dot(p), .64, .91);
    if (strength <= 0) continue;
    n.lerp(p, strength).normalize();
    p.fromBufferAttribute(tangent, a.i).projectOnPlane(n).normalize();
    copy.attributes.normal.setXYZ(a.i, n.x, n.y, n.z);
    copy.attributes.tangent.setXYZ(a.i, p.x, p.y, p.z);
  }
  mesh.geometry = copy;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = source;
    copy.dispose();
  };
}
