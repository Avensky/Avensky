import { Group, MathUtils, Mesh, Quaternion, Vector3, type Object3D } from "three";
import { splitVehicleAssembly } from "./splitGarageSteering";

// Fingerprints and triangle ranges from the streamed BRZ export. Splits remain
// in the preview scene and are skipped if the source geometry changes.
const SUPPORT = { sourceName: "HOOD_LATCH", material: "black1", count: 978, vertex: 20,
  point: [-.453236, .658195, -1.830351], ranges: [[8, 35], [99, 103], [187, 322]] } as const;
const WIPER_LEFT = { sourceName: "WINDSHIELD_WIPERS", material: "black1", count: 1371, vertex: 14,
  point: [-.647384, .782647, -.976575], ranges: [[6, 14], [146, 323], [377, 409], [427, 457]] } as const;
const WIPER_RIGHT = { sourceName: "WINDSHIELD_WIPERS", material: "black1", count: 1371, vertex: 0,
  point: [.494293, .831712, -.817978], ranges: [[0, 6], [14, 146], [323, 377], [409, 427]] } as const;
const PARKING_BRAKE = { sourceName: "Mesh117_black1_0", material: "black1", count: 10719, vertex: 197,
  point: [-.086615, .534124, -.240677], ranges: [[91, 97], [123, 135], [149, 167], [251, 257], [273, 285], [3525, 3573]] } as const;
const SHIFT_KNOB = { sourceName: "Mesh117_black1_0", material: "black1", count: 10719, vertex: 56,
  point: [-.002882, .586392, -.284395], ranges: [[30, 62], [85, 91], [109, 113], [170, 174], [201, 251], [772, 1116],
    [1732, 1760], [1784, 1814], [2093, 2149], [2469, 2527]] } as const;

export type BrzHoodProp = {
  grip: Object3D;
  tip: Object3D;
  fit(frame: Object3D): Object3D;
  place(amount: number): void;
};

export function prepareBrzHardware(root: Group, { splitLevers = true } = {}) {
  const assemblies: NonNullable<ReturnType<typeof splitVehicleAssembly>>[] = [];
  const localPoint = (source: Mesh, point: readonly [number, number, number]) =>
    root.worldToLocal(source.localToWorld(new Vector3(...point)));
  function split(section: typeof SUPPORT | typeof WIPER_LEFT | typeof WIPER_RIGHT | typeof PARKING_BRAKE | typeof SHIFT_KNOB,
    id: string, at: readonly [number, number, number]) {
    const source = root.getObjectByName(section.sourceName);
    if (!(source instanceof Mesh)) return undefined;
    const assembly = splitVehicleAssembly(root, [section], `${id}-pivot`, localPoint(source, at));
    if (!assembly) return undefined;
    assemblies.push(assembly);
    assembly.root.children[0].name = id;
    return assembly.root;
  }
  root.updateWorldMatrix(true, true);
  const rodSource = root.getObjectByName(SUPPORT.sourceName);
  const rod = split(SUPPORT, "brz-hood-prop-rod", [.239, .637, -1.935]);
  const prop: BrzHoodProp | undefined = rod && rodSource instanceof Mesh ? (() => {
    const end = localPoint(rodSource, [-.490, .650, -1.808]).sub(rod.position);
    const grip = new Group(), tip = new Group();
    grip.position.copy(end).multiplyScalar(.92);
    tip.position.copy(end);
    grip.name = "brz-prop-grip";
    tip.name = "brz-prop-tip";
    rod.add(grip, tip);
    const upright = new Vector3(0, 1, 0), parked = end.normalize(), target = new Vector3();
    const raised = new Quaternion().setFromUnitVectors(parked, upright), rest = new Quaternion(), inserted = new Quaternion();
    let socket: Object3D | undefined;
    return {
      grip, tip,
      fit(frame) {
        socket = new Group();
        socket.name = "brz-hood-prop-socket";
        // Underside vertex on HOOD_FRAME. At 39 degrees the original rod
        // spans this point to within 2 mm without changing its length.
        socket.position.set(.309387, .633555, -1.968785);
        frame.add(socket);
        return socket;
      },
      place(amount) {
        if (amount <= .76 || !socket) {
          rod.quaternion.slerpQuaternions(rest, raised, MathUtils.clamp(amount / .76, 0, 1));
          return;
        }
        target.copy(root.worldToLocal(socket.getWorldPosition(target))).sub(rod.position).normalize();
        inserted.setFromUnitVectors(parked, target);
        rod.quaternion.slerpQuaternions(raised, inserted, (amount - .76) / .24);
      },
    };
  })() : undefined;
  const wiperSource = root.getObjectByName(WIPER_LEFT.sourceName);
  const left = split(WIPER_LEFT, "brz-wiper-left", [-.637, .748, -.929]);
  const right = split(WIPER_RIGHT, "brz-wiper-right", [-.270, .768, -.949]);
  // Contact ends of the export's separate rubber components, in the same
  // checked source frame as the moving meshes. Rain projects these segments
  // about the actual pivot/axis instead of guessing a circular screen arc.
  function wipe(pivot: Group | undefined, sourceAxis: readonly [number, number, number],
    near: readonly [number, number, number], far: readonly [number, number, number], radians: number) {
    if (!pivot || !(wiperSource instanceof Mesh)) return undefined;
    const axis = localPoint(wiperSource, sourceAxis).sub(localPoint(wiperSource, [0, 0, 0])).normalize();
    const metadata = { axis: axis.toArray(),
      near: localPoint(wiperSource, near).sub(pivot.position).toArray(),
      far: localPoint(wiperSource, far).sub(pivot.position).toArray(), radians };
    pivot.userData.windshieldWiper = metadata;
    return { axis, radians };
  }
  // Fit each physical spindle to its part of the curved windshield. A shared
  // guessed normal lifted the blades 10–17 cm from the glass during a pass.
  // The driver's 80-degree endpoint follows the A-pillar; the longer passenger
  // reach already meets the upper glass at 49 degrees and must not cross it.
  const leftWipe = wipe(left, [-.226419, .778151, -.585845],
    [-.364731, .816511, -.854375], [.160885, .812880, -.898458], MathUtils.degToRad(-80));
  const rightWipe = wipe(right, [-.069299, .793276, -.604906],
    [.226249, .805533, -.902343], [.674086, .813133, -.725336], -.86);
  // The garage needs separately selectable parts. In the driver's car the
  // lever animator owns Mesh117, including its release button and shift cap.
  // Splitting those triangles here would leave static copies over both boots.
  if (splitLevers) {
    split(PARKING_BRAKE, "brz-parking-brake", [-.081, .446, .052]);
    split(SHIFT_KNOB, "brz-shift-knob", [-.002, .54, -.255]);
  }
  return {
    objects: assemblies.map(item => item.root),
    prop,
    wipers: left && right && leftWipe && rightWipe ? (amount: number) => {
      left.quaternion.setFromAxisAngle(leftWipe.axis, amount * leftWipe.radians);
      right.quaternion.setFromAxisAngle(rightWipe.axis, amount * rightWipe.radians);
    } : undefined,
    dispose() { for (const assembly of assemblies.reverse()) assembly.dispose(); },
  };
}
