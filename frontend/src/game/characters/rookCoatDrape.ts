import { Bone, MathUtils, Matrix4, Object3D, Skeleton, SkinnedMesh, Vector3 } from "three";

const { smoothstep } = MathUtils;
// The two front edges part independently. The middle panels follow the outside
// of the thigh and the back seam needs room for either heel. Distances in metres.
const panels = [
  // Chain, forward pitch, back pitch, knee, stride, opening, rear, side step
  ["01_FR", .3914, 0, .45, 1, .204, 0, .98],
  ["02_FR", .38, 0, .93, .8, .092, 0, 1],
  ["01_MID", .39, .12, 1, .7, .047, .009, 1],
  ["02_MID", 0, .74, 1, .5, .01, .03, .88],
  ["01_Back", 0, 1.03, .64, .22, 0, .022, .42],
  ["02_Back", 0, 1.03, .16, .04, 0, .003, .02],
] as const;

function leg(bones: Map<string, Bone>, rig: Skeleton, side: "l" | "r") {
  const thigh = bones.get("thigh_" + side), calf = bones.get("calf_" + side), foot = bones.get("foot_" + side);
  if (!thigh || !calf || !foot) return;
  const rest = (bone: Bone) => new Vector3().setFromMatrixPosition(rig.boneInverses[rig.bones.indexOf(bone)].clone().invert());
  const hip = rest(thigh), knee = rest(calf), ankle = rest(foot);
  const pitch = (p: Vector3) => Math.atan2(p.z - hip.z, hip.y - p.y);
  const kneeRest = pitch(knee), ankleRest = pitch(ankle);
  return {
    hip, knee, ankle, sign: side === "l" ? 1 : -1, forward: 0, back: 0, lift: 0,
    sample(inverse: Matrix4) {
      hip.setFromMatrixPosition(thigh.matrixWorld).applyMatrix4(inverse);
      knee.setFromMatrixPosition(calf.matrixWorld).applyMatrix4(inverse);
      ankle.setFromMatrixPosition(foot.matrixWorld).applyMatrix4(inverse);
      // Rook's neutral shins slope slightly back.
      this.forward = Math.max(0, pitch(knee) - kneeRest, pitch(ankle) - ankleRest);
      this.back = Math.min(0, pitch(knee) - kneeRest, pitch(ankle) - ankleRest);
      this.lift = smoothstep(ankle.y, .29, .47) * (1 - smoothstep(ankle.z, .075, .21));
    },
  };
}

/** Give the native Dorian coat its own palette. Other garments and animation
 * consumers keep the original bones. Both full outfits and the picker use this. */
export function prepareRookCoatDrape(root: Object3D) {
  const mesh = root.children.find((child): child is SkinnedMesh =>
    child instanceof SkinnedMesh && child.visible && child.userData.clothingPiece === "coat" &&
    /^dorian-original-0[1345]$/.test(child.userData.originalOutfitId));
  if (!mesh) return;
  const source = mesh.skeleton;
  const bones = new Map(source.bones.map(b => [b.name, b]));
  const pelvis = bones.get("pelvis"), left = leg(bones, source, "l"), right = leg(bones, source, "r");
  if (!pelvis || !left || !right) return;
  const pelvisBind = source.boneInverses[source.bones.indexOf(pelvis)];
  const palette = [...source.bones];
  const chains = source.bones.flatMap((bone, index) => {
    const match = /^coat_(0[12]_(?:FR|MID|Back))_([LR])_0([1-7])$/.exec(bone.name);
    if (!match) return [];
    const panel = panels.find(p => p[0] === match[1]);
    if (!panel) return [];
    const proxy = new Bone();
    proxy.name = bone.name;
    palette[index] = proxy;
    const rest = source.boneInverses[index].clone().invert();
    const [near, far] = match[2] === "L" ? [left, right] : [right, left];
    return [{ proxy, rest, panel, near, far, level: Number(match[3]) }];
  });
  if (chains.length !== 2 * 7 * panels.length || new Set(chains.map(c => c.proxy.name)).size !== chains.length) return;
  const fitted = new Skeleton(palette, source.boneInverses.slice());
  mesh.skeleton = fitted;
  const frame = new Matrix4(), inverse = new Matrix4(), delta = new Matrix4();
  // The actor's armature precedes this child in scene traversal. Sample after
  // animation and IK, before either CPU vertex queries or GPU palette upload.
  const driver = new Object3D();
  driver.name = "Rook coat drape";
  driver.updateMatrix = () => {
    frame.multiplyMatrices(pelvis.matrixWorld, pelvisBind);
    inverse.copy(frame).invert();
    left.sample(inverse);
    right.sample(inverse);
    for (const { proxy, rest, panel, near, far, level } of chains) {
      const [name, advance, trail, kneeGain, stride, opening, rear, stepGain] = panel;
      const { sign, hip, knee, ankle, forward } = near;
      const back = Math.min(near.back, far.back * (name === "02_Back" ? 1 : .35));
      const flare = smoothstep(forward, .03, 1.35);
      const gain = level === 1 ? .3 : 1;
      const angle = -(forward * advance + back * trail) * gain;
      const spread = Math.max(0, sign * ankle.x - Math.max(.15, sign * knee.x));
      // The lifting foot can cross behind the opposite heel as the driver
      // pivots over the sill. Give both low panels room through that sweep.
      const lift = name === "02_Back" ? Math.max(near.lift, far.lift) : near.lift;
      const heel = .105 * lift * smoothstep(level, 3, 5);
      const step = (spread + heel + .088 * smoothstep(sign * ankle.x, .17, .37)) * stepGain * smoothstep(level, 1, 4);
      const swing = Math.max(0, sign * knee.x - .135) * kneeGain + (.044 * forward - .025 * back) * stride;
      const open = opening * flare + rear * smoothstep(-back, .02, .9);
      const dx = sign * (swing * gain + open * (level === 1 ? .70 : 1) + step);
      const dz = name.endsWith("_FR") ? .064 * flare + heel * .45 : name === "01_MID" ? 0
        : -heel * .82 - .035 * smoothstep(-back, .02, .9) - .052 * smoothstep(-back, 0, .21) * smoothstep(level, 3, 6);
      // Rotate around the hip in the pelvis bind frame, independent of world yaw.
      const c = Math.cos(angle), s = Math.sin(angle);
      delta.makeRotationX(angle).setPosition(dx, hip.y * (1 - c) + hip.z * s, dz + hip.z * (1 - c) - hip.y * s);
      proxy.matrixWorld.multiplyMatrices(frame, delta).multiply(rest);
    }
  };
  root.add(driver);
  driver.updateMatrix();
  return () => {
    if (mesh.skeleton !== fitted) return;
    root.remove(driver);
    mesh.skeleton = source;
    fitted.dispose();
  };
}
