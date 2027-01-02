import { MathUtils, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { freightModel } from "../../world/freightModel.ts";
import { recoveryParts } from "../../world/recoveryModel.ts";

const axle = -1.81;
function buildPallet() {
  const { part, join, dispose } = recoveryParts();
  // Two transverse straps over the frame, anchored above the wheel tubs.
  const web = "#ff981d", half = .575, wall = .79, top = 1.996, anchor = 1.39;
  const run = wall - half, rise = top - anchor;
  for (const z of [axle - .32, axle + .32]) {
    part(web,0,top,z,half*2,.014,.046);
    for (const side of [-1,1]) {
      part(web,side*(wall+half)/2,(top+anchor)/2,z,.014,Math.hypot(run,rise),.046,0,side*Math.atan2(run,rise));
      part("#4d5862",side*(wall-.024),anchor,z,.048,.065,.082);
    }
  }
  const straps = join();
  dispose();
  return {
    straps, pumps: freightModel("pumps", "low"), users: 0,
    material: new MeshStandardMaterial({ vertexColors: true, roughness: .68 }),
  };
}

let shared: ReturnType<typeof buildPallet> | undefined;

// The hardware is shared, but each truck owns its two transforms and latch.
export function mountBedPallet(root: Object3D) {
  const bed = root.getObjectByName("CEN_Bed");
  if (!bed) return;
  const kit = shared ??= buildPallet();
  kit.users++;
  const pumps = new Mesh(kit.pumps, kit.material), straps = new Mesh(kit.straps, kit.material);
  pumps.name = "CEN_PumpPallet";
  straps.name = "CEN_TieDowns";
  for (const mesh of [pumps, straps]) {
    mesh.castShadow = mesh.receiveShadow = true;
    bed.add(mesh);
  }
  return {
    set(byte: number) {
      // The low runners clear the ribs by 1 mm. Seat over the rear axle
      // before tightening, and unfasten before sliding out onto the gate.
      const slide = MathUtils.smoothstep(byte, 0, 214);
      pumps.position.set(0, 1.105, axle + 1.48 - 1.134*(1-slide));
      straps.visible = byte === 255;
    },
    dispose() {
      bed.remove(pumps, straps);
      if (--kit.users === 0) {
        kit.pumps.dispose();
        kit.straps.dispose();
        kit.material.dispose();
        shared = undefined;
      }
    },
  };
}
