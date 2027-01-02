import { BoxGeometry, MathUtils, Mesh, MeshStandardMaterial, type Object3D } from "three";
import layout from "../../../avenlab-server/src/assets/staging-earthworks.json" with { type: "json" };

// Share the mound between copies. Taper the base inside the sloping deck,
// and keep the outer shoulders below the top of the rear door when full.
const loadGeometry = new BoxGeometry(1, 1, 1, 6, 1, 6);
const points = loadGeometry.attributes.position;
for (let i = 0; i < points.count; i++) {
  const x = points.getX(i), z = points.getZ(i);
  if (points.getY(i) < 0) points.setX(i, x * .87);
  else points.setY(i, .5 - .18 * Math.max(4*x*x, 4*z*z));
}
loadGeometry.computeVertexNormals();
const loadMaterial = new MeshStandardMaterial({ color: "#795339", roughness: 1 });

function mountSpares(root: Object3D, bed: Object3D) {
  // Two horizontal spares on the shelf and one on the front bracket. All
  // three are siblings of the tipper on the source rig. Leave unrelated
  // meshes and partial or revised exports alone.
  const seats = [
    ["Object_41", "Material.009", 9075],
    ["Object_43", "Material.008", 9027],
    ["Object_45", "Material.010", 9020],
  ] as const;
  const tires = [];
  for (const [name, material, count] of seats) {
    const part = root.getObjectByName(name);
    if (!(part instanceof Mesh) || part.parent !== root || Array.isArray(part.material) ||
        part.material.name !== material || part.geometry.attributes.position?.count !== count ||
        part.geometry.index?.count !== 13467) return;
    tires.push(part);
  }
  for (const tire of tires) bed.attach(tire);
}

export function prepareTatraBed(root: Object3D) {
  const bed = root.getObjectByName("TatraBedPivot");
  const gate = root.getObjectByName("TatraTailgatePivot");
  if (!bed || !gate || gate.parent !== bed || bed.parent !== root) return;
  mountSpares(root, bed);
  const load = new Mesh(loadGeometry, loadMaterial);
  load.visible = false;
  load.receiveShadow = true;
  bed.add(load);
  return { bed, gate, load };
}

export function showTatraBed(rig: ReturnType<typeof prepareTatraBed>, angle: number, volume: number, dt: number) {
  if (!rig) return;
  const { bedCenter, bedLength, bedWidth, bedFloor, bedRim, bedPivot } = layout.truck;
  const { bed, gate, load } = rig;
  // Match the server travel and capacity. A stale packet cannot tip the
  // bed through the frame or poison the pivot transform with NaN.
  const tip = Number.isFinite(angle) ? MathUtils.clamp(angle, 0, .78) : 0;
  const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  bed.rotation.set(MathUtils.damp(bed.rotation.x, -tip, 22, elapsed), 0, 0);
  const gateAngle = MathUtils.clamp((tip - .16) * 1.7, 0, .95);
  gate.rotation.set(MathUtils.damp(gate.rotation.x, gateAngle, 22, elapsed), 0, 0);
  load.visible = Number.isFinite(volume) && volume > 0;
  if (!load.visible) return;
  const area = bedWidth * bedLength;
  const fill = Math.min(volume, area * (bedRim - bedFloor) * .89);
  const spread = Math.sqrt(Math.min(1, fill / 1.45));
  const height = fill / (spread ** 2 * area);
  // The middle of the deck dips about 27 mm below the simulation plane.
  load.position.set(0, bedFloor + height / 2 - .02 - bedPivot[1], bedCenter - bedPivot[2]);
  load.scale.set(bedWidth * spread * .96, height + .04, bedLength * spread * .96);
}
