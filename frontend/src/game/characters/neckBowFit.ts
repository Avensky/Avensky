import { MathUtils, SkinnedMesh, type BufferGeometry, type Object3D } from "three";
import { warpWardrobeGeometry } from "./warpWardrobeGeometry";

// Numbered bow ties are already skinned at the neck. Only the Village ribbon
// was exported at the right hip and needs a new attachment in bind space.
const hipToNeck = warpWardrobeGeometry((x, y, z, target) => {
  const drop = 1.102 - y;
  return target.set(
    .72 * (x - .091 - .34 * drop),
    1.417 - .72 * drop,
    .034 + .46 * drop + .49 * (z - .108 - .32 * drop),
  );
});

export function prepareVillageNeckBows(root: Object3D) {
  const owned: { mesh: SkinnedMesh; source: BufferGeometry; fitted: BufferGeometry }[] = [];
  root.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || !mesh.name.startsWith("ACC_BOW")) return;
    const spine = mesh.skeleton.bones.findIndex(bone => bone.name === "spine_04");
    const neck = mesh.skeleton.bones.findIndex(bone => bone.name === "neck_01");
    if (spine < 0 || neck < 0) return;
    const source = mesh.geometry;
    const fitted = hipToNeck(source);
    if (!fitted) return;
    const position = fitted.getAttribute("position");
    const joints = fitted.getAttribute("skinIndex"), weights = fitted.getAttribute("skinWeight");
    for (let i = 0; i < position.count; i++) {
      const knot = .65 * MathUtils.smoothstep(position.getY(i), 1.356, 1.42);
      joints.setXYZW(i, spine, neck, 0, 0);
      weights.setXYZW(i, 1 - knot, knot, 0, 0);
    }
    mesh.geometry = fitted;
    owned.push({ mesh, source, fitted });
  });
  return () => {
    for (const { mesh, source, fitted } of owned) {
      mesh.geometry = source;
      fitted.dispose();
    }
  };
}
