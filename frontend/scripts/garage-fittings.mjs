// Offline inspection aids. The bottle is original placeholder geometry.
import {
  Box3, BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3
} from "three";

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
  if (clearBox.isEmpty() || !Number.isFinite(floor) || !Number.isFinite(gap) || gap < 0) return null;
  const copy = source.clone(true);
  const bounds = new Box3().setFromObject(copy,true);
  if (bounds.isEmpty()) return null;
  const center = clearBox.getCenter(new Vector3());
  const offset = center.sub(bounds.getCenter(new Vector3()));
  offset.y = floor - bounds.min.y;
  const usable = clearBox.clone();
  usable.min.x += gap;
  usable.max.x -= gap;
  usable.min.z += gap;
  usable.max.z -= gap;
  usable.max.y -= gap;
  copy.position.add(offset);
  copy.updateMatrixWorld(true);
  return usable.containsBox(new Box3().setFromObject(copy,true)) ? copy : null;
}
