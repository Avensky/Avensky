import { Bone, MathUtils, Quaternion, SkinnedMesh, type Object3D } from "three";

// Fitted poses use fork twist from -30 to +30 degrees, rather than road yaw.
export function bindElectraRider(root: Object3D) {
  const frames: unknown = root.getObjectByName("Motion")?.userData.steer;
  const bones: Bone[] = [];
  root.traverse(object => {
    if (object instanceof Bone) {
      const index = object.userData.deltaIndex;
      if (Number.isInteger(index) && index >= 0) bones[index] = object;
    }
    if (object instanceof SkinnedMesh) object.frustumCulled = false;
  });
  if (!bones.length || Array.from(bones).some(bone => !bone) || !Array.isArray(frames) ||
      frames.length !== 201 || !frames.every(row => Array.isArray(row) && row.length === bones.length * 7))
    throw Error("The fitted Electra rider is missing its steering poses.");
  const other = new Quaternion();
  let previous = NaN;
  const apply = (degrees: number) => {
    if (!Number.isFinite(degrees)) return;
    const frame = MathUtils.clamp((degrees + 30) / 60, 0, 1) * (frames.length - 1);
    if (frame === previous) return;
    previous = frame;
    const i = Math.min(Math.floor(frame), frames.length - 2);
    const a = frames[i], b = frames[i + 1], mix = frame - i;
    for (let k = 0; k < bones.length; k++) {
      const bone = bones[k], j = k * 7;
      bone.position.set(MathUtils.lerp(a[j], b[j], mix), MathUtils.lerp(a[j+1], b[j+1], mix), MathUtils.lerp(a[j+2], b[j+2], mix));
      bone.quaternion.fromArray(a, j+3).normalize().slerp(other.fromArray(b, j+3).normalize(), mix);
    }
  };
  apply(0);
  return apply;
}
