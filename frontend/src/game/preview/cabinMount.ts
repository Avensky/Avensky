import { Group, Mesh, type Object3D } from "three";
import { bottleProp } from "../../vehicles/cosmetics/garageCargo";

export type CabinLayout = "seat" | "empty" | "bottle" | "pair";

// Match only the full-detail models. The BRZ wheel and driver are on +X.
// Include the passenger harness backing and badge, not just recolorable meshes.
const passenger = [
  "Mesh133__Color_A08_6_0", "Mesh133__Color_B05_3_0", "Mesh133_black1_0",
  "Mesh134__9_0", "Mesh134_black1_0", "Mesh134_red1_0",
  "Mesh135__Color_C03_1_0", "Mesh136_black1_0",
];

export function cabinSeatMeshes(root: Object3D, model: string): Mesh[] {
  if (model === "brz") {
    const seats = passenger.map(name => root.getObjectByName(name));
    return seats.every((node): node is Mesh => node instanceof Mesh) ? seats : [];
  }
  const bench: Mesh[] = [];
  if (model === "mini") root.traverse(node => {
    if (node instanceof Mesh && node.material.name === "RearSeat") bench.push(node);
  });
  return bench.length === 1 ? bench : [];
}

// Scene-space metres. Keep both cylinders and their straps under one removable parent.
export function fitCabin(root: Object3D, model: string, seats: Mesh[], layout: CabinLayout) {
  if (!seats.length || layout === "seat") return;
  const previous = seats.map(mesh => mesh.visible);
  const rack = new Group();
  rack.name = "garage-cabin-nitrous";
  const count = layout === "pair" ? 2 : layout === "bottle" ? 1 : 0;
  for (let i = 0; i < count; i++) {
    const bottle = bottleProp();
    const offset = i - (count - 1) / 2;
    if (model === "brz") {
      bottle.rotation.y = Math.PI / 2;
      bottle.position.set(-.36 + offset * .21, .24, -.14);
    } else {
      bottle.position.set(offset * .52, -.21, -.97);
    }
    rack.add(bottle);
  }
  seats.forEach(mesh => { mesh.visible = false; });
  if (count) root.add(rack);
  return () => {
    rack.removeFromParent();
    rack.children.forEach(node => {
      if (node instanceof Mesh) {
        node.geometry.dispose();
        node.material.dispose();
      }
    });
    seats.forEach((mesh, i) => { mesh.visible = previous[i]; });
  };
}
