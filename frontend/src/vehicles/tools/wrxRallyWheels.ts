import { BoxGeometry, Matrix3, Matrix4, Mesh, Vector3, type BufferGeometry, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fittedWheel } from "../cosmetics/fittedWheel.ts";

// Use the wheel studio's gravel alloy and bead seat. Leave its road band
// unprinted so the block pattern is defined once, by the raised rubber.
const outer = 1.2;
function gravelWheel() {
  const set = fittedWheel({
    rim: "rally", tire: "stock", tread: "slick", finish: "cut", wall: "black",
    face: "#d7a552", lip: "#f0cb88", hardware: "#49505a", rimWidth: 78, tireWidth: 95,
  }, outer, 1, 0);
  const base = set.mesh.geometry, points = base.getAttribute("position");
  // Narrow the twelve gravel spokes tangentially while keeping their
  // full-width roots under the cap and their ends seated inside the lip.
  const sector = Math.PI / 6;
  const face = base.index!.array.subarray(0, base.groups[0].count);
  for (const i of new Set(face)) {
    const x = points.getX(i), y = points.getY(i);
    if (Math.hypot(x, y) < .23) continue;
    const axis = sector * Math.round(Math.atan2(y, x) / sector);
    const dx = -Math.sin(axis), dy = Math.cos(axis);
    const cut = .48 * (dx * x + dy * y);
    points.setXY(i, x - cut * dx, y - cut * dy);
  }
  // Sink the casing under the tread, with rounded shoulders. The outside
  // of the blocks stays within the old rolling radius even on full lock.
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i);
    if (Math.hypot(x, y) <= 1.02) continue;
    const scale = .96 - .024 * (points.getZ(i) * 2) ** 4;
    points.setXY(i, x * scale, y * scale);
  }
  base.computeVertexNormals();
  const row: BufferGeometry[] = [];
  const pitch = 2 * Math.PI / 48;
  for (const side of [-1, 1]) {
    const inner = new BoxGeometry(.113, .07, .165).rotateY(side * .38).translate(0, outer - .039, side * .105);
    const shoulder = new BoxGeometry(.117, .056, .17).rotateY(-side * .12).translate(0, outer - .053, side * .294);
    row.push(inner, shoulder.rotateZ(pitch * .45));
  }
  const blocks = mergeGeometries(row);
  const geometry = mergeGeometries([base, ...Array.from({ length: 48 }, (_, i) => blocks.clone().rotateZ(pitch * i))]);
  // Extend the last (road rubber) draw to include all 192 blocks.
  for (const group of base.groups) {
    const count = group === base.groups.at(-1) ? geometry.index!.count - group.start : group.count;
    geometry.addGroup(group.start, count, group.materialIndex);
  }
  return new Mesh(geometry, set.mesh.material);
}

// Cache only the CPU template. Each car owns its GPU buffers and finish.
let template: ReturnType<typeof gravelWheel> | undefined;

