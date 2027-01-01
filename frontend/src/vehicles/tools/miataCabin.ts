import { MathUtils, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from "three";
import { MAX_WHEEL_ANGLE } from "../../controls/wheelGeometry.ts";
import { VehicleFlags } from "../../store/input/protocol/inputMasks.ts";
import { miataBaseId, miataModifiedId } from "../miataBase.ts";
import { applyFleetSurface, type FleetSurfaceId } from "./fleetMaterialLibrary.ts";

// Keep the donor's actual wheel and seat assemblies together. Each accessory
// must match a known assembly before it can leave the car.
function part(group: Object3D, suffix: string, vertices: number, indices: number) {
  const mesh = group.getObjectByName(group.name + "_" + suffix + "_0");
  if (mesh instanceof Mesh && mesh.parent === group && mesh.material instanceof MeshStandardMaterial &&
      mesh.geometry.attributes.position?.count === vertices && mesh.geometry.index?.count === indices &&
      !mesh.geometry.groups.length && !("isSkinnedMesh" in mesh)) return mesh;
}

function seat(root: Object3D, side: "driver" | "passenger") {
  const group = root.getObjectByName("RLA_miata_seat_" + side + "_a");
  if (!group || group.children.length !== 4) return;
  const left = side === "driver";
  const frame = part(group, "RRpbrMatteBlack", left ? 4213 : 4190, left ? 13692 : 13689);
  if (frame && part(group, "RLA_miata_interior_leather", left ? 3167 : 2852, 13014) &&
      part(group, "RLA_miata_seats", 696, 3258)) return { group, frame };
}

// Install after prepareTrialSurfaces. Its neutral horn insert and suppressed
// seat embroidery on Modified stay part of their respective assemblies.
export function fitMiataCabin(id: string, root: Object3D) {
  if (id !== miataBaseId && id !== miataModifiedId) return;
  const wheel = root.getObjectByName("RLA_miata_steeringwheel_a");
  const driver = seat(root, "driver"), passenger = seat(root, "passenger");
  const parent = wheel?.parent;
  if (!wheel || !parent || !driver || !passenger || driver.group.parent !== parent ||
      passenger.group.parent !== parent || wheel.children.length !== 6 || !wheel.matrixAutoUpdate) return;
  const rim = part(wheel, "RLA_miata_alcantara", 3218, 13344);
  const hub = part(wheel, "RLA_Mat_Dark_Steel_v10", 2690, 6996);
  const spokes = part(wheel, "RRpbrMatteBlack", 986, 2166);
  if (!rim || !hub || !spokes || !part(wheel, "RLA_miata_stitch", 166, 480) ||
      !part(wheel, "RLA_Mat_Rubber_v10", 997, 3168)) return;

  const undo: (() => void)[] = [];
  function finish(mesh: Mesh, surface: FleetSurfaceId, preserve = false) {
    const original = mesh.material as MeshStandardMaterial;
    const copy = original.clone();
    applyFleetSurface(copy, surface, preserve);
    mesh.material = copy;
    undo.push(() => {
      if (mesh.material === copy) mesh.material = original;
      copy.dispose();
    });
    return copy;
  }
  // The modified suede was metallic and the steel was mirror smooth.
  finish(rim, "cabin-leather", true);
  finish(hub, "rim-alloy", true);
  for (const panel of [spokes, driver.frame, passenger.frame]) finish(panel, "cabin-trim");

  // The webbing shares a node with the body, outside both seat groups.
  // Retain its baked shading and the modified car's original accent.
  const shell = id === miataBaseId && parent.getObjectByName("RLA_miata_headlight_R_popup");
  const belt = shell && part(shell, "RLA_miata_seatbelt", 456, 672);
  if (belt) finish(belt, "cabin-trim").roughness = .86;

  // Both knob variants overlap on the same shaft. Retain the patterned
  // manual knob, original boot and threaded mounting collar.
  const extra = parent.getObjectByName("RLA_miata_shift_knob_a");
  const manual = parent.getObjectByName("RLA_miata_shift_knob_M");
  if (extra?.visible && manual?.visible && extra.children.length === 3 &&
      part(extra, "RLA_miata_interior_leather", 287, 1440) && part(extra, "RRpbrAluminumSemiPolish", 367, 1800) &&
      part(manual, "RLA_miata_interior_leather", 613, 3240) && part(manual, "RLA_miata_symbols_a", 41, 120)) {
    extra.visible = false;
    undo.push(() => { extra.visible = true; });
  }

  const dash = parent.getObjectByName("RLA_miata_dash");
  function indicator(side: "L" | "R") {
    const face = dash && part(dash, "RLA_miata_signal_" + side + "_int", 15, 15);
    if (!face) return;
    const lamp = finish(face, "cabin-trim");
    lamp.color.setHex(0x111713);
    lamp.emissive.setHex(0x35ff85);
    lamp.emissiveIntensity = 0;
    return lamp;
  }
  const left = indicator("L"), right = indicator("R");

  const mounts = { wheel, driver: driver.group, passenger: passenger.group };
  const siblings = [...parent.children];
  let disposed = false;
  const setInstalled = (slot: keyof typeof mounts, installed: boolean) => {
    if (disposed) return;
    const node = mounts[slot];
    if (!installed) {
      if (node.parent === parent) parent.remove(node);
    } else if (!node.parent) {
      // Preserve source order even when refitting parts in reverse order.
      const next = siblings.slice(siblings.indexOf(node) + 1).find(n => n.parent === parent);
      parent.add(node);
      if (next) {
        parent.children.pop();
        parent.children.splice(parent.children.indexOf(next), 0, node);
      }
    }
  };

  // The grip and machined hub share this local Y axis. Turning around the
  // exporter origin instead would make the rim orbit the column by 1.1 mm.
  const origin = wheel.position.clone(), rest = wheel.quaternion.clone();
  const offset = new Vector3(-.000336, 0, -.0011).multiply(wheel.scale);
  const center = offset.clone().applyQuaternion(rest).add(origin);
  const turn = new Quaternion(), axis = new Vector3(0, -1, 0), arm = new Vector3();
  let previous = 0;
  return {
    mounts, setInstalled,
    steer(angle: number) {
      // Short normalized cars use 0.56 rad of rack travel at full lock.
      const fraction = Number.isFinite(angle) ? MathUtils.clamp(angle / .56, -1, 1) : 0;
      if (disposed || fraction === previous) return;
      previous = fraction;
      wheel.quaternion.copy(rest).multiply(turn.setFromAxisAngle(axis, fraction * MathUtils.degToRad(MAX_WHEEL_ANGLE)));
      wheel.position.copy(fraction ? center : origin);
      if (fraction) wheel.position.sub(arm.copy(offset).applyQuaternion(wheel.quaternion));
    },
    signals(mask: number, elapsed: number) {
      if (disposed) return;
      const blink = elapsed % 1 < .5;
      if (left) left.emissiveIntensity = blink && (mask & (VehicleFlags.BLINKER_LEFT | VehicleFlags.HAZARDS)) ? 1.5 : 0;
      if (right) right.emissiveIntensity = blink && (mask & (VehicleFlags.BLINKER_RIGHT | VehicleFlags.HAZARDS)) ? 1.5 : 0;
    },
    dispose() {
      if (disposed) return;
      for (const slot of ["wheel", "driver", "passenger"] as const) setInstalled(slot, true);
      wheel.position.copy(origin);
      wheel.quaternion.copy(rest);
      disposed = true;
      for (const restore of undo) restore();
    },
  };
}
