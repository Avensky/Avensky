import { BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import { pedalTreadMask, prepareBrzPedalGeometry } from "../../vehicles/cockpit/brzPedalGeometry.ts";

export type PedalName = "throttle" | "brake" | "clutch";
type Pedal = { offset: readonly [number, number, number]; width: number; throw: number; floorHinged?: boolean };
export type GaragePedalLayout = Readonly<Record<PedalName, Pedal>>;

// Right-to-left in the driver's footwell. Offsets are relative to its center.
export const BRZ_PEDAL_LAYOUT: GaragePedalLayout = {
  throttle: { offset: [-.116, .008, .157], width: .043, throw: .31, floorHinged: true },
  brake: { offset: [-.014, .040, .143], width: .067, throw: .37 },
  clutch: { offset: [.111, .040, .137], width: .060, throw: .40 },
};

const treadInset = .010;
export function restingPedalContact(origin: Vector3, pedal: Pedal) {
  const contact = origin.clone().add(new Vector3(...pedal.offset));
  contact.z -= treadInset;
  return contact;
}

export function createGaragePedalRig(car: Object3D, origin: Vector3, layout: GaragePedalLayout, source = car) {
  const faces = layout === BRZ_PEDAL_LAYOUT ? prepareBrzPedalGeometry(source) : undefined;
  const root = new Group();
  root.name = "garage-drive-pedals";
  car.add(root);
  // One material across all tread patterns, independent of the donor's
  // shared black cabin finish. No texture fetches or extra grip draws.
  const mask = faces ? pedalTreadMask() : null;
  const material = new MeshStandardMaterial(faces
    ? { map: mask, alphaTest: .5, vertexColors: true, side: DoubleSide, roughness: .52, metalness: .34 }
    : { color: 0x424750, roughness: .68, metalness: .24 });
  const armMaterial = new MeshStandardMaterial({ color: 0x22242a, roughness: .86 });
  const geometries: BoxGeometry[] = [];
  const makePedal = (name: PedalName) => {
    const { width, throw: arc, floorHinged } = layout[name];
    const lever = new Vector3(0, floorHinged ? .078 : -.125, -.023);
    const hinge = new Group();
    hinge.name = "garage-pedal-" + name;
    const contact = lever.clone();
    contact.z -= treadInset;
    hinge.position.copy(restingPedalContact(origin, layout[name])).sub(contact);
    let plate: Mesh;
    if (faces) {
      plate = faces[name];
      plate.material = material;
      plate.position.copy(contact);
      if (floorHinged) {
        // The exported accelerator extends below the fitted carpet. Keep the
        // shoe on the lower tread by sliding the pad along its own face.
        plate.scale.setScalar(.60);
        plate.position.add(new Vector3(0, .024, .0093));
      }
    } else {
      const face = new BoxGeometry(width, floorHinged ? .106 : .062, .014);
      geometries.push(face);
      plate = new Mesh(face, material);
      plate.position.copy(lever);
    }
    // Join the back of the inclined plate. A vertical stem would poke
    // through the silver face near the upper edge of the brake and clutch.
    const mount = lever.clone();
    if (faces) mount.add(floorHinged ? new Vector3(0, -.02, -.011) : new Vector3(0, .022, .013));
    const stem = new BoxGeometry(.014, mount.length(), .014);
    geometries.push(stem);
    const arm = new Mesh(stem, armMaterial);
    arm.rotation.x = Math.atan2(mount.z, mount.y);
    arm.position.copy(mount).multiplyScalar(.5);
    hinge.add(arm, plate);
    root.add(hinge);
    const target = new Vector3();
    const move = (amount: number) => {
      hinge.rotation.x = (floorHinged ? 1 : -1) * arc * amount;
      return target.copy(contact).applyQuaternion(hinge.quaternion).add(hinge.position);
    };
    return { hinge, move };
  };
  const throttle = makePedal("throttle"), brake = makePedal("brake"), clutch = makePedal("clutch");
  return { clutchHinge: clutch.hinge, throttle: throttle.move, brake: brake.move, clutch: clutch.move,
    setActive(active: boolean) {
      root.visible = active;
      faces?.setActive(active);
    },
    dispose() {
      root.visible = false;
      faces?.dispose();
      root.removeFromParent();
      geometries.forEach(geometry => geometry.dispose());
      mask?.dispose();
      material.dispose();
      armMaterial.dispose();
    },
  };
}
