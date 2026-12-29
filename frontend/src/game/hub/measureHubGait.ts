import { Vector3, type Object3D } from "three";
import { fitMotion, fitUprightWalk, fitVesperWalk, vesperWalkStride } from "./fitMotion";
import { walkSource } from "./walkSource";
import { DEFAULT_GAIT_RIG, gaitWrists, type GaitFootRig, type GaitRig } from "./hubGait";

export function measureHubGait(root: Object3D): GaitRig {
  root.updateWorldMatrix(true, true);
  const feet = { ...DEFAULT_GAIT_RIG.feet };
  let complete = true;
  for (const side of ["l", "r"] as const) {
    const joints = ["thigh", "calf", "foot", "ball"].map(name => root.getObjectByName(`${name}_${side}`));
    if (joints.some(joint => !joint)) { complete = false; continue; }
    const [hip, knee, ankle, toe] = joints.map(joint => root.worldToLocal(joint!.getWorldPosition(new Vector3())));
    const length = hip.distanceTo(knee) + knee.distanceTo(ankle);
    if (!(length > 0 && Number.isFinite(length))) { complete = false; continue; }
    feet[side] = { hip: hip.toArray(), ankle: ankle.toArray(), length,
      toe: toe.sub(ankle).toArray(), heel: [0, -Math.max(.05, ankle.y + root.position.y), -.07 * length / .81],
    } satisfies GaitFootRig;
  }
  const rig: GaitRig = { scale: (feet.l.length + feet.r.length) / 1.62, feet, skirtRoom: root.userData.skirtHandRoom };
  const name = root.userData.animationRigName;
  if (complete && (name === "Dorian" || name === "Vesper")) {
    // Fit once at the review speed. Gameplay advances the normalized keys
    // by resolved ground travel, so the clip cannot move the actor.
    rig.runner = name;
    const speed = 1.05;
    const upright = fitUprightWalk(fitMotion(walkSource, rig, {
      loop: true, speed, maxStride: name === "Vesper" ? vesperWalkStride(rig) : undefined,
    }));
    const walk = name === "Vesper"
      ? fitVesperWalk(upright, root.getObjectByName("wardrobe-pants-04")?.visible ? "pants-04" : undefined)
      : upright;
    rig.walk = {
      distance: speed * walk.duration,
      keys: walk.keys.map(([phase, pose]) => [phase, { ...pose, wrists: gaitWrists(phase) }]),
    };
  }
  return rig;
}
