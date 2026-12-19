// Offline only. The workshop uses the same mesh and a fixed, validated fit.
import { Box3, Ray, Triangle, Vector3 } from "three";
import { BRZ_CARGO, bottleProp, brzCargoProp } from "../src/vehicles/cosmetics/garageCargo.ts";
export { bottleProp };

// Compare boxes of named components on a neutral rig. Assembly membership
// matters: seat upholstery, belts and a complete seat are different things.
export function measureSlot(root, name) {
  const node = root.getObjectByName(name);
  if (!node) return null;
  const box = new Box3().setFromObject(node,true);
  let meshes = 0, faces = 0;
  node.traverseVisible(o => {
    if (!o.isMesh) return;
    meshes++;
    faces += (o.geometry.index?.count ?? o.geometry.attributes.position.count)/3;
  });
  const mm = v => v.toArray().map(x => Math.round(x*1000));
  if (box.isEmpty()) return { name, meshes, faces, anchor:true, position:mm(node.getWorldPosition(new Vector3())) };
  return {name, meshes, faces, min:mm(box.min), max:mm(box.max), size:mm(box.getSize(new Vector3()))};
}

// Caller supplies a measured clear volume after removing the lid's sweep,
// hinges, speakers and other obstructions. Do not infer a clear volume from
// the outside dimensions of the car or from the lid itself.
export function fitCargoProp(source, clearBox, floor, gap = .01) {
  if (clearBox.isEmpty() || !Number.isFinite(floor) || floor < clearBox.min.y || !Number.isFinite(gap) || gap < 0) return null;
  const copy = source.clone(true);
  const bounds = new Box3().setFromObject(copy,true);
  if (bounds.isEmpty()) return null;
  const center = clearBox.getCenter(new Vector3());
  const offset = center.sub(bounds.getCenter(new Vector3()));
  offset.y = floor - bounds.min.y;
  const usable = clearBox.clone();
  // Subtracting then adding the mesh offset can place an exact floor
  // contact one floating-point step below its original coordinate.
  usable.min.y -= 4 * Number.EPSILON * Math.max(1,Math.abs(floor),Math.abs(bounds.min.y));
  usable.min.x += gap;
  usable.max.x -= gap;
  usable.min.z += gap;
  usable.max.z -= gap;
  usable.max.y -= gap;
  copy.position.add(offset);
  copy.updateMatrixWorld(true);
  return usable.containsBox(new Box3().setFromObject(copy,true)) ? copy : null;
}


// Static, neutral GLBs only. Intersect the real triangles on both sides,
// independent of material sidedness and of the local transforms of each mesh.
function inspectSurfaces(root, region, visit) {
  const tri = new Triangle();
  root.updateWorldMatrix(true,true);
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || !region.intersectsBox(new Box3().setFromObject(mesh))) return;
    if (mesh.isSkinnedMesh || mesh.isInstancedMesh) throw Error("Expected a rigid cargo area");
    const {index,attributes} = mesh.geometry;
    const count = index?.count ?? attributes.position.count;
    const point = (v,i) => v.fromBufferAttribute(attributes.position,index ? index.getX(i) : i)
      .applyMatrix4(mesh.matrixWorld);
    for (let i=0; i<count; i+=3) {
      point(tri.a,i);
      point(tri.b,i+1);
      point(tri.c,i+2);
      if (region.intersectsTriangle(tri)) visit(mesh,tri);
    }
  });
}

export function intersectingParts(root, region) {
  const hit = new Set();
  inspectSurfaces(root,region,mesh => hit.add(mesh.name || mesh.uuid));
  return [...hit];
}

// Sample a vertical section through both bottle straps. Hits can belong to
// the underside or lid. A gap alone does not establish a load-bearing floor.
export function cargoSection(root,z,offsets = [-.123,.085]) {
  const rays = offsets.map(x => new Ray(new Vector3(x,1.2,z),new Vector3(0,-1,0)));
  const region = new Box3(new Vector3(Math.min(...offsets)-.001,.10,z-.001),new Vector3(Math.max(...offsets)+.001,1.2,z+.001));
  const hits = rays.map(() => []);
  const pos = new Vector3();
  inspectSurfaces(root,region,(mesh,{a,b,c}) => {
    rays.forEach((r,i) => {
      if (r.intersectTriangle(a,b,c,false,pos) && pos.y >= region.min.y)
        hits[i].push([pos.y,mesh.name]);
    });
  });
  return hits.map(list => list.sort((a,b)=>a[0]-b[0]));
}

