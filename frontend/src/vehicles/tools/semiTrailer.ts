import { Box3, BufferGeometry, Euler, Group, MathUtils, Mesh, Quaternion, Sphere, Vector3,
  type Matrix4, type Object3D } from "three";
import { fifthWheelHeight, fifthWheelZ, semiAngles } from "../../net/semiHitches.ts";

type Section = { cab?: BufferGeometry; van?: BufferGeometry };
const sections = new WeakMap<BufferGeometry, { frame: Matrix4; hitch: number; section: Section }>();

// The packed semi shares material draws between cab, chassis and box. Split
// whole connected pieces, never individual faces at a plane through the rig.
// Keep the original position, normal, color and texture buffers immutable.
function splitDraw(g: BufferGeometry, frame: Matrix4, hitch: number): Section {
  const cached = sections.get(g);
  if (cached?.hitch === hitch && cached.frame.equals(frame)) return cached.section;
  if (g.boundingBox) {
    const bounds = g.boundingBox.clone().applyMatrix4(frame);
    if (bounds.max.z < hitch - 1.1) return { van: g };
    if (bounds.min.z > hitch + 2.07) return { cab: g };
  }
  const p = g.getAttribute("position"), index = g.index;
  if (!p) return { cab: g };
  const count = index?.count ?? p.count;
  const at = (i: number) => index ? index.getX(i) : i;
  const local = new Vector3(), world = new Vector3();
  const links = new Int32Array(p.count).fill(-1);
  const seam = new Map<string, number>();
  const find = (i: number) => {
    while (links[i] !== i) {
      links[i] = links[links[i]];
      i = links[i];
    }
    return i;
  };
  // Join coincident edges across UV seams, including non-indexed draws.
  // Only visit referenced vertices. The spare views still share buffers
  // with all ten disconnected road wheels.
  for (let i = 0; i < count; i++) {
    const v = at(i);
    if (links[v] === -1) {
      local.fromBufferAttribute(p, v);
      const key = local.x + "/" + local.y + "/" + local.z;
      links[v] = seam.get(key) ?? v;
      if (links[v] === v) seam.set(key, v);
    }
    if (i % 3) links[find(v)] = find(at(i - i % 3));
  }
  const boxes = new Map<number, Box3>();
  for (let i = 0; i < p.count; i++) {
    if (links[i] < 0) continue;
    const component = find(i);
    let box = boxes.get(component);
    if (!box) boxes.set(component, box = new Box3());
    box.expandByPoint(world.fromBufferAttribute(p, i).applyMatrix4(frame));
  }
  // Above the fifth wheel the box overhangs the tractor. Below it the
  // frame, fuel tanks and drive axle stay with the cab. Locate the front
  // cap from long connected box panels when they share this material.
  // The white box has its own disconnected front cap and trim draws.
  // Its measured nose is ahead of the pin but behind the cab bulkhead.
  let nose = hitch + (hitch > 2 ? 2.07 : 1);
  for (const { min, max } of boxes.values()) {
    if (min.z < -2 && max.y > 2 && max.z > hitch && max.z < hitch + 1.7)
      nose = Math.max(nose, max.z + .025);
  }
  const rear = new Set<number>();
  for (const [component, { min, max }] of boxes) {
    const cut = max.y >= fifthWheelHeight - .05 && (hitch < 2 || max.z < hitch + 2.07 || min.z < -2)
      ? nose : hitch - 1.1;
    if ((min.z + max.z) * .5 < cut) rear.add(component);
  }
  function view(van: boolean) {
    const geometry = new BufferGeometry(), bounds = new Box3(), faces: number[] = [];
    for (const [key, attribute] of Object.entries(g.attributes)) geometry.setAttribute(key, attribute);
    const groups = g.groups.length ? g.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const group of groups) {
      const start = faces.length;
      for (let i = group.start; i < group.start + group.count; i += 3) {
        if (rear.has(find(at(i))) !== van) continue;
        for (let j = i; j < i + 3; j++) {
          faces.push(at(j));
          bounds.expandByPoint(local.fromBufferAttribute(p, at(j)));
        }
      }
      if (g.groups.length && faces.length > start) geometry.addGroup(start, faces.length - start, group.materialIndex);
    }
    geometry.setIndex(faces);
    geometry.boundingBox = bounds;
    geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
    return geometry;
  }
  const section = !rear.size ? { cab: g } : rear.size === boxes.size ? { van: g }
    : { cab: view(false), van: view(true) };
  sections.set(g, { frame: frame.clone(), hitch, section });
  return section;
}

