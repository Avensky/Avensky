import { BufferGeometry, Float32BufferAttribute } from "three";
import { GARAGE_BAY_DOORS } from "./garageDoorLayout.ts";

// Baked wall details in world metres, like the shutter housings. No new
// furniture, lights, camera, drive obstacles or props in the editor's floor plan.
export function garageResidencePanels() {
  const xyz: number[] = [], uv: number[] = [], indices: number[] = [];
  function panel(left: number, right: number, bottom: number, top: number, z: number,
                 x0: number, x1: number, y0: number, y1: number) {
    const start = xyz.length / 3;
    xyz.push(left, bottom, z, right, bottom, z, right, top, z, left, top, z);
    uv.push(x0 / 1024, 1 - y1 / 512, x1 / 1024, 1 - y1 / 512,
      x1 / 1024, 1 - y0 / 512, x0 / 1024, 1 - y0 / 512);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  // Service window between the locker bank and work lamp, below 0999.
  panel(-2.94, 2.53, .55, 2.35, -6.082, 2, 1022, 2, 350);
  for (const x of [-2.94, -1.52, 1.03, 2.46]) {
    panel(x, x + .07, .55, 2.35, -6.075, 256, 768, 449, 462);
    panel(x, x + .011, .55, 2.35, -6.07, 256, 768, 488, 499);
  }
  for (const y of [.54, 2.28]) {
    panel(-2.96, 2.55, y, y + .08, -6.06, 256, 768, 448, 462);
    panel(-2.96, 2.55, y, y + .012, -6.055, 256, 768, 488, 499);
  }
  // The inside faces of the three static hoods look towards -Z. Leave
  // each hood lamp, sill and the travel of the rolling sheet exposed.
  GARAGE_BAY_DOORS.forEach(({ position: [x, , z], height, width }, i) => {
    const half = width * .49;
    panel(x + half, x - half, height + .19, height + .56, z - .51, i * 342 + 10, i * 342 + 330, 377, 413);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}
