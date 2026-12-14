import { SkinnedMesh, type Object3D } from "three";

// Animation generation only needs rig anchors and morph channels. Keep these
// queries independent of appearance materials, texture loading and build flags.
export type RookFaceFit = { x: number; y: number; z: number; radius: number; lip: number };
export const FACE_SHAPES = ["smile", "brow", "blink", "blinkLeft", "blinkRight"] as const;
export const VESPER_SOFT_CONTOUR = "vesper-soft-contour";
export const VESPER_DEFINED_CONTOUR = "vesper-defined-contour";
export const ROOK_FACE_LOOKS = ["rook-soft-contour", "rook-defined-contour"] as const;
export const FACE_LOOKS = [VESPER_SOFT_CONTOUR, VESPER_DEFINED_CONTOUR, ...ROOK_FACE_LOOKS] as const;
type FaceShape = typeof FACE_SHAPES[number] | typeof FACE_LOOKS[number];

export const VILLAGER_EYES = {
  female: { x: .0275, y: 1.5583, z: .0895, radius: .006, lip: 1.501 },
  male: { x: .0282, y: 1.7219, z: .1105, radius: .0066, lip: 1.648 },
};
export const faceMesh = (root: Object3D) => root.getObjectByName("HEAD_FACE4") ?? root.getObjectByName("HEAD_WARRIOR");

export function rookDorianRoot(root: Object3D): Object3D | undefined {
  let found: Object3D | undefined;
  root.traverse(part => { if (part.userData.avenskyRig === "rook-dorian-v1") found ??= part; });
  return found;
}

export function driverEyeFit(root: Object3D, female = !root.name.endsWith("-male")): RookFaceFit {
  return root.userData.rookFaceFit ?? VILLAGER_EYES[female ? "female" : "male"];
}

const nativeChannels: Partial<Record<FaceShape, string[]>> = {
  blink: ["eyeBlinkLeft", "eyeBlinkRight"], blinkLeft: ["eyeBlinkLeft"], blinkRight: ["eyeBlinkRight"],
  smile: ["mouthSmileLeft", "mouthSmileRight"], brow: ["browInnerUp", "browOuterUpLeft", "browOuterUpRight"],
};

export function driverFaceTargets(root: Object3D, shape: FaceShape) {
  const targets: { mesh: SkinnedMesh; index: number }[] = [];
  const native = rookDorianRoot(root);
  const channels = native ? nativeChannels[shape] ?? (ROOK_FACE_LOOKS.some(look => look === shape) ? [shape] : []) : [shape];
  (native ?? faceMesh(root))?.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    for (const channel of channels) {
      const index = mesh.morphTargetDictionary?.[channel];
      if (index !== undefined && mesh.morphTargetInfluences) targets.push({ mesh, index });
    }
  });
  return targets;
}