type Hub = { pivot: Group; definition: { center: readonly number[] } };

// Called on an unmounted model clone after mounting the individual hubs.
// The trailer frame is expressed in metres in the same space as steering.
export function mountSemiTrailer(root: Group, id: string, steering: Group, hubs: Hub[]) {
  const z = fifthWheelZ(id);
  if (z === undefined) return;
  const rearHubs = hubs.filter(hub => hub.definition.center[2] < 0);
  if (hubs.length !== 10 || rearHubs.length !== 6) return;
  root.updateMatrixWorld(true);
  const moves: { object: Object3D; parent: Object3D; section?: Section }[] = [];
  function inspect(object: Object3D) {
    if (object.parent) {
      // Keep the original dry-van doors and their local hinge axes intact.
      if (id === "stage-heavy-truck-01" && object.name === "BigTruck0101Main") return;
      if (id === "stage-heavy-truck-01" && /^BigTruck0102(Door|Main|Trailer)/.test(object.name)) {
        moves.push({ object, parent: object.parent });
        return;
      }
      if (object instanceof Mesh && !object.children.length) {
        const section = splitDraw(object.geometry, object.matrixWorld, z!);
        if (section.van) moves.push({ object, parent: object.parent, section });
      }
    }
    object.children.forEach(inspect);
  }
  inspect(root);
  if (!moves.length) return;

  const adapter = new Group(), box = new Group(), bogie = new Group();
  adapter.matrixAutoUpdate = false;
  adapter.matrix.copy(root.matrixWorld).invert();
  root.add(adapter);
  adapter.add(box);
  steering.add(bogie);
  for (const { pivot } of rearHubs) bogie.add(pivot);
  const frames = new Map<Object3D, Group>();
  for (const { object, parent, section } of moves) {
    let frame = frames.get(parent);
    if (!frame) {
      frame = new Group();
      frame.matrixAutoUpdate = false;
      frame.matrix.copy(parent.matrixWorld);
      frame.visible = parent.visible;
      frames.set(parent, frame);
      box.add(frame);
    }
    if (object instanceof Mesh && section?.cab && section.van) {
      const tail = object.clone(false);
      tail.geometry = section.van;
      object.geometry = section.cab;
      frame.add(tail);
    } else frame.add(object);
  }
  const hitch = new Vector3(0, fifthWheelHeight, z), euler = new Euler();
  const inverse = new Quaternion(), offset = new Vector3(), shift = new Vector3();
  const parked = { value: false };
  return {
    matrix: box.matrix,
    parked,
    update(angles: readonly number[] | undefined, bodyOrigin: number, deck?: readonly number[], cab?: Group) {
      shift.set(0, bodyOrigin, 0);
      if (deck && cab) {
        // The parked pose is absolute, independent of the interpolated cab.
        // Both metre-scale models render one origin height below each rigid
        // body. Undo that offset before rotating, then restore it in cab space.
        parked.value = true;
        inverse.copy(cab.quaternion).invert();
        box.quaternion.fromArray(deck, 3).normalize().premultiply(inverse);
        offset.fromArray(deck).sub(cab.position).applyQuaternion(inverse);
        box.position.copy(shift).applyQuaternion(box.quaternion).negate().add(shift).add(offset);
      } else {
        parked.value = false;
        if (semiAngles(angles)) {
          const [yaw, pitch, roll] = angles;
          box.quaternion.setFromEuler(euler.set(pitch * MathUtils.DEG2RAD, yaw * MathUtils.DEG2RAD,
            roll * MathUtils.DEG2RAD, "YXZ"));
        } else box.quaternion.identity();
        box.position.copy(hitch).applyQuaternion(box.quaternion).negate().add(hitch);
        offset.copy(shift).applyQuaternion(box.quaternion).add(box.position).sub(shift);
      }
      box.updateMatrix();
      bogie.position.copy(box.position);
      bogie.quaternion.copy(box.quaternion);
      inverse.copy(box.quaternion).invert();
    },
    // Recover each trailer wheel in its own rigid body's frame. At full
    // lock both tires can be on the same side of the tractor centreline.
    unbend(point: Vector3, wheel: string) {
      if (/^r[lr][234]$/i.test(wheel)) point.sub(offset).applyQuaternion(inverse);
    },
  };
}
