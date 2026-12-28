import { Float32BufferAttribute, MathUtils, SkinnedMesh, Vector3, type BufferGeometry, type Object3D } from "three";
import { browProfile, type BrowAdjustments } from "./browShape";
import { prepareBrowFit } from "./browFit";
import { driverEyeFit } from "./driverFaceRig";
import { acquireSharedFaceGeometry } from "./sharedFaceGeometry";

type Fit = ReturnType<typeof driverEyeFit>;
type Shape = "round" | "hooded";
type Channels = { left?: number; right?: number; both?: number; squintLeft?: number; squintRight?: number; wideLeft?: number; wideRight?: number };

function lidGeometry(source: BufferGeometry, fit: Fit, channels: Channels, shape: Shape, native: boolean, lash: boolean) {
  const geometry = source.clone();
  const positions = source.getAttribute("position");
  const strandUv = lash && !native && source.getAttribute("uv");
  geometry.morphTargetsRelative = true;
  // Skin and lashes use each rig's own path to full closure. Concentrate Round
  // above the pupil and Hooded farther along the upper lid, retaining both corners.
  const neutral = new Vector3(), correction = new Vector3(), base = new Vector3();
  for (const kind of ["position", "normal", "color"] as const) {
    const original = source.morphAttributes[kind];
    if (kind !== "position" && !original?.length) continue;
    const targets = geometry.morphAttributes[kind] ??= [];
    const rest = new Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
    rest.name = "creator-eyelid-fit";
    for (let i = 0; i < positions.count; i++) {
      if (strandUv && strandUv.getX(i) >= .8) continue;
      base.fromBufferAttribute(positions, i);
      const left = base.x > 0;
      const side = Math.abs(base.x) - fit.x;
      const width = 1 - MathUtils.smoothstep(Math.abs(side), .007, .022);
      const height = 1 - MathUtils.smoothstep(Math.abs(base.y - fit.y + .002), .010, .018);
      const front = MathUtils.smoothstep(base.z, fit.z - .025, fit.z - .010);
      const weight = width * height * front;
      if (!weight) continue;
      const blink = left ? channels.left : channels.right;
      const delta = blink !== undefined && original?.[blink];
      if (delta) neutral.fromBufferAttribute(delta, i);
      else if (kind === "position" && !native) {
        // Unanimated portraits have no blink targets. Use the villager rig's
        // closure line from addVillagerFaceShapes with the same lid/lash mask.
        const close = (1 - MathUtils.smoothstep(Math.abs(side), .011, .027))
          * (1 - MathUtils.smoothstep(Math.abs(base.y - fit.y + .003), .012, .024))
          * MathUtils.smoothstep(base.z, fit.z - .024, fit.z - .005)
          * (lash ? 1 - MathUtils.smoothstep(Math.abs(base.y - fit.y + .006), .011, .021) : 1);
        neutral.set(0, (fit.y - .005 + .07 * side - base.y) * close, 0);
      } else continue;
      const gain = shape === "round" ? (native ? .36 : .25) : -(native ? .30 : .26) * (.80 + .20 * MathUtils.smoothstep(side, -.012, .006));
      correction.copy(neutral).multiplyScalar(-weight * gain);
      rest.setXYZ(i, correction.x, correction.y, correction.z);
      for (const index of [blink, channels.both, left ? channels.squintLeft : channels.squintRight,
        left ? channels.wideLeft : channels.wideRight]) {
        if (index === undefined || !original?.[index]) continue;
        neutral.fromBufferAttribute(original[index], i).sub(correction);
        targets[index].setXYZ(i, neutral.x, neutral.y, neutral.z);
      }
    }
    targets.push(rest);
  }
  return geometry;
}

/** Switch immutable fitted geometry on shape edits; every actor keeps its
 * current animation weights, texture maps and geometry lease independently. */
export function prepareActorEyeShape(root: Object3D, female: boolean, dorian = false) {
  const fit = driverEyeFit(root, female);
  const parts: { mesh: SkinnedMesh; source: BufferGeometry; native: boolean; lash: boolean; channels: Channels; count: number; release?: () => void }[] = [];
  root.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || Array.isArray(mesh.material)) return;
    const name = mesh.material.name;
    if (!["Rook_SkinFace", "Rook_Lashes", "MAT_SkinFace", "MAT_LashBrow"].includes(name)) return;
    const dict = mesh.morphTargetDictionary ?? {};
    const native = name.startsWith("Rook_");
    const channels: Channels = native
      ? { left: dict.eyeBlinkLeft, right: dict.eyeBlinkRight, squintLeft: dict.eyeSquintLeft, squintRight: dict.eyeSquintRight, wideLeft: dict.eyeWideLeft, wideRight: dict.eyeWideRight }
      : { left: dict.blinkLeft, right: dict.blinkRight, both: dict.blink };
    if (native && (channels.left === undefined || channels.right === undefined)) return;
    const source = mesh.geometry;
    const count = source.morphAttributes.position?.length ?? 0;
    if (!source.getAttribute("position") || (count && !source.morphTargetsRelative)) return;
    parts.push({ mesh, source, native, lash: name === "Rook_Lashes" || name === "MAT_LashBrow", channels, count });
  });
  // A lid edit replaces both the forehead and the shared lash/brow mesh.
  // Fit against the selected eyelids, including portraits without blink targets.
  let brows = prepareBrowFit(root, dorian);
  let current: Shape | undefined;
  let browKey = JSON.stringify(browProfile());
  function apply(value?: string, style?: string, adjustments?: BrowAdjustments) {
    const shape = value === "round" || value === "hooded" ? value : undefined;
    const profile = browProfile(style, adjustments);
    const key = JSON.stringify(profile);
    if (shape === current && key === browKey) return;
    brows?.dispose();
    // A brow-only adjustment leaves the fitted lids and live animation intact.
    if (shape !== current) for (const part of parts) {
      const { mesh, source, native, lash, channels, count } = part;
      const old = part.release;
      if (shape) {
        const variant = JSON.stringify(["eye-shape", shape, native, lash, fit.x, fit.y, fit.z, channels]);
        const lease = acquireSharedFaceGeometry(source, variant, () => lidGeometry(source, fit, channels, shape, native, lash));
        mesh.geometry = lease.geometry;
        (mesh.morphTargetInfluences ??= Array(count).fill(0))[count] = 1;
        part.release = lease.release;
      } else {
        mesh.geometry = source;
        if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.length = count;
        part.release = undefined;
      }
      old?.();
    }
    current = shape;
    browKey = key;
    brows = prepareBrowFit(root, dorian, profile);
  }
  function dispose() {
    brows?.dispose();
    for (const { mesh, source, count, release } of parts) {
      if (!release) continue;
      mesh.geometry = source;
      if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.length = count;
      release();
    }
  }
  return { apply, browMaterial: brows?.material, dispose };
}
