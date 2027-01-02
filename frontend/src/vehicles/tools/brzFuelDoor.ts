import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Object3D } from "three";

// The wide-body kit has an open fuel door. Looking through it reveals the
// recessed inner shell, which catches a different highlight. These are the
// existing aperture vertices in outward winding order, starting at a corner
// from which the lid's triangle fan clears the shell. The LODs bake the
// hero fender's half-turn into their coordinates.
const apertures = [
  { vertices: 3329, indices: 3456, hero: true,
    rim: [140, 195, 69, 51, 39, 14, 84, 86, 75, 0, 110, 111, 45, 29, 107, 150, 74, 24, 26, 78, 186, 6] },
  { vertices: 14500, indices: 33789, hero: false,
    rim: [9071, 9073, 9074, 9076, 9077, 9063, 9066, 9067, 9068, 9069, 9070] },
  { vertices: 2277, indices: 9861, hero: false, rim: [1451, 1452, 1453, 1454, 1455, 1456, 1457, 1450] },
  { vertices: 840, indices: 3069, hero: false, rim: [500, 501, 502, 503] },
];
const fitted = new WeakMap<BufferGeometry, BufferGeometry>();

/** Apply to the BRZ instance, before material splitting and static batching.
 * The lid stays in the fender draw, with its paint, clear coat and wrap. */
export function fitBrzFuelDoor(root: Object3D) {
  const mesh = root.getObjectByName("Mesh167_body_0") ?? root.getObjectByName("paint");
  if (!(mesh instanceof Mesh)) return;
  const hero = mesh.name === "Mesh167_body_0";
  if (mesh.material.name !== (hero ? "body" : "paint")) return;
  const source: BufferGeometry = mesh.geometry;
  const cached = fitted.get(source);
  if (cached) { mesh.geometry = cached; return; }
  const { index, attributes: { position, normal } } = source;
  if (!index || !position || !normal || source.groups.length) return;
  const fit = apertures.find(a => a.hero === hero && a.vertices === position.count && a.indices === index.count);
  if (!fit) return;

  const { rim } = fit;
  const side = hero ? 1 : -1;
  // Reject re-ordered exports even if their buffer lengths still match.
  const y0 = position.getY(rim[0]), z0 = position.getZ(rim[0]);
  let dy = 0, dz = 0;
  for (const [i, id] of rim.entries()) {
    const x = side * position.getX(id), y = position.getY(id), z = side * position.getZ(id);
    if (!(x > .785 && x < .867 && y > .650 && y < .780 && z > 1.43 && z < 1.65)) return;
    const nextY = y - y0, nextZ = position.getZ(id) - z0;
    if (i >= 2 && side * (dy * nextZ - dz * nextY) <= 0) return;
    dy = nextY;
    dz = nextZ;
  }
  const faces = new Uint16Array(index.count + 3 * (rim.length - 2));
  faces.set(index.array);
  for (let i = 2; i < rim.length; i++)
    faces.set([rim[0], rim[i - 1], rim[i]], index.count + (i - 2) * 3);

  // Normals around the cutout face inwards. Follow the quarter panel's
  // measured slope across the lid, leaving the surrounding reveal intact.
  const normals = normal.clone(), n = new Vector3();
  for (const id of rim) {
    n.set(side, .50 + 1.4 * (position.getY(id) - .715), side * .22).normalize();
    normals.setXYZ(id, n.x, n.y, n.z);
  }
  const view = new BufferGeometry();
  view.attributes = { ...source.attributes, normal: normals };
  view.setIndex(new BufferAttribute(faces, 1));
  fitted.set(source, view);
  mesh.geometry = view;
  function release() {
    source.removeEventListener("dispose", release);
    fitted.delete(source);
    view.dispose();
  }
  source.addEventListener("dispose", release);
}