// The hubcap is a separate, stationary draw in the normalized car. The
// rim, barrel and tire move to the spin carrier when leaving the garage.
export function mountRallyWheels(root: Object3D, steering?: Object3D) {
  const frame = steering ?? root;
  frame.updateWorldMatrix(true, true);
  if (steering) root.updateWorldMatrix(true, true);
  const inverse = frame.matrixWorld.clone().invert();
  const stock = new Map<Object3D, boolean>();
  const corners = new Set<string>();
  const liners: { liner: Mesh; before: Vector3; offset: Vector3 }[] = [];
  const seats = [];
  for (const suffix of ["", "001", "002", "003"]) {
    const tire = frame.getObjectByName("Tire" + suffix);
    const rim = frame.getObjectByName("Rim" + suffix);
    const drum = frame.getObjectByName("Drum" + suffix);
    const cap = root.getObjectByName("Logo" + suffix);
    if (!(tire instanceof Mesh && rim instanceof Mesh && drum instanceof Mesh && cap instanceof Mesh) ||
        tire.material.name !== "Tire Rubber" || rim.material.name !== "Wheel Rim" ||
        drum.material.name !== "Wheel Rim" || cap.material.name !== "Logo") return;
    const spin = tire.parent, pivot = spin?.parent;
    if (steering && (!spin || !pivot || pivot.parent !== steering || rim.parent !== spin || drum.parent !== spin)) return;
    const local = new Matrix4().multiplyMatrices(inverse, tire.matrixWorld);
    const box = tire.geometry.boundingBox;
    if (!box) return;
    // The donor has its axle along local X and both radial axes scaled alike.
    const size = box.getSize(new Vector3()).multiply(new Vector3().setFromMatrixScale(local));
    const radius = (size.y + size.z) / 4;
    if (!(radius > 0 && Math.abs(size.y - size.z) < .01 * radius && size.x > .6 * radius && size.x < .9 * radius)) return;
    const center = steering && pivot ? pivot.position : box.getCenter(new Vector3()).applyMatrix4(local);
    const side = Math.sign(center.x);
    if (!side || !center.z) return;
    const corner = (center.z > 0 ? "Ft" : "Bk") + (side < 0 ? "L" : "R");
    corners.add(corner);
    const brake = steering && root.getObjectByName("WRX-wheelbrake" + corner);
    if (steering && (!brake || brake.children.length !== 2)) return;
    const width = size.x * .89;
    // The factory front inner liners cut through the tires at lock. Recess
    // these two panels only, allowing a 45° steering sweep on either side.
    if (center.z > 0) {
      const liner = root.getObjectByName(side < 0 ? "Cylinder001" : "Cylinder002");
      if (liner instanceof Mesh && liner.material.name === "Dark Plastic.001" && liner.parent &&
          liner.matrixAutoUpdate && liner.geometry.boundingBox) {
        const bounds = liner.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(liner.matrixWorld));
        const edge = side < 0 ? -bounds.min.x : bounds.max.x;
        const limit = Math.abs(center.x) - (radius + width / 2) * Math.SQRT1_2 - .006;
        const parent = new Matrix3().setFromMatrix4(inverse.clone().multiply(liner.parent.matrixWorld));
        if (edge > limit && limit > 0 && edge < Math.abs(center.x)) {
          const offset = new Vector3(side * (limit - edge), 0, 0).applyMatrix3(parent.invert());
          liners.push({ liner, before: liner.position.clone(), offset });
        }
      }
    }
    seats.push({ tire, parent: steering && spin ? spin : root, center, side, radius, width, pivot, brake });
    for (const mesh of [tire, rim, drum, cap]) stock.set(mesh, mesh.visible);
  }
  if (corners.size !== 4 || stock.size !== 16) return;
  const pattern = template ??= gravelWheel();
  const geometry = pattern.geometry.clone(), materials = pattern.material.map(material => material.clone());
  const mounted: Object3D[] = [];
  for (const { tire, parent, center, side, radius, width, pivot, brake } of seats) {
    // Normalized wheels leave the calipers on the shell. Keep their factory
    // position relative to the axle while steering, independent of tire spin.
    if (brake && pivot) {
      const caliper = brake.clone();
      caliper.matrixAutoUpdate = false;
      caliper.matrix.makeTranslation(-center.x, -center.y, -center.z).multiply(inverse).multiply(brake.matrixWorld);
      pivot.add(caliper);
      mounted.push(caliper);
      stock.set(brake, brake.visible);
    }
    const wheel = new Mesh(geometry, materials);
    wheel.name = "Rally wheel";
    if (!steering) wheel.position.copy(center);
    wheel.rotation.y = side * Math.PI / 2;
    wheel.scale.set(radius / outer, radius / outer, width);
    wheel.castShadow = tire.castShadow;
    wheel.receiveShadow = tire.receiveShadow;
    wheel.layers.mask = tire.layers.mask;
    parent.add(wheel);
    mounted.push(wheel);
  }
  for (const { liner, offset } of liners) {
    liner.position.add(offset);
    liner.updateWorldMatrix(false, false);
  }
  for (const mesh of stock.keys()) mesh.visible = false;
  return () => {
    if (!stock.size) return;
    for (const [mesh, visible] of stock) mesh.visible = visible;
    stock.clear();
    for (const { liner, before } of liners) {
      liner.position.copy(before);
      liner.updateWorldMatrix(false, false);
    }
    for (const part of mounted) part.removeFromParent();
    geometry.dispose();
    for (const material of materials) material.dispose();
  };
}
