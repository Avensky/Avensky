import { BufferGeometry, Float32BufferAttribute, MathUtils, SkinnedMesh, type Object3D } from "three";
import { ROOK_FACE_LOOKS, rookDorianRoot } from "./driverFaceRig";
import { acquireSharedFaceGeometry } from "./sharedFaceGeometry";

const restLids = "rook-neutral-eyelids";
const restOpening = .8;
const band = (distance: number, inner: number, outer: number) => 1 - MathUtils.smoothstep(distance, inner, outer);

/** Append identity contours without replacing the artist's expression channels. */
export function addRookFaceShapes(root: Object3D) {
  const releases: (() => void)[] = [];
  rookDorianRoot(root)?.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || Array.isArray(mesh.material)) return;
    const face = mesh.material.name === "Rook_SkinFace";
    if (!face && mesh.material.name !== "Rook_Lashes") return;
    const source = mesh.geometry;
    const positions = source.getAttribute("position");
    if (!positions || mesh.morphTargetDictionary?.[restLids] !== undefined || ROOK_FACE_LOOKS.some(id => mesh.morphTargetDictionary?.[id] !== undefined)
      || (source.morphAttributes.position?.length && !source.morphTargetsRelative)) return;
    const weights = [...(mesh.morphTargetInfluences ?? [])];
    // glTF names targets on the mesh, while the BufferAttributes can be unnamed.
    const dictionary = mesh.morphTargetDictionary && { ...mesh.morphTargetDictionary };
    const channelCount = source.morphAttributes.position?.length ?? 0;
    const lids = ["Left", "Right"].map(side => ({
      wide: dictionary?.[`eyeWide${side}`],
      blink: dictionary?.[`eyeBlink${side}`],
      squint: dictionary?.[`eyeSquint${side}`],
    }));
    const canOpen = lids.every(({ wide, blink }) => wide !== undefined && blink !== undefined
      && source.morphAttributes.position?.[wide] && source.morphAttributes.position[blink]);
    if (!face && !canOpen) return;
    const variant = `rook-${face ? "contours" : "lashes"}-${JSON.stringify(lids)}`;
    const lease = acquireSharedFaceGeometry(source, variant, () => {
      const geometry = face ? makeFaceContours(source) : source.clone();
      if (canOpen) appendNeutralEyelids(geometry, lids);
      return geometry;
    });
    mesh.geometry = lease.geometry;
    mesh.updateMorphTargets();
    mesh.morphTargetDictionary = {
      ...(dictionary ?? mesh.morphTargetDictionary),
      ...(face && Object.fromEntries(ROOK_FACE_LOOKS.map((id, index) => [id, channelCount + index]))),
      ...(canOpen && { [restLids]: lease.geometry.morphAttributes.position!.length - 1 }),
    };
    // updateMorphTargets allocates actor-owned weights. Retain any authored
    // expression already active when this model was prepared.
    weights.forEach((weight, index) => { mesh.morphTargetInfluences![index] = weight; });
    if (canOpen) mesh.morphTargetInfluences![mesh.morphTargetDictionary[restLids]] = 1;
    releases.push(lease.release);
  });
  return () => { for (const release of releases) release(); };
}

function makeFaceContours(source: BufferGeometry) {
  const positions = source.getAttribute("position");
  const soft = new Float32Array(positions.count * 3);
  const defined = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const side = Math.abs(x), sign = Math.sign(x), offset = i * 3;
    // Native Rook bind-space meters. The upper head, eye sockets, lips,
    // ears and neck are untouched, keeping eyes, hair and teeth seated.
    const front = MathUtils.smoothstep(z, .045, .092);
    const mouth = 1 - band(Math.abs(y - 1.608), .012, .022) * band(side, .027, .039);
    const jaw = band(Math.abs(y - 1.590), .004, .034) * band(Math.abs(side - .043), .006, .033) * front * mouth;
    const cheek = band(Math.abs(y - 1.629), .004, .033) * band(Math.abs(side - .046), .006, .033)
      * (1 - MathUtils.smoothstep(y, 1.645, 1.657)) * front * mouth;
    const nose = band(Math.abs(y - 1.634), .005, .018) * band(side, .006, .020) * MathUtils.smoothstep(z, .128, .148) * mouth;
    const chin = band(Math.abs(y - 1.575), .005, .020) * band(side, .012, .032) * MathUtils.smoothstep(z, .090, .120);
    soft[offset] = sign * (.0028 * cheek - .0020 * jaw) - .08 * x * nose;
    soft[offset + 1] = .0006 * cheek + .0010 * chin;
    soft[offset + 2] = .0015 * cheek - .0022 * nose - .0008 * chin;
    defined[offset] = sign * (-.0018 * cheek + .0035 * jaw + .0012 * chin) + .05 * x * nose;
    defined[offset + 1] = .0010 * cheek - .0017 * chin;
    defined[offset + 2] = -.0006 * cheek + .0013 * nose + .0018 * chin;
  }
  return appendContours(source, [soft, defined]);
}

