import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, SkinnedMesh,
  Vector3, type Object3D,
} from "three";

const name = "Recovery amber modules";
const dim = new Color(0x854814), bright = new Color(0xffe285);

// Each bank fits one half of the existing housing. Opaque front, rear,
// end-cap and bevel lenses share a draw. No extra lights or shadow maps.
function modules(side: number) {
  const positions: number[] = [], colors: number[] = [];
  const tint = new Color();
  function strip(x: number, z: number, length: number, dx: number, dz: number, panels: number) {
    const step = length / panels;
    const point = (t: number, y: number, offset: number) => {
      positions.push(x + dx * t + dz * offset, y, z + dz * t - dx * offset);
      colors.push(tint.r, tint.g, tint.b);
    };
    function face(a: number, b: number, h: number, d: number, color: number, bevel = 0) {
      tint.setHex(color);
      point(a, -h, d); point(a, h, d - bevel); point(b, h, d - bevel);
      point(a, -h, d); point(b, h, d - bevel); point(b, -h, d);
    }
    for (let i = 0; i < panels; ++i) {
      const a = i * step, b = a + step;
      face(a, b, .023, 0, 0x4a3121);
      face(a + .004, b - .004, .020, .001, 0xff8d13);
      face(a + .007, b - .007, .014, .002, 0xffbe30);
      for (let j = 0; j < 5; ++j) {
        const mid = a + (j + .5) * step / 5;
        face(mid - .007, mid + .007, .010, .003, 0xfff8dc);
      }
      if (panels === 5) {
        // Carry the amber return up the sloping top of the housing.
        const first = positions.length;
        face(a + .004, b - .004, .007, .001, 0xfda026, .056);
        for (let k = first + 1; k < positions.length; k += 3) positions[k] += .029;
      }
    }
  }
  const left = side === -1 ? -.624 : .012, right = left + .612;
  strip(right, .159, .612, -1, 0, 5);
  strip(left, -.159, .612, 1, 0, 5);
  strip(side * .628, -side * .096, .192, 0, side, 2);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const lens = new Mesh(geometry, material);
  lens.name = side < 0 ? "Amber left" : "Amber right";
  return lens;
}

export function mountRecoveryBar(root: Object3D) {
  if (root.getObjectByName(name)) return;
  const crane = root.getObjectByName("towtruck_LOD0")?.getObjectByName("Mesh_1");
  if (!(crane instanceof SkinnedMesh) || Array.isArray(crane.material) || crane.material.name !== "Tow | crane material") return;
  const { index, attributes } = crane.geometry;
  if (!(attributes.position?.count === 6528 && index?.count === 14673 ||
        attributes.position?.count === 4776 && index?.count === 9456)) return;
  root.updateWorldMatrix(true, false);
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert().multiply(crane.matrixWorld);
  for (const [i, x, z] of [[2159, .64356, -.59045], [2171, -.60817, -.27640]]) {
    const corner = crane.getVertexPosition(i, new Vector3()).applyMatrix4(toRoot);
    if (!(corner.distanceTo(new Vector3(x, 2.07226, z)) < .001)) return;
  }
  const group = new Group(), left = modules(-1), right = modules(1);
  group.name = name;
  group.position.set(.017695, 2.05115, -.433425);
  root.add(group.add(left, right));

  // A single smooth pulse per side per 1.4 seconds. A reduced-motion
  // preference keeps both banks steadily illuminated.
  function update(seconds: number, steady: boolean) {
    const wave = Math.cos(seconds * (Math.PI * 2 / 1.4));
    left.material.color.copy(dim).lerp(bright, steady ? .72 : ((1 + wave) / 2) ** 2);
    right.material.color.copy(dim).lerp(bright, steady ? .72 : ((1 - wave) / 2) ** 2);
  }
  update(0, true);
  return {
    update,
    dispose() {
      if (!group.parent) return;
      group.removeFromParent();
      for (const lens of [left, right]) {
        lens.material.dispose();
        lens.geometry.dispose();
      }
    },
  };
}