// Offline BRZ study in neutral model coordinates. The car has a sloping
// chassis here and no named cargo liner. Fit two short tray feet to the
// sampled chassis corners. Reject a different surface or an occupied bay.
export function brzCargoStudy(host) {
  const { z, floor, plate, xs, halfDepth, bottleX, bottleY } = BRZ_CARGO;
  const trayBottom = floor - plate;
  const clear = new Box3(new Vector3(-.24,floor,z-.095), new Vector3(.24,.64,z+.095));
  const tray = clear.clone();
  tray.min.y = trayBottom;
  if (intersectingParts(host,tray).length) return null;

  const heights = [-halfDepth,halfDepth].map(dz => cargoSection(host,z+dz,xs).map(column => {
    const lower = column.filter(([y]) => y < trayBottom).at(-1);
    return lower?.[1] === "BODY_CHASSIS" ? lower[0] : NaN;
  }));
  // Verify every contact against the fixed runtime mount, including the
  // small lateral slope. Refuse a changed chassis even inside the old range.
  if (heights.some((row, r) => row.some((h, i) => !(h > .30 && h < .36) ||
      Math.abs(h - BRZ_CARGO.heights[r][i]) > .000001))) return null;
  for (const i of [0,2]) {
    const high = Math.max(...heights.flatMap(row => row.slice(i,i+2)));
    const foot = new Box3(new Vector3(xs[i],high+.001,z-halfDepth),new Vector3(xs[i+1],trayBottom,z+halfDepth));
    if (intersectingParts(host,foot).length) return null;
  }

  const source = bottleProp();
  const prop = fitCargoProp(source,clear,floor);
  source.geometry.dispose();
  source.material.dispose();
  if (!prop || prop.position.distanceTo(new Vector3(bottleX, bottleY, z)) > .000001) return null;
  const part = brzCargoProp();
  part.applyMatrix4(host.matrixWorld.clone().invert());
  return part;
}

// Neutral BRZ only. Test the actual moving triangles, including the attached
// release, spoiler and license plate. Expand the entire cargo box by 10 mm
// plus the maximum arc travel from any pose to its nearest half-degree sample.
// That extra margin covers intermediate poses, even for a fast opening.
export function brzCargoSweep(hinge, cargo) {
  if (hinge?.part !== "trunk" || hinge.axis !== "x" || !hinge.pivot.getObjectByName("TRUNK"))
    throw Error("Expected the BRZ trunk hinge");
  const { pivot, closed, open } = hinge;
  const angle = open - closed, steps = Math.ceil(Math.abs(angle) / (Math.PI / 360));
  if (!Number.isFinite(steps) || !steps) throw Error("Expected a moving trunk");
  pivot.updateWorldMatrix(true, true);
  cargo.updateWorldMatrix(true, true);
  const lid = new Box3().setFromObject(pivot, true), center = pivot.getWorldPosition(new Vector3());
  const radius = Math.hypot(...["y", "z"].map(axis =>
    Math.max(Math.abs(lid.min[axis] - center[axis]), Math.abs(lid.max[axis] - center[axis]))));
  const clearance = .010;
  const region = new Box3().setFromObject(cargo, true);
  if (region.isEmpty() || lid.isEmpty()) throw Error("Missing cargo or lid geometry");
  region.expandByScalar(clearance + radius * Math.abs(angle) / (2 * steps));
  const initial = pivot.rotation.x, hits = new Set();
  const samples = steps * 2 + 1;
  try {
    for (let i = 0; i < samples; i++) {
      pivot.rotation.x = closed + angle * Math.min(i, 2 * steps - i) / steps;
      for (const name of intersectingParts(pivot, region)) hits.add(name);
    }
  } finally {
    pivot.rotation.x = initial;
    pivot.updateWorldMatrix(true, true);
  }
  return { samples, degrees: Math.abs(angle) * 180 / Math.PI, clearance, hits: [...hits] };
}
