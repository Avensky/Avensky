import { Mesh, type Object3D } from "three";

// The rubber is a separate child, but the rim, six nuts and trim share
// the rack draw. Cut only the isolated wheel faces on the selected copy.
export function removeCentennialSpare(root: Object3D) {
  const shell = root.getObjectByName("Centennial_CrewCab");
  const rack = shell?.getObjectByName("CEN_ExpeditionRack");
  const basket = rack?.getObjectByName("CEN_RoofBasket");
  const tire = rack?.getObjectByName("CEN_StowedSpare");
  if (!shell || shell.parent !== root || !rack || rack.parent !== shell ||
      !(tire instanceof Mesh) || tire.parent !== rack) return;

  // On an unfamiliar rack keep the complete spare fitted. Never detach
  // the rubber and leave part of the wheel behind.
  const unchanged = () => {};
  if (!(basket instanceof Mesh) || basket.parent !== rack || !tire.visible ||
      tire.geometry.attributes.position?.count !== 608 || tire.geometry.index?.count !== 3594) return unchanged;
  const source = basket.geometry, position = source.attributes.position, index = source.index;
  if (position?.count !== 3025 || index?.count !== 12507 || source.groups.length) return unchanged;

  const rim = new Uint8Array(position.count);
  let vertices = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (y > 2.4 && y < 2.64 && Math.hypot(x, z + 1.691) < .29) {
      rim[i] = 1;
      vertices++;
    }
  }
  if (vertices !== 639) return unchanged;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    if (rim[a] === undefined || rim[a] !== rim[b] || rim[a] !== rim[c]) return unchanged;
    if (!rim[a]) kept.push(a, b, c);
  }
  if (kept.length !== index.count - 790 * 3) return unchanged;
  // Keep all vertex attributes and the socket signature used by crewMounts.
  const bare = source.clone();
  bare.setIndex(kept);
  basket.geometry = bare;
  tire.visible = false;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (basket.geometry === bare) basket.geometry = source;
    tire.visible = true;
    bare.dispose();
  };
}
