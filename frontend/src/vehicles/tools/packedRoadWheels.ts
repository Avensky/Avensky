import { Box3, BufferGeometry, Group, Mesh, Sphere, Vector3, type Matrix4, type Object3D } from "three";

interface Layout {
  // Front to rear. The last band on the semi is a pair of horizontal spares.
  cuts: number[];
  spares?: boolean;
  bike?: boolean;
  // The tire must come first as it establishes the hub at each corner.
  parts: [material: string, vertices: number, indices: number][];
}

const layouts = new Map<string, Layout>([
  ["review-kawasaki-ninja-cyberpunk", { cuts:[0], bike:true, parts:[["1004",13415,45090]] }],
  ["review-wrangler-rubicon-4xe-2024", { cuts:[0], parts:[["tyre",34560,0],["rim",4440,0]] }],
  ["review-wrangler-sport-s-1941-2025", { cuts:[0], parts:[["tyre",34560,0],["main",5424,0]] }],
  ["stage-nissan-gt-r-black-edition", {
    cuts: [0],
    parts: [["tire", 3360, 14400], ["rim", 14047, 39060], ["breaks", 2560, 4800], ["Caliper", 1071, 2952]],
  }],
  ["stage-semi-truck-white-trailer", {
    cuts: [4.5, 0, -3.44, -4.66, -5.88], spares: true,
    parts: [["TR2x_027_tire", 17728, 88560], ["TR2x_002_rim", 38252, 171900]],
  }],
]);

type Slice = { geometry: BufferGeometry; center: Vector3; world: Box3 };
const cache = new WeakMap<BufferGeometry, { layout: Layout; matrix: Matrix4; slices: Slice[] }>();

// A part is one material primitive spanning the whole vehicle. Keep its vertex
// buffers shared across hubs and vehicle instances, with only the indices split.
function partition(mesh: Mesh, layout: Layout) {
  const { geometry, matrixWorld } = mesh;
  const cached = cache.get(geometry);
  if (cached?.layout === layout && cached.matrix.equals(matrixWorld)) return cached.slices;
  const positions = geometry.getAttribute("position"), index = geometry.index;
  const buckets = Array.from({ length: (layout.bike ? 1 : 2) * (layout.cuts.length + 1) - (layout.spares ? 1 : 0) },
    () => ({ indices: [] as number[], bounds: new Box3(), world: new Box3() }));
  const labels = new Uint8Array(positions.count), point = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(matrixWorld);
    let axle = 0;
    while (axle < layout.cuts.length && point.z < layout.cuts[axle]) axle++;
    const spare = layout.spares && axle === layout.cuts.length;
    const slot = layout.bike ? axle : 2 * axle + (!spare && point.x > 0 ? 1 : 0);
    labels[i] = slot;
    buckets[slot].world.expandByPoint(point);
    buckets[slot].bounds.expandByPoint(point.fromBufferAttribute(positions, i));
  }
  for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
    const a = index?.getX(i) ?? i, b = index?.getX(i + 1) ?? i+1, c = index?.getX(i + 2) ?? i+2;
    if (labels[a] !== labels[b] || labels[a] !== labels[c]) return;
    buckets[labels[a]].indices.push(a, b, c);
  }
  if (buckets.some(bucket => !bucket.indices.length)) return;
  const slices = buckets.map(({ indices, bounds, world }) => {
    const view = new BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) view.setAttribute(name, attribute);
    view.setIndex(indices);
    view.boundingBox = bounds;
    view.boundingSphere = bounds.getBoundingSphere(new Sphere());
    return { geometry: view, world, center: world.getCenter(new Vector3()) };
  });
  cache.set(geometry, { layout, matrix: matrixWorld.clone(), slices });
  return slices;
}

