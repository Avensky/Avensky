import { BufferGeometry, Mesh, type Object3D } from 'three';

// The Enforcer atlas combines the body emblems with four hub logos and
// four caliper labels. Move only those eight quads to their actual parts,
// before the first suspension pose. This export uses neutral socket axes.
export function fitEnforcerBadges(root: Object3D, carriers?: readonly (Object3D | null)[]) {
  const badges = root.getObjectByName('Mesh020_3');
  if (!(badges instanceof Mesh) || badges.material.name !== 'badges') return;
  const source: BufferGeometry = badges.geometry;
  const { index, attributes: { position } } = source;
  if (!index || position.count !== 526) return;
  const fixed: number[] = [];
  const pieces = new Map<Object3D, { hub: Object3D; faces: number[] }>();
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i+1), index.getX(i+2)];
    const v = face[0], x = position.getX(v), z = position.getZ(v);
    const axle = z > 0 ? 1.243 : -1.438;
    if (!face.every(k => Math.abs(position.getX(k)) > .895 &&
        Math.abs(position.getZ(k) - axle) < .18 && position.getY(k) < -.18)) {
      fixed.push(...face);
      continue;
    }
    const corner = (z > 0 ? 'F' : 'R') + (x < 0 ? 'L' : 'R');
    const name = 'WHEEL_' + corner;
    const hub = root.getObjectByName(name) ?? carriers?.find(h => h?.name === name);
    const parent = hub?.getObjectByName((Math.abs(z - axle) < .05 ? 'SPIN_' : 'CALIPER_') + corner);
    if (!hub || !parent) return;
    if (!pieces.has(parent)) pieces.set(parent, { hub, faces: [] });
    pieces.get(parent)!.faces.push(...face);
  }
  if (pieces.size !== 8 || [...pieces.values()].some(p => p.faces.length !== 6)) return;
  const body = source.clone().setIndex(fixed);
  badges.geometry = body;
  const mounts: Mesh[] = [];
  const selection = new BufferGeometry();
  for (const [name, attr] of Object.entries(source.attributes)) selection.setAttribute(name, attr);
  for (const [parent, { hub, faces }] of pieces) {
    const part = new Mesh(selection.setIndex(faces).toNonIndexed(), badges.material);
    part.name = parent.name + '_badge';
    part.position.copy(hub.position).negate();
    parent.add(part);
    mounts.push(part);
  }
  return () => {
    badges.geometry = source;
    body.dispose();
    for (const m of mounts) { m.removeFromParent(); m.geometry.dispose(); }
  };
}
