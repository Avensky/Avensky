import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";

export function carSource(model) {
  const car = new Group();
  const add = (name, size, at) => {
    const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial());
    mesh.name = name; mesh.position.fromArray(at); car.add(mesh); return mesh;
  };
  add("BODY", [1.75, .65, 4.2], [0, .65, 0]);
  for (const side of [-1, 1]) {
    const left = side > 0;
    const prefix = left ? "LEFT" : "RIGHT";
    const panel = model === "camaro" ? `DOOR_${prefix}` : side < 0 ? "Mesh140_body_0" : "Mesh155_body_0";
    add(panel, [.08, .72, 1.35], [side * .86, .63, -.04]);
    if (model === "camaro") {
      add(`DOOR_${prefix}_6`, [.07, .36, .8], [side * .71, .68, 0]);
      add(left ? "LEFT_WINDOW" : "RIGHT_WINDOWS", [.035, .27, 1.02], [side * .69, 1.13, -.15]);
      add(`MIRROR_${prefix}`, [.17, .15, .23], [side * .94, 1.02, .39]);
    } else {
      add(side < 0 ? "Mesh141_body_0" : "Mesh156_body_0", [.055, .06, .15], [side * .91, .70, -.40]);
      add(side < 0 ? "WINDOW_FRONT_LEFT" : "WINDOW_FRONT_RIGHT", [.035, .27, 1.02], [side * .69, 1.10, -.15]);
    }
  }
  return car;
}
