// Offline inspection aids. The bottle is original placeholder geometry.
import {
  Box3, BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, Ray, Triangle, Vector3
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// All dimensions are visual and in scene meters. Shared geometry, a single
// vertex-color material, no label texture, no transparent overlay.
export function bottleProp() {
  const xyz = [], rgb = [], triangles = [], sides = 16;
  const blue = new Color(0x1265b0), metal = new Color(0xb5bbc2);
  const rubber = new Color(0x232832), gold = new Color(0xbb884c);
  function ring(x, radius, color) {
    const start = xyz.length / 3;
    for (let i = 0; i < sides; i++) {
      const t = i * Math.PI * 2 / sides;
      xyz.push(x, radius * Math.cos(t), radius * Math.sin(t));
      rgb.push(color.r, color.g, color.b);
      if (!start) continue;
      const a = start + i, b = start + (i + 1) % sides;
      triangles.push(a - sides, b - sides, a, b - sides, b, a);
    }
  }
  for (const [x,r,finish] of [
    [-.228,.001,blue],[-.227,.049,blue],[-.219,.068,blue],[-.202,.075,blue],
    [-.135,.075,blue],[-.134,.08,rubber],[-.131,.081,metal],[-.115,.081,metal],
    [-.112,.08,rubber],[-.111,.075,blue],[.073,.075,blue],[.074,.08,rubber],
    [.077,.081,metal],[.093,.081,metal],[.096,.08,rubber],[.097,.075,blue],
    [.129,.075,blue],[.153,.069,blue],[.171,.052,blue],[.18,.022,blue],
    [.182,.017,gold],[.21,.017,gold],[.211,.026,metal],[.225,.026,metal],[.226,.001,metal],
  ]) ring(x,r,finish);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz,3));
  geometry.setAttribute("color", new Float32BufferAttribute(rgb,3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.36}));
  mesh.name = "Nitrous bottle study";
  return mesh;
}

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
  const z = -1.77, floor = .46, trayBottom = floor - .014;
  const clear = new Box3(new Vector3(-.24,floor,z-.095), new Vector3(.24,.64,z+.095));
  const tray = clear.clone();
  tray.min.y = trayBottom;
  if (intersectingParts(host,tray).length) return null;

  const xs = [-.135,-.111,.073,.097];
  const heights = [-.018,.018].map(dz => cargoSection(host,z+dz,xs).map(column => {
    const lower = column.filter(([y]) => y < trayBottom).at(-1);
    return lower?.[1] === "BODY_CHASSIS" ? lower[0] : NaN;
  }));
  if (heights.flat().some(h => !(h > .30 && h < .36))) return null;
  for (const i of [0,2]) {
    const high = Math.max(...heights.flatMap(row => row.slice(i,i+2)));
    const foot = new Box3(new Vector3(xs[i],high+.001,z-.018),new Vector3(xs[i+1],trayBottom,z+.018));
    if (intersectingParts(host,foot).length) return null;
  }

  const source = bottleProp();
  const prop = fitCargoProp(source,clear,floor);
  if (!prop) {
    source.geometry.dispose();
    source.material.dispose();
    return null;
  }
  const blocks = [new BoxGeometry(.466,.014,.174).translate(0,floor-.007,z)];
  for (const i of [0,2]) {
    const foot = new BoxGeometry(1,1,1);
    const p = foot.attributes.position;
    for (let j=0; j<p.count; j++) {
      const side = i + Number(p.getX(j)>0), forward = Number(p.getZ(j)>0);
      p.setXYZ(j,xs[side],p.getY(j)>0 ? trayBottom : heights[forward][side],z+(forward ? .018 : -.018));
    }
    foot.computeVertexNormals();
    blocks.push(foot);
  }
  for (const block of blocks) {
    block.deleteAttribute("uv");
    const colors = new Float32Array(block.attributes.position.count*3).fill(.075);
    block.setAttribute("color",new Float32BufferAttribute(colors,3));
  }
  source.geometry.translate(...prop.position.toArray());
  const combined = mergeGeometries([source.geometry,...blocks]);
  for (const g of [source.geometry,...blocks]) g.dispose();
  if (!combined) {
    source.material.dispose();
    throw Error("Incompatible cargo buffers");
  }
  const part = new Mesh(combined,source.material);
  part.name = "BRZ tray and bottle study";
  part.applyMatrix4(host.matrixWorld.clone().invert());
  return part;
}
