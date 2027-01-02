import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { deinterleaveGeometry, mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const exteriors = new WeakMap<Group, Group>();
// Traffic batches accept direct meshes in chassis coordinates. The A91 is
// hierarchical, with mirrored wheel pivots, so bake the exterior once per
// decoded source. Leave the cabin, badges and engine in the detailed rig.
export function grSupraTraffic(source: Group) {
  const existing = exteriors.get(source);
  if (existing) return existing;
  const shell = new Group(), paint: BufferGeometry[] = [], trim: BufferGeometry[] = [];
  const body = new Color();
  source.updateWorldMatrix(true, true);
  source.traverseVisible(node => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const slot = node.material.name;
    const painted = slot.endsWith("2021PaintTNR_Material1");
    if (!painted && !/Rim142A|TireBlur|BrakeDisc|Carbon1|Window_Material|Grille|_glass|_Glass/.test(slot)
        && !/^SupraKit0_Coloured_/.test(node.name)) return;
    const g = new BufferGeometry(), src = node.geometry;
    for (const name of ["position", "normal"]) {
      const attr = src.getAttribute(name);
      g.setAttribute(name, attr.isInterleavedBufferAttribute ? attr : attr.clone());
    }
    deinterleaveGeometry(g);
    g.setIndex(src.index!.clone());
    g.applyMatrix4(node.matrixWorld);
    if (node.matrixWorld.determinant() < 0) {
      const index = g.index!.array;
      for (let i = 0; i < index.length; i += 3) [index[i], index[i+1]] = [index[i+1], index[i]];
    }
    if (painted) {
      body.copy(node.material.color);
      paint.push(g);
    } else {
      const color = new Color(slot === "red_glass" ? 0x8b0d13 : slot === "Light_Glass" ? 0x86909a
        : slot.includes("Window") ? 0x273644 : /Rim142A|BrakeDisc/.test(slot) ? 0x55575b : 0x1e1f23);
      const count = g.attributes.position.count, colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
      g.setAttribute("color", new Float32BufferAttribute(colors, 3));
      trim.push(g);
    }
  });
  for (const group of [paint, trim]) {
    const geometry = mergeGeometries(group);
    const material = new MeshStandardMaterial({
      color: group === paint ? body : 0xffffff, vertexColors: group === trim, metalness: .22, roughness: .48,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = group === paint ? "paint" : "trim";
    shell.add(mesh);
    for (const g of group) g.dispose();
  }
  exteriors.set(source, shell);
  return shell;
}