type LidChannels = { wide?: number; blink?: number; squint?: number };

/** Use the artist's matching head and lash shapes. Bind coordinates stay intact
 * for eyeliner, iris pigment and skinning. Each eye retains its own closed,
 * narrowed and fully wide endpoint when animated from the new neutral. */
function appendNeutralEyelids(geometry: BufferGeometry, lids: LidChannels[]) {
  for (const kind of ["position", "normal", "color"] as const) {
    const targets = geometry.morphAttributes[kind];
    if (!targets?.length) continue;
    const count = targets[0].count;
    const rest = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    rest.name = restLids;
    for (const { wide, blink, squint } of lids) {
      const opening = targets[wide!];
      if (!opening) continue;
      for (const index of [blink, squint, wide]) {
        if (index === undefined || !targets[index]) continue;
        const original = targets[index];
        const adjusted = new Float32BufferAttribute(new Float32Array(count * 3), 3);
        adjusted.name = original.name;
        for (let i = 0; i < count; i++) {
          adjusted.setXYZ(i, original.getX(i) - restOpening * opening.getX(i),
            original.getY(i) - restOpening * opening.getY(i), original.getZ(i) - restOpening * opening.getZ(i));
        }
        targets[index] = adjusted;
      }
      for (let i = 0; i < count; i++) {
        rest.setXYZ(i, rest.getX(i) + restOpening * opening.getX(i),
          rest.getY(i) + restOpening * opening.getY(i), rest.getZ(i) + restOpening * opening.getZ(i));
      }
    }
    targets.push(rest);
  }
}

function appendContours(source: BufferGeometry, offsets: Float32Array[]) {
  const geometry = source.clone();
  geometry.morphTargetsRelative = true;
  const position = source.getAttribute("position");
  const prior = geometry.morphAttributes.position ?? [];
  const named = (values: Float32Array, index: number) => {
    const attribute = new Float32BufferAttribute(values, 3);
    attribute.name = ROOK_FACE_LOOKS[index];
    return attribute;
  };
  geometry.morphAttributes.position = [...prior, ...offsets.map(named)];
  // Derive normal *changes* from the same topology, retaining the artist's
  // smooth base normals and all 45 authored blink/smile/jaw normal targets.
  if (source.getAttribute("normal")) {
    const working = new BufferGeometry();
    working.setAttribute("position", position.clone());
    working.setIndex(source.index);
    working.computeVertexNormals();
    const baseline = working.getAttribute("normal").clone();
    const normalOffsets = offsets.map((values, index) => {
      const moved = position.clone();
      for (let i = 0; i < position.count; i++) {
        moved.setXYZ(i, position.getX(i) + values[i * 3], position.getY(i) + values[i * 3 + 1], position.getZ(i) + values[i * 3 + 2]);
      }
      working.setAttribute("position", moved);
      working.computeVertexNormals();
      const normal = working.getAttribute("normal");
      const changes = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) {
        changes[i * 3] = normal.getX(i) - baseline.getX(i);
        changes[i * 3 + 1] = normal.getY(i) - baseline.getY(i);
        changes[i * 3 + 2] = normal.getZ(i) - baseline.getZ(i);
      }
      return named(changes, index);
    });
    geometry.morphAttributes.normal = [...(geometry.morphAttributes.normal ?? prior.map(() => new Float32BufferAttribute(new Float32Array(position.count * 3), 3))), ...normalOffsets];
    working.dispose();
  }
  if (source.morphAttributes.color) {
    geometry.morphAttributes.color = [...geometry.morphAttributes.color!, ...offsets.map((_, index) => named(new Float32Array(position.count * 3), index))];
  }
  return geometry;
}
