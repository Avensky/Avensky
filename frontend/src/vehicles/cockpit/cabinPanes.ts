import { AttachedBindMode, Box3, SkinnedMesh, Vector3, type Matrix4, type Mesh, type Object3D } from "three";

export type MirrorSide = "left" | "center" | "right";
export type Pane = { indices: number[]; bounds: Box3; triangles: number[] };

// The wrecker exports its mirror glass in the skinned body draw. Support
// only panes rigidly bound to a single cab bone in this instance. A mixed
// skeleton or a flexing pane keeps its native reflective surface.
export function paneMount(mesh: Mesh, root: Object3D) {
  if (!(mesh instanceof SkinnedMesh)) return { anchor: mesh, bind: undefined };
  const { mirrorPane, skinWeight, skinIndex } = mesh.geometry.attributes;
  if (!mirrorPane || !skinWeight || !skinIndex || mesh.bindMode !== AttachedBindMode) return;
  let joint: number | undefined;
  for (let i=0; i<mirrorPane.count; i++) {
    if (mirrorPane.getX(i)<=.99) continue;
    joint ??= skinIndex.getX(i);
    if (skinIndex.getX(i)!==joint || skinWeight.getX(i)!==1 ||
        skinWeight.getY(i) || skinWeight.getZ(i) || skinWeight.getW(i)) return;
  }
  if (joint===undefined) return;
  const anchor=mesh.skeleton.bones[joint], offset=mesh.skeleton.boneInverses[joint];
  if (!anchor || !offset) return;
  let parent: Object3D | null=anchor;
  while (parent && parent!==root) parent=parent.parent;
  if (!parent) return;
  return { anchor, bind: offset.clone().multiply(mesh.bindMatrix) };
}

// Work in the chassis frame, after each imported model's scale and yaw.
// A reflective chrome strip can share a draw with both side mirrors. Only
// triangles entirely inside a registered glass mask are camera surfaces.
export function cabinPanes(mesh: Mesh, local: Matrix4, dedicated = false, centerRadius = .45) {
  if (Array.isArray(mesh.material) || !mesh.material.visible) return;
  const { mirrorFace, mirrorMask, mirrorVertices } = mesh.material.userData;
  const { attributes, index, drawRange } = mesh.geometry;
  const pos = attributes.position, mask = attributes.mirrorPane;
  if (!pos || (!mirrorFace && !mirrorMask && !dedicated)) return;
  const allowed = mirrorMask === "vMirrorPane" && mask
    ? (v: number) => mask.getX(v) > .99
    : mirrorMask === "palomarFace" && Array.isArray(mirrorVertices)
      ? (v: number) => v >= mirrorVertices[0] && v <= mirrorVertices[1] : undefined;
  if (mirrorMask && !allowed) return;
  if (!allowed && pos.count > 1500) return;
  const result = new Map<MirrorSide, Pane>();
  const seen = new Set<number>(), point = new Vector3();
  const vertex = (i: number) => index ? index.getX(i) : i;
  const side = (i: number): MirrorSide => {
    point.fromBufferAttribute(pos, i).applyMatrix4(local);
    return Math.abs(point.x) < centerRadius ? "center" : point.x > 0 ? "left" : "right";
  };
  const end = Math.min(index?.count ?? pos.count, drawRange.start + drawRange.count);
  for (let i=drawRange.start; i+2<end; i+=3) {
    const a=vertex(i), b=vertex(i+1), c=vertex(i+2);
    if (allowed && (!allowed(a) || !allowed(b) || !allowed(c))) continue;
    const key=side(a);
    if (side(b)!==key || side(c)!==key) continue;
    let pane=result.get(key);
    if (!pane) {
      pane={indices:[],bounds:new Box3(),triangles:[]};
      result.set(key,pane);
    }
    pane.triangles.push(a,b,c);
    for (const v of [a,b,c]) {
      if (seen.has(v)) continue;
      seen.add(v);
      pane.indices.push(v);
      pane.bounds.expandByPoint(point.fromBufferAttribute(pos,v).applyMatrix4(local));
    }
  }
  for (const [key,pane] of result) {
    const size=pane.bounds.getSize(point);
    const span=Math.hypot(size.x,size.y,size.z);
    // Reject registration drift and surfaces with no projected area.
    // A truck can stack a spot mirror below the main pane. Only surveyed
    // mask triangles get the taller envelope, never an entire material.
    const stacked = allowed && key!=="center" && size.y>size.x && Math.hypot(size.x,size.z)<=.58;
    if (!(span>=.035 && span<=(stacked ? .85 : .58) && size.x>.015 && size.y>.01)) result.delete(key);
  }
  if (result.size) return result;
}
