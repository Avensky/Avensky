import { Box3, Group, Matrix4, Quaternion, Vector3, type Mesh, type Object3D } from "three";
import { brzTireWidth } from "./factoryWheelFit.ts";
import { brzWheelAxle } from "./brzWheelAxle.ts";
import { findLargestNamedObject, type WheelCorner } from "./vehicleVisualRig.ts";

const across = new Vector3(1, 0, 0);
const corners = ["fl", "fr", "rl", "rr"] as const;

// Keep the contact patch of the 330 mm physics wheel when seating the
// 215 × 625 mm visual assembly, including during a hydraulic pose.
const exportedRadius = .326;
const contactRadius = .330;
const fittedRadius = .3125;
const bodyRise = .018;
const contactOffset = new Vector3();
export function seatBrzContact(body: Object3D, center: Vector3, radius: number) {
  center.add(contactOffset.set(0, radius - contactRadius, 0).applyQuaternion(body.quaternion));
}

/** Project the actual vertices, not the corners of an already tilted box. */
function alignedBox(mesh: Mesh, alignment: Quaternion) {
  const transform = new Matrix4().makeRotationFromQuaternion(alignment).multiply(mesh.matrixWorld);
  const points = mesh.geometry.getAttribute("position"), point = new Vector3(), bounds = new Box3();
  for (let i = 0; i < points.count; i++)
    bounds.expandByPoint(point.fromBufferAttribute(points, i).applyMatrix4(transform));
  return bounds;
}

// A BRZ rim replacement must inherit the same camber, including when a style
// is installed on a wheel that is already turned or rolling.
const rimSeats = new WeakMap<Mesh, { center: Vector3; axis: Vector3; depth: number; radius: number }>();
export function brzRimSeat(mesh: Mesh) { return rimSeats.get(mesh); }

/** Run once on an unmounted clone. Preserve the complete WHEEL_* subtree,
 * including the offset valve and the small outboard face and emblem pieces. */
export function extractBrzWheel(root: Object3D, corner: WheelCorner, live = false) {
  const wheel = findLargestNamedObject(root, [`wheel_${corner}`, `${corner}_wheel`]);
  if (!wheel) return null;
  let tire: Mesh | undefined, disc: Mesh | undefined, rim: Mesh | undefined;
  wheel.traverse(node => {
    const part = node as Mesh;
    if (!part.isMesh || Array.isArray(part.material)) return;
    const name = part.material.name;
    if (/tyre|tire/i.test(name)) tire = part;
    if (/_EXT_Disc$/i.test(name)) disc = part;
    if (/_rim$/i.test(name)) rim = part;
  });
  wheel.updateWorldMatrix(true, true);
  const axle = brzWheelAxle(disc);
  const align = new Quaternion().setFromUnitVectors(axle, across);
  const bounds = tire ? alignedBox(tire, align) : new Box3().setFromObject(wheel, true).applyMatrix4(new Matrix4().makeRotationFromQuaternion(align));
  // The rotor gives the radial center and the tire gives the axle depth.
  const center = disc ? alignedBox(disc, align).getCenter(new Vector3()) : bounds.getCenter(new Vector3());
  center.x = (bounds.min.x + bounds.max.x) / 2;
  const radius = (bounds.max.z - bounds.min.z) / 2;
  const unalign = align.clone().invert();
  if (rim && disc) {
    const box = alignedBox(rim, align);
    const side = center.x < 0 ? -1 : 1;
    // Measure the seat in the rim's own units. The preview may already be
    // scaled, and the replacement inherits that same scale as a mesh child.
    const local = rim.matrixWorld.clone().invert().multiply(new Matrix4().makeRotationFromQuaternion(unalign));
    const units = new Vector3().setFromMatrixScale(local);
    const face = center.clone().setX(side < 0 ? box.min.x : box.max.x);
    rimSeats.set(rim, {
      center: face.applyMatrix4(local), axis: new Vector3(side, 0, 0).transformDirection(local),
      depth: (box.max.x - box.min.x) * units.x, radius: (box.max.z - box.min.z) * units.z / 2,
    });
  }
  const carrier = new Group(), spin = new Group();
  carrier.position.copy(center).applyQuaternion(unalign);
  carrier.add(spin);
  // Stretch along the tilted axle below the spin pivot so both stock and
  // replacement wheels stay circular, centered and independent of steering.
  const assembly = new Group();
  assembly.quaternion.copy(unalign);
  spin.add(assembly);
  assembly.attach(wheel);
  const units = radius / exportedRadius;
  const width = bounds.max.x - bounds.min.x;
  const scale = fittedRadius / exportedRadius;
  assembly.scale.set(tire && width > 0 ? brzTireWidth / 1000 * units / width : scale, scale, scale);
  // Only register the body rise in the live reference. World snapshots
  // supply wheel centers there, while previews need both corrections now.
  carrier.position.y -= (bodyRise + (live ? 0 : contactRadius - fittedRadius)) * units;
  return { carrier, spin, source: wheel, axle, radius: radius * scale, corner, front: corner[0] === "f", angle: 0 };
}

export function extractBrzWheels(root: Object3D, live = false) {
  return corners.map(corner => extractBrzWheel(root, corner, live));
}

/** The garage has no wheel snapshots. Derive signed travel from the actual
 * path, so reversing, parking against a wall and cancelled exits don't skid. */
export function prepareBrzGarageWheels(root: Object3D) {
  const wheels = extractBrzWheels(root).filter(wheel => wheel !== null);
  for (const wheel of wheels) root.attach(wheel.carrier);
  const rear = wheels.find(w => !w.front);
  const wheelbase = (wheels.find(w => w.front)?.carrier.position.z ?? 0) - (rear?.carrier.position.z ?? 0);
  function setTravel(metres: number) {
    for (const wheel of wheels) {
      wheel.carrier.rotation.y = 0;
      wheel.angle = wheel.radius > 0 ? metres / wheel.radius : 0;
      wheel.spin.quaternion.setFromAxisAngle(wheel.axle, wheel.angle);
    }
  }
  let lastX = 0, lastZ = 0, lastYaw = 0, initialized = false;
  function follow({ x, z, yaw }: { x: number; z: number; yaw: number }, active: boolean) {
    if (initialized && (x !== lastX || z !== lastZ || yaw !== lastYaw)) {
      const mid = (yaw + lastYaw) / 2;
      const ds = (x - lastX) * Math.sin(mid) + (z - lastZ) * Math.cos(mid);
      const turn = yaw - lastYaw;
      if (!active) setTravel(0);
      else if (Math.abs(ds) > 1e-7) {
        const curvature = turn / ds;
        for (const wheel of wheels) {
          if (!(wheel.radius > 0)) continue;
          // The outside tire covers more ground. The front contact patches
          // follow a wider arc than the rear, including while reversing.
          const forward = 1 - curvature * wheel.carrier.position.x;
          const lateral = wheel.front ? curvature * wheelbase : 0;
          wheel.carrier.rotation.y = Math.atan2(lateral, forward);
          wheel.angle += ds * Math.hypot(forward, lateral) / wheel.radius;
          wheel.spin.quaternion.setFromAxisAngle(wheel.axle, wheel.angle);
        }
      }
    }
    initialized = true;
    lastX = x; lastZ = z; lastYaw = yaw;
  }
  return { wheels, setTravel, follow };
}