/** Work on a scene clone in vehicle space. Leave unknown exports intact. */
// Static garage models and portrait bakes don't run the steering rig.
// Split only validated rubber slots, retaining the source transform and all
// shared vertex buffers. The original rim and brake primitives stay batched.
export function prepareParkedTires(root: Object3D, id: string) {
  const layout = layouts.get(id);
  if (!layout || layout.bike) return;
  const [name,vertices,indices] = layout.parts[0];
  const candidates: Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse(mesh => {
    if (mesh instanceof Mesh && !mesh.children.length && mesh.material.name === name &&
      mesh.geometry.attributes.position?.count === vertices && (mesh.geometry.index?.count ?? 0) === indices)
      candidates.push(mesh);
  });
  if (candidates.length !== 1) return;
  const mesh = candidates[0], parent = mesh.parent;
  const slices = partition(mesh,layout);
  if (!slices || !parent) return;
  for (const slice of slices) {
    const piece = mesh.clone(false);
    piece.geometry = slice.geometry;
    parent.add(piece);
  }
  mesh.removeFromParent();
}

export function splitRoadWheels(root: Object3D, id: string, steering: Group) {
  const layout = layouts.get(id);
  if (!layout) return [];
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse(node => {
    if (node instanceof Mesh) meshes.push(node);
  });
  const parts: { mesh: Mesh; slices: Slice[]; fixed: boolean }[] = [];
  for (const [name, vertices, indices] of layout.parts) {
    const matches = meshes.filter(mesh => !Array.isArray(mesh.material) && mesh.material.name === name &&
      mesh.geometry.getAttribute("position")?.count === vertices && (mesh.geometry.index?.count ?? 0) === indices);
    const mesh = matches[0];
    if (matches.length !== 1 || mesh.children.length) return [];
    const slices = partition(mesh, layout);
    if (!slices) return [];
    parts.push({ mesh, slices, fixed: name === "Caliper" });
  }

  const count = parts[0].slices.length - (layout.spares ? 1 : 0);
  const wheels = Array.from({ length: count }, (_, i) => {
    const { center } = parts[0].slices[i];
    const pivot = new Group(), spin = new Group();
    pivot.position.copy(center);
    steering.add(pivot);
    pivot.add(spin);
    for (const { mesh, slices, fixed } of parts) {
      const part = mesh.clone(false);
      part.geometry = slices[i].geometry;
      // Keep the original track offset, aligning each rolling disc and rim
      // with the tire in Y/Z. The off-center caliper steers with the hub.
      const axis = fixed ? center : slices[i].center;
      part.matrixAutoUpdate = false;
      part.matrix.makeTranslation(-center.x, -axis.y, -axis.z).multiply(mesh.matrixWorld);
      (fixed ? pivot : spin).add(part);
    }
    const definition = { name: "wheel_" + i, left: center.x < 0, steers: i < (layout.bike ? 1 : 2), center: center.toArray() };
    return { definition, pivot, spin };
  });
  for (const { mesh, slices } of parts) {
    if (layout.spares) mesh.geometry = slices[count].geometry;
    else mesh.removeFromParent();
  }
  return wheels;
}

export const pairedBounds = new WeakMap<Mesh,Box3>();
const paired: Layout = {cuts:[], parts:[]};
// A complete left/right axle in one primitive. Reject cross-center triangles.
export function unpackAxles(root:Object3D,id:string) {
  if (!["review-camry-xv70-hybrid","review-sprinter-2006","review-model-3-realistic-graphics","review-model-3-standard-source"].includes(id)) return;
  const pairs:Mesh[]=[];
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh) || mesh.children.length) return;
    const bounds=new Box3().setFromObject(mesh,true),s=bounds.getSize(new Vector3());
    if (s.x>1.2 && s.y>.14 && s.y<.8 && Math.abs(s.y-s.z)<.04 && bounds.max.y<.83 &&
      Math.abs(bounds.getCenter(new Vector3()).z)>1.25) pairs.push(mesh);
  });
  for (const mesh of pairs) {
    const slices=partition(mesh,paired);
    if (!slices || slices.some(s=>Math.abs(s.center.x)<.5)) continue;
    for (const {geometry,world} of slices) {
      const half=mesh.clone(false);
      half.geometry=geometry;
      pairedBounds.set(half,world);
      mesh.parent!.add(half);
    }
    mesh.removeFromParent();
  }
  if (pairs.length) root.updateMatrixWorld(true);
}
