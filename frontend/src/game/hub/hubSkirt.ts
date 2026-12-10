import { BufferAttribute, MathUtils, Matrix4, SkinnedMesh, Vector3, type Object3D } from "three";

// Vesper's stock skirt and petticoat have different topology. Their original
// shin weights pull adjacent folds in opposite directions on a long step.
// Fit in the shared bind space (metres), preserving both hems and the waist.
function fitLayer(mesh: SkinnedMesh, pelvis: number, inner: boolean) {
  const source = mesh.geometry;
  const geometry = source.clone();
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const front = new BufferAttribute(new Float32Array(position.count * 3), 3);
  const back = new BufferAttribute(new Float32Array(position.count * 3), 3);
  const gather = new BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y >= .97) continue;
    const x = position.getX(i), z = position.getZ(i) - .022;
    const radius = Math.hypot(x, z);
    if (radius < .001) continue;
    const face = z / radius;
    // Keep the gathered lining inside the shell, with room for both shins.
    // The outer silhouette only needs adjusting in the deepest pleats.
    const lower = 1 - MathUtils.smoothstep(y, .19, .47);
    const r = inner ? .239 + .045 * lower + .030 * MathUtils.smoothstep(radius, .04, .34)
      : radius + Math.max(0, .289 + .042 * lower - radius) * (1 - MathUtils.smoothstep(y, .46, .65));
    position.setXYZ(i, x * r / radius, y, .022 + z * r / radius);
    skinIndex.setXYZW(i, pelvis, 0, 0, 0);
    skinWeight.setXYZW(i, 1, 0, 0, 0);
    // A common, linear lift below the waist keeps the ruffle below the
    // outer hem even when the running knee and trailing heel are both high.
    const hem = MathUtils.clamp((.96 - y) / .69, 0, 1);
    const knee = 1 - MathUtils.smoothstep(y, .63, .96);
    const forward = MathUtils.smoothstep(face, -.5, .64) * knee;
    const rear = MathUtils.smoothstep(-face, -.5, .64) * (1 - MathUtils.smoothstep(y, .35, .91));
    front.setXYZ(i, 0, .62 * hem * forward, forward * (1 - .05 * hem));
    back.setXYZ(i, 0, .35 * hem * rear, -rear);
    gather.setXYZ(i, 0, (.12 * forward + .07 * rear + .036) * hem,
      .085 * forward - .025 * rear);
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [front, back, gather];
  const original = mesh.morphTargetInfluences;
  return {
    apply(weights: number[]) {
      mesh.geometry = geometry;
      mesh.morphTargetInfluences = weights;
    },
    reset() {
      mesh.geometry = source;
      mesh.morphTargetInfluences = original;
    },
    dispose() { geometry.dispose(); },
  };
}

/** Only the two bundled meshes use this fit. Leave optional wardrobe pieces,
 * hidden layers, other rigs and seated animation under their own controllers.
 */
export function createHubSkirt(root: Object3D) {
  if (root.userData.animationRigName !== "Vesper") return;
  const outer = root.getObjectByName("CLOTH_BOTTOM_SKIRT");
  const inner = root.getObjectByName("CLOTH_UNDER_UNDERSKIRT");
  if (!(outer instanceof SkinnedMesh) || !(inner instanceof SkinnedMesh) || !outer.visible || !inner.visible ||
      outer.skeleton !== inner.skeleton || outer.morphTargetInfluences || inner.morphTargetInfluences) return;
  const { bones, boneInverses } = outer.skeleton;
  const pelvis = bones.findIndex(b => b.name === "pelvis");
  const [leftKnee, rightKnee, leftAnkle, rightAnkle] = ["calf_l", "calf_r", "foot_l", "foot_r"].map(name => bones.find(b => b.name === name));
  if (pelvis < 0 || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) return;
  const layers = [fitLayer(outer, pelvis, false), fitLayer(inner, pelvis, true)];
  const bind = boneInverses[pelvis].clone().invert();
  const relative = new Matrix4(), point = new Vector3();
  const forward = (joint: Object3D) => point.setFromMatrixPosition(joint.matrixWorld).applyMatrix4(relative).z;
  const weights = [0, 0, 0];
  let active = false;
  function reset() {
    if (!active) return;
    for (const layer of layers) layer.reset();
    weights.fill(0);
    active = false;
  }
  return {
    update(run: number, dt?: number) {
      if (!active) {
        for (const layer of layers) layer.apply(weights);
        active = true;
      }
      // Express the posed legs in the pelvis bind frame. Actor travel,
      // heading and the height of the floor cannot stretch the cloth.
      relative.copy(bones[pelvis].matrixWorld).invert().premultiply(bind);
      const knee = Math.max(forward(leftKnee), forward(rightKnee));
      const left = forward(leftAnkle), right = forward(rightAnkle);
      const front = Math.max(knee - .113, Math.max(left, right) - .09);
      const rear = -Math.min(left, right) - .063;
      // Give the step immediate clearance and let the fabric settle behind
      // it. Scrubbed previews omit dt so a seek never depends on prior poses.
      const retain = dt === undefined ? 0 : Math.exp(-7 * dt);
      weights[0] = Math.min(.45, Math.max(front, weights[0] * retain));
      weights[1] = Math.min(.46, Math.max(rear, weights[1] * retain));
      weights[2] = run;
    },
    reset,
    dispose() {
      reset();
      for (const layer of layers) layer.dispose();
    },
  };
}
