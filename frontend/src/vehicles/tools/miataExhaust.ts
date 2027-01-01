import { BufferAttribute, DoubleSide, Mesh, MeshStandardMaterial } from "three";

// The outlet name is garbled in both exports. Identify its two concentric
// sleeves and the unused inner end plate in the pipe's own coordinates.
export function fitMiataExhaust(mesh: Mesh) {
  const { geometry, material } = mesh;
  const { position } = geometry.attributes;
  const index = geometry.index;
  if (!(material instanceof MeshStandardMaterial) || material.name !== "material" ||
      material.map || geometry.groups.length || position?.count !== 1158 || index?.count !== 3252 ||
      index.getX(2112) !== 769 || index.getX(2496) !== 898 || index.getX(3162) !== 1136) return;

  const x = .00470379, y = -.01586736;
  const radius = (i: number) => Math.hypot(position.getX(i) - x, position.getY(i) - y);
  const inside: number[] = [], outside: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    // The two walls are interleaved. Leave the slash-cut lip, broad
    // shoulder and outside cylinder in polished metal.
    const bore = (a >= 769 && a < 833) || (a >= 898 && a < 1030 && radius(a) < .03) || a >= 1126;
    (bore ? inside : outside).push(a, b, c);
  }
  if (inside.length !== 474 || Math.abs(radius(769) - .02847) > .0001 ||
      Math.abs(position.getZ(771) - .09666) > .0001 || Math.abs(radius(1136) - .04914) > .0001) return;

  // The original bore looks straight through to a bright underbody part.
  // Seat the existing 32-sided inner plate at the deep end of the neck,
  // about 46 mm behind the lip. Keep the outer muffler cap untouched.
  const copy = geometry.clone();
  const p = copy.attributes.position;
  const scale = radius(769) / radius(1136);
  for (let i = 1126; i < 1158; i++) {
    p.setXYZ(i, x + (p.getX(i) - x) * scale, y + (p.getY(i) - y) * scale, position.getZ(771));
  }
  copy.setIndex(outside.concat(inside));
  copy.addGroup(0, outside.length, 0);
  copy.addGroup(outside.length, inside.length, 1);
  const colors = new BufferAttribute(new Float32Array(position.count * 3), 3);
  for (const i of inside) {
    const shade = p.getZ(i) > .12 ? .048 : .002;
    colors.setXYZ(i, shade, shade, shade);
  }
  copy.setAttribute("color", colors);
  const steel = new MeshStandardMaterial({
    name: "Miata polished exhaust", color: 0xb8bcbe, metalness: .91, roughness: .24, side: DoubleSide,
  });
  const lining = new MeshStandardMaterial({
    name: "Miata exhaust bore", vertexColors: true, metalness: .84, roughness: .91, side: DoubleSide,
  });
  mesh.geometry = copy;
  mesh.material = [steel, lining];
  return () => {
    mesh.geometry = geometry;
    mesh.material = material;
    copy.dispose();
    steel.dispose();
    lining.dispose();
  };
}
