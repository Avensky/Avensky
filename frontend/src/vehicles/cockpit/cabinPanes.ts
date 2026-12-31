import { Box3, Vector3, type Matrix4, type Mesh } from "three";

export type MirrorSide = "left" | "center" | "right";
export type Pane = { indices: number[]; bounds: Box3; triangles: number[] };

// Work in the chassis frame, after each imported model's scale and yaw.
// A reflective chrome strip can share a draw with both side mirrors. Only
// triangles entirely inside a registered glass mask are camera surfaces.
export function cabinPanes(mesh: Mesh, local: Matrix4, dedicated = false) {
  if (Array.isArray(mesh.material) || !mesh.material.visible || "isSkinnedMesh" in mesh) return;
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
    return Math.abs(point.x) < .45 ? "center" : point.x > 0 ? "left" : "right";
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
    if (!(span>=.035 && span<=.58 && size.x>.015 && size.y>.01)) result.delete(key);
  }
  if (result.size) return result;
}
