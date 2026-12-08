import { Bone, Box3, Matrix4, Object3D, SkinnedMesh, Vector3 } from "three";
import type { RookWardrobe } from "./rookWardrobe";

/**
 * Read-only fit audit for the already bound, animated actor. Source materials,
 * skin weights, geometry and commercial asset bytes are never modified.
 * Explicitly invoked by a developer, not by the render loop.
 */
type Band = { minX: number; maxX: number; points: number };
type Sample = { bounds: Box3; head: Band; chest: Band; vertices: number };
const emptyBand = (): Band => ({ minX: Infinity, maxX: -Infinity, points: 0 });
const bandWidth = (band: Band) => band.points > 0 ? band.maxX - band.minX : undefined;
const width = (box: Box3) => box.max.x - box.min.x;
const depth = (box: Box3) => box.max.z - box.min.z;
const round = (n: number) => Number(n.toFixed(4));

function sample(meshes: readonly SkinnedMesh[], rootInverse: Matrix4,
  headY: number, chestY: number, bandHalf: number): Sample {
  const result: Sample = { bounds: new Box3().makeEmpty(), head: emptyBand(), chest: emptyBand(), vertices: 0 };
  const point = new Vector3(), toRoot = new Matrix4();
  for (const mesh of meshes) {
    const positions = mesh.geometry.getAttribute("position");
    if (!positions) continue;
    mesh.updateWorldMatrix(true, false);
    toRoot.multiplyMatrices(rootInverse, mesh.matrixWorld);
    // Use no decimation on small assets. Larger meshes are sampled at a
    // deterministic stride to keep an opt-in audit bounded in cost.
    const stride = Math.max(1, Math.ceil(positions.count / 20000));
    for (let i = 0; i < positions.count; i += stride) {
      point.fromBufferAttribute(positions, i);
      mesh.applyBoneTransform(i, point);
      point.applyMatrix4(toRoot);
      if (![point.x, point.y, point.z].every(Number.isFinite)) continue;
      result.bounds.expandByPoint(point);
      result.vertices++;
      for (const [y, band] of [[headY, result.head], [chestY, result.chest]] as const) {
        if (Math.abs(point.y - y) > bandHalf) continue;
        band.minX = Math.min(band.minX, point.x);
        band.maxX = Math.max(band.maxX, point.x);
        band.points++;
      }
    }
  }
  return result;
}

export type RookMedievalFitRow = {
  id: string;
  kind: "hood" | "top" | "mantle" | "other";
  vertices: number;
  width: number;
  height: number;
  depth: number;
  /** Garment width / reference body width in the same posed cross-section. */
  referenceBand: "head" | "chest";
  bodyWidth?: number;
  garmentBandWidth?: number;
  widthRatio?: number;
  /** Diagnostics are review signals, never approval or automatic scaling. */
  review: string[];
};

/** Sample current-pose Rook body and medieval garment sizes in actor-local metres. */
export function inspectRookMedievalFit(root: Object3D, wardrobe: RookWardrobe): RookMedievalFitRow[] {
  root.updateWorldMatrix(true, true);
  const rootInverse = root.matrixWorld.clone().invert();
  let head: Bone | undefined, spine: Bone | undefined;
  const body: SkinnedMesh[] = [], byPiece = new Map<string, SkinnedMesh[]>();
  root.traverse(node => {
    if (node instanceof Bone) {
      if (node.name === "head") head = node;
      if (node.name === "spine_02") spine = node;
    }
    if (!(node instanceof SkinnedMesh)) return;
    if (node.userData.bodyPart) body.push(node);
    const id = node.userData.rookLayerId;
    if (typeof id === "string" && id.startsWith("rook-medieval:")) {
      const meshes = byPiece.get(id) ?? [];
      meshes.push(node);
      byPiece.set(id, meshes);
    }
  });
  if (!head || !spine || !body.length) throw new Error("Rook native body and head/spine bones are required for fit audit");
  const headY = head.getWorldPosition(new Vector3()).applyMatrix4(rootInverse).y;
  const chestY = spine.getWorldPosition(new Vector3()).applyMatrix4(rootInverse).y;
  const halfBand = Math.max(.04, Math.min(.11, Math.abs(headY - chestY) * .22));
  const bodySample = sample(body, rootInverse, headY, chestY, halfBand);
  const rows: RookMedievalFitRow[] = [];
  for (const id of Object.values(wardrobe.slots)) {
    if (!id?.startsWith("rook-medieval:")) continue;
    const garmentMeshes = byPiece.get(id);
    if (!garmentMeshes?.length) {
      rows.push({ id, kind: "other", vertices: 0, width: 0, height: 0, depth: 0,
        referenceBand: "chest", review: ["selected medieval garment has no attached skinned meshes"] });
      continue;
    }
    const label = id.split(":")[1];
    const kind: RookMedievalFitRow["kind"] = label.startsWith("hood-") ? "hood"
      : /^(gambeson|kaftan|shirt-|outfit-|jacket-)/.test(label) ? "top"
      : label.startsWith("gorget-") ? "mantle" : "other";
    const band = kind === "hood" || kind === "mantle" ? "head" : "chest";
    const sampled = sample(garmentMeshes, rootInverse, headY, chestY, halfBand);
    const bodyWidth = bandWidth(bodySample[band]), garmentBandWidth = bandWidth(sampled[band]);
    const widthRatio = bodyWidth && garmentBandWidth ? garmentBandWidth / bodyWidth : undefined;
    const review: string[] = [];
    if (widthRatio === undefined) review.push("insufficient vertices in matching body/garment cross-section");
    // Deliberately broad: loose outerwear and decorative hoods may exceed body width.
    // A flag means inspect the silhouette; it is NOT a clipping verdict.
    if (widthRatio !== undefined && widthRatio > (kind === "hood" ? 2.4 : kind === "top" ? 1.9 : 2.8))
      review.push("oversized silhouette candidate — inspect shoulders, clearance and authored folds");
    if (sampled.bounds.isEmpty()) review.push("no valid skinned positions");
    rows.push({ id, kind, vertices: sampled.vertices,
      width: sampled.bounds.isEmpty() ? 0 : round(width(sampled.bounds)),
      height: sampled.bounds.isEmpty() ? 0 : round(sampled.bounds.max.y - sampled.bounds.min.y),
      depth: sampled.bounds.isEmpty() ? 0 : round(depth(sampled.bounds)),
      referenceBand: band,
      ...(bodyWidth ? { bodyWidth: round(bodyWidth) } : {}),
      ...(garmentBandWidth ? { garmentBandWidth: round(garmentBandWidth) } : {}),
      ...(widthRatio !== undefined ? { widthRatio: round(widthRatio) } : {}),
      review });
  }
  return rows;
}
