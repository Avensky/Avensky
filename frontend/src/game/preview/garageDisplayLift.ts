import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import type { ShopModel } from "./garageShop.ts";

const block = new BoxGeometry(1, 1, 1);
const steel = new MeshStandardMaterial({ color: "#32434a", roughness: .56, metalness: .48 });
const tread = new MeshStandardMaterial({ color: "#55595b", roughness: .74, metalness: .32 });
const safety = new MeshStandardMaterial({ color: "#dca348", roughness: .65, metalness: .25 });

export function garageDisplayLift(scene: Group, model: ShopModel) {
  const result = new Group();
  result.name = model.label;
  const [width, height, depth] = model.size;
  const deckHeight = 1.18;
  function beam(material: MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
    const part = new Mesh(block, material);
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    result.add(part);
  }
  for (const side of [-1, 1]) {
    const railX = side * (width / 2 - .49);
    beam(tread, railX, deckHeight - .06, 0, .59, .12, depth);
    for (const end of [-1, 1]) {
      const postX = side * (width / 2 - .15), postZ = end * (depth / 2 - .28);
      beam(steel, postX, .86, postZ, .14, 1.72, .17);
      beam(steel, postX, .035, postZ, .30, .07, .34);
      beam(safety, postX, .26, postZ, .15, .16, .18);
      beam(safety, railX, deckHeight - .007, end * (depth / 2 - .08), .59, .014, .13);
    }
  }
  for (const end of [-1, 1])
    beam(steel, 0, deckHeight - .19, end * (depth / 2 - .28), width, .15, .22);

  const car = scene.clone(true);
  const bounds = new Box3().setFromObject(car, true);
  if (bounds.isEmpty()) throw Error("Missing display car " + model.label);
  const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
  const fit = Math.min(1, (width - .35) / size.x, (depth - .12) / size.z, (height - deckHeight) / size.y);
  car.scale.multiplyScalar(fit);
  car.position.multiplyScalar(fit).addScaledVector(center, -fit);
  car.position.y += deckHeight + (center.y - bounds.min.y) * fit;
  car.name = "lift-display-car";
  result.add(car);
  return result;
}
