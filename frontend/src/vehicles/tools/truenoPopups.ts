import { Box3, BufferGeometry, Sphere, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";

// The standalone releases pack both sides into each draw. The kit versions
// have native hinges instead. Match both the draw and its topology before
// changing anything, including on the reduced-texture Project D release.
type Part = readonly [suffix: string, vertices: number, left: number, right: number, fixed?: number];
const standard: Part[] = [
  ["6", 3608, 1681, 1681],
  ["7", 439, 305, 305],
  ["8", 1029, 674, 674],
  ["9", 297, 239, 239],
  ["10", 276, 204, 204],
  ["11", 2194, 1528, 1528],
];
const projectD: Part[] = [
  ["cef6459", 215, 172, 172],
  ["6e6bfe2", 350, 192, 192],
  ["b8113a6", 870, 359, 361, 744],
  ["d7453a1", 2403, 1550, 1550, 98],
  ["faa91ad", 293, 168, 168],
];

function inspect(root: Object3D, prefix: string, [suffix, count, left, right, fixed = 0]: Part) {
  const mesh = root.getObjectByName(prefix + suffix);
  if (!(mesh instanceof Mesh) || !mesh.visible || !mesh.layers.mask || "isSkinnedMesh" in mesh ||
      !(mesh.material instanceof MeshStandardMaterial)) return;
  const source: BufferGeometry = mesh.geometry;
  const { index, attributes: { position }, groups, drawRange } = source;
  if (!index || index.count !== (left + right + fixed) * 3 || position?.count !== count ||
      groups.length || drawRange.start || drawRange.count < index.count) return;
  const frame = new Matrix4();
  for (let node: Object3D = mesh; node !== root; node = node.parent!) frame.premultiply(node.matrix);
  const runs: number[][] = [[], [], []];
  const boxes = [new Box3(), new Box3(), new Box3()];
  const local = new Vector3();
  const seen = new Uint8Array(count);
  const point = new Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const t = i / 3;
    // Project D's carbon hood shares the lid material and abuts the lid
    // edges. Its three independent index spans must remain on the body.
    const hood = suffix === "b8113a6" && (t >= 332 && t < 1000 || t >= 1309 && t < 1377 || t >= 1422 && t < 1430);
    let side = -1;
    for (let j = i; j < i + 3; ++j) {
      const v = index.getX(j);
      if (v >= count) return;
      const { x, y, z } = point.copy(local.fromBufferAttribute(position, v)).applyMatrix4(frame);
      const stationary = hood || suffix === "d7453a1" && z < 1.2;
      if (!stationary && !(Math.abs(x) > .35 && Math.abs(x) < .65 && y > .42 && y < .76 && z > 1.7 && z < 1.97)) return;
      const bucket = stationary ? 2 : x > 0 ? 0 : 1;
      if (side !== -1 && side !== bucket || seen[v] && seen[v] !== bucket + 1) return;
      side = bucket;
      if (!seen[v]) boxes[bucket].expandByPoint(local);
      seen[v] = bucket + 1;
      runs[bucket].push(v);
    }
  }
  if (runs[0].length !== left * 3 || runs[1].length !== right * 3 || runs[2].length !== fixed * 3) return;
  function piece(bucket: number) {
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(runs[bucket]);
    geometry.boundingBox = boxes[bucket];
    geometry.boundingSphere = boxes[bucket].getBoundingSphere(new Sphere());
    return geometry;
  }
  return { mesh, source, frame, piece, fixed };
}

export function fitTruenoPopups(id: string, root: Object3D) {
  const project = id === "review-trueno-ae86-project-d";
  const pandem = id === "review-trueno-ae86-pandem-v1";
  if (!project && !pandem && id !== "review-trueno-ae86-1985") return;
  const prefix = project ? "sprinterSM_Hood_0000_001_SM_Hood_0000_001_MAT_AE86_TRU_"
    : "AE86SK_Light_F_101_SK_Light_F_101_MI_Glass_Light";
  const draws: NonNullable<ReturnType<typeof inspect>>[] = [];
  for (const part of project ? projectD : standard) {
    const draw = inspect(root, prefix, part);
    if (!draw) return;
    draws.push(draw);
  }

  // Use the real cover, lens, reflector and brackets. The lens normal faces
  // down when parked and rotates to point forward at full travel.
  const hinges = [1, -1].map((sign, side) => {
    const hinge = new Group();
    hinge.name = side ? "TruenoPopupRight" : "TruenoPopupLeft";
    hinge.position.set(sign * .495, project ? .7 : pandem ? .637 : .745, project ? 1.73 : pandem ? 1.768 : 1.774);
    const offset = new Matrix4().makeTranslation(-hinge.position.x, -hinge.position.y, -hinge.position.z);
    const lens = new MeshStandardMaterial({ color: 0xb7c0c5, roughness: .22, metalness: .35, emissive: 0xfff1cf, emissiveIntensity: 0 });
    for (const draw of draws) {
      const { mesh, frame, piece } = draw;
      const moving = new Mesh(piece(side), draw === draws[0] ? lens : mesh.material);
      moving.name = mesh.name + "-pod-" + side;
      moving.matrixAutoUpdate = false;
      moving.matrix.multiplyMatrices(offset, frame);
      moving.layers.mask = mesh.layers.mask;
      moving.castShadow = mesh.castShadow;
      moving.receiveShadow = mesh.receiveShadow;
      moving.renderOrder = mesh.renderOrder;
      hinge.add(moving);
    }
    root.add(hinge);
    return { hinge, lens };
  });
  const restore = draws.map(({ mesh, source, piece, fixed }) => {
    if (fixed) {
      const stationary = piece(2);
      mesh.geometry = stationary;
      return () => {
        if (mesh.geometry === stationary) mesh.geometry = source;
        stationary.dispose();
      };
    }
    mesh.visible = false;
    return () => { mesh.visible = true; };
  });

  function move({ hinge, lens }: typeof hinges[number], open: number, power: number) {
    open = Math.max(0, Math.min(open, 1));
    hinge.rotation.x = -(project ? 1.09 : 1.29) * open;
    lens.emissiveIntensity = power ? (power === 2 ? 3 : 1.45) * Math.max(0, (open - .85) / .15) : 0;
  }
  let disposed = false;
  return {
    set(left: number, right: number, power = 0) {
      move(hinges[0], left, power);
      move(hinges[1], right, power);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const { hinge, lens } of hinges) {
        hinge.removeFromParent();
        for (const part of hinge.children) if (part instanceof Mesh) part.geometry.dispose();
        lens.dispose();
      }
      for (const undo of restore) undo();
    },
  };
}
