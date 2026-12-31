import { BufferGeometry, Float32BufferAttribute, MathUtils, MeshStandardMaterial, type Mesh } from "three";

// Wheel clearance edits split the highlights at the painted arch. Smooth the
// outward side skin across UV seams, without moving the wheel cutout or welding
// its rim to the inner liner. The paint shell is in car-local metres.
const cached = new WeakMap<BufferGeometry, Float32Array>();
const radius = .19;
function sideNormals(source: BufferGeometry) {
  const {position: p, normal: n} = source.attributes;
  const output = new Float32Array(n.count * 3);
  const bins = new Map<number, number[]>();
  const cell = (x:number, y:number, z:number) =>
    (x < 0 ? -1024 : 1024) + Math.floor(y / radius) * 64 + Math.floor(z / radius);
  for (let i = 0; i < n.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    output[3*i] = n.getX(i);
    output[3*i+1] = n.getY(i);
    output[3*i+2] = n.getZ(i);
    if (Math.abs(x) < .72 || y > .30 || y < -.48 || Math.sign(x)*n.getX(i) < .72) continue;
    const key = cell(x,y,z), bucket = bins.get(key);
    if (bucket) bucket.push(i);
    else bins.set(key,[i]);
  }
  function smoothVertex(i: number, neighbors: number[]) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    let sx = 0, sy = 0, sz = 0;
    for (let k = 0; k < neighbors.length; k++) {
      const j = neighbors[k];
      const dx = p.getX(j) - x, dy = p.getY(j) - y, dz = p.getZ(j) - z;
      const d2 = dx*dx + dy*dy + dz*dz;
      if (d2 >= radius*radius || Math.abs(dx*nx + dy*ny + dz*nz) > .045) continue;
      const ax = n.getX(j), ay = n.getY(j), az = n.getZ(j);
      const dot = nx*ax + ny*ay + nz*az;
      // Reject sharp folds and fade the final few degrees at a crease.
      if (dot <= .82) continue;
      const weight = (1 - d2/(radius*radius)) * Math.min(1, (dot-.82)*15);
      sx += weight*ax;
      sy += weight*ay;
      sz += weight*az;
    }
    // Wide door triangles span more than the seam filter. Give both sides
    // a continuous shallow crown between the wheel openings, fading into
    // the original creases at the sill and shoulder.
    const smooth = MathUtils.smoothstep;
    const blend = .87 * smooth(Math.abs(nx),.88,.97) * smooth(Math.abs(x),.755,.815)
      * (1-smooth(Math.abs(z),.62,1.02)) * smooth(y,-.41,-.29) * (1-smooth(y,.105,.22));
    if (blend > 0) {
      const scale = Math.hypot(sx,sy,sz);
      sx = sx*(1-blend) + scale*blend*Math.sign(x);
      sy = sy*(1-blend) + scale*blend*(y+.085)*.72;
      sz = sz*(1-blend) + scale*blend*z*.032;
    }
    const length = Math.hypot(sx,sy,sz);
    if (length > 0) {
      output[3*i] = sx/length;
      output[3*i+1] = sy/length;
      output[3*i+2] = sz/length;
    }
  }
  for (const [key, vertices] of bins) {
    const neighbors: number[] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const bucket = bins.get(key + a * 64 + b);
      if (bucket) neighbors.push(...bucket);
    }
    for (const i of vertices) smoothVertex(i,neighbors);
  }
  cached.set(source,output);
  return output;
}

export function smoothSkylinePaint(mesh: Mesh) {
  const source = mesh.geometry;
  if (!(mesh.material instanceof MeshStandardMaterial) ||
      mesh.material.name !== "rNissan_SkylineGTRR34F2_1999Paint_Material1" ||
      source.attributes.position?.count !== 11926 || source.attributes.normal?.count !== 11926 ||
      source.index?.count !== 40641 || source.groups.length) return;
  const normals = cached.get(source) ?? sideNormals(source);
  const fitted = new BufferGeometry();
  fitted.setIndex(source.index);
  for (const [key, attr] of Object.entries(source.attributes)) {
    fitted.setAttribute(key, key === "normal" ? new Float32BufferAttribute(normals,3) : attr);
  }
  fitted.boundingBox = source.boundingBox?.clone() ?? null;
  fitted.boundingSphere = source.boundingSphere?.clone() ?? null;
  mesh.geometry = fitted;
  return () => {
    if (mesh.geometry === fitted) mesh.geometry = source;
    fitted.dispose();
  };
}
