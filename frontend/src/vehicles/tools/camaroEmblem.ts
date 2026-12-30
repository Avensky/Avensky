import { BufferGeometry, MeshStandardMaterial, type Mesh } from "three";

// The front bow tie shares a draw and atlas with the bumper, lamps and grille.
// Half-open triangle ranges cover the three gold islands and the raised trim.
const islands = [[2,16], [1604,1627], [1640,1645], [1648,1662], [1681,1701]] as const;

export function removeCamaroEmblem(mesh: Mesh) {
  const source = mesh.geometry, index = source.index;
  if (mesh.name !== "FRONT_BUMPER_2" || !(mesh.material instanceof MeshStandardMaterial) ||
      mesh.material.name !== "misc.001" || source.groups.length || source.attributes.position?.count !== 3461 ||
      index?.count !== 8181) return;
  const {position, uv} = source.attributes;
  if (!uv) return;
  const kept: number[] = [];
  let cursor = 0;
  for (const [start,end] of islands) {
    for (let i = start * 3; i < end * 3; i++) {
      const v = index.getX(i);
      const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
      if (!(x >= -.105 && x <= .060 && y >= .680 && y <= .742 && z >= 2.241 && z <= 2.286)) return;
      const u = uv.getX(v), t = uv.getY(v);
      if (start === 2 ? !(u >= .82 && u <= 1 && t >= .76 && t <= .84)
        : !(Math.abs(u-.8491) < .002 && Math.abs(t-.8599) < .002)) return;
    }
    for (; cursor < start * 3; cursor++) kept.push(index.getX(cursor));
    cursor = end * 3;
  }
  for (; cursor < index.count; cursor++) kept.push(index.getX(cursor));
  const clean = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) clean.setAttribute(name, attribute);
  clean.setIndex(kept);
  mesh.geometry = clean;
  return () => {
    if (mesh.geometry === clean) mesh.geometry = source;
    clean.dispose();
  };
}
