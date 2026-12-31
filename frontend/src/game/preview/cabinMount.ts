import { stockBottle, mounts } from "../../vehicles/nitrousInventory.ts";
import { cargoFits, hasCargoFit, interceptorRise } from "../../vehicles/nitrousFits.ts";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { stagingModelScale } from "../../vehicles/stagingModelScale.ts";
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
export function fitCabin(root: Object3D, model: string, seats: Mesh[], layout: CabinLayout, style = stockBottle) {
  const cargo = hasCargoFit(model);
  // Keep the physical bottle and tray sizes when the donor shell is registered.
  const modelScale = stagingModelScale(model);
  if (cargo ? layout !== "bottle" : !seats.length || layout === "seat") return;
  const previous = seats.map(mesh => mesh.visible);
  const rack = new Group();
  rack.name = "garage-cabin-nitrous";
  const count = layout === "pair" ? 2 : layout === "bottle" ? 1 : 0;
  function support(w: number, h: number, depth: number, x: number, y: number, z: number) {
    const tray = new Mesh(new BoxGeometry(w, h, depth),
      new MeshStandardMaterial({ color: mounts[style.mount], roughness: .55 }));
    tray.name = "Removable bottle tray";
    tray.position.set(x, y, z);
    rack.add(tray);
  }
  if (count && model === "brz") {
    support(count === 2 ? .4 : .18, .032, .48, -.36, .177, -.14);
  } else if (count && model === "mini") {
    // The bench includes its base. Bridge the gap to the exposed floor.
    support(1, .03, .18, 0, -.306, -.97);
    for (const x of [-.42, .42]) support(.04, .268, .10, x, -.455, -.97);
  }
  for (let i = 0; i < count; i++) {
    const bottle = bottleProp(style);
    const offset = i - (count - 1) / 2;
    if (cargo) {
      const [z, base] = cargoFits[model];
      const floor = base + (model === "interceptor" ? interceptorRise : 0);
      support(.48 / modelScale, .048 / modelScale, .18 / modelScale, 0, floor + .006 / modelScale, z);
      if (model === "interceptor") {
        const bottom = base - .008, top = floor - .018;
        for (const x of [-.14, .14]) support(.04, top - bottom, .08, x, (top + bottom) / 2, z);
      }
      bottle.position.set(0, floor + .111 / modelScale, z);
      bottle.scale.multiplyScalar(1 / modelScale);
    } else if (model === "brz") {
      bottle.rotation.y = Math.PI / 2;
      bottle.position.set(-.36 + offset * .21, .274, -.14);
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
