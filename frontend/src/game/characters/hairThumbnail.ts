import { Mesh, Vector3, type Object3D } from "three";

import { framePortraitMeshes } from "./portraitRendering";

const viewOffset = {
  front: [.94, .07, 1.35], side: [.94, .07, .48],
  profile: [-.94, .055, -.15], back: [.94, .07, -.72],
} as const;
export type HairThumbnailView = keyof typeof viewOffset;

/** The face and complete cut set the crop; the plain reference wearer never widens it. */
export function frameHairThumbnail(root: Object3D, parts: Object3D[], view: HairThumbnailView) {
  const framed = new Set<Mesh>();
  const face = root.getObjectByName("HEAD_FACE4") ?? root.getObjectByName("HEAD_WARRIOR");
  for (const part of face ? [...parts, face] : parts) part.traverseVisible(node => {
    if (node instanceof Mesh) framed.add(node);
  });
  const direction = new Vector3(...viewOffset[view]);
  const camera = framePortraitMeshes(root, direction, node => framed.has(node), { isolate: false });
  if (root.getObjectByName("HEAD_WARRIOR")) {
    // His authored face includes a long neck cut for the coat. Keep the crop
    // above that cut while retaining the same crown clearance.
    const inset = camera.top * .12;
    camera.left += inset; camera.right -= inset;
    camera.bottom += inset; camera.top -= inset;
    camera.position.addScaledVector(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion), inset);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  return camera;
}
