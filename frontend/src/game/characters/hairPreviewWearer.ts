import { MeshStandardMaterial, SkinnedMesh, Vector3, type Object3D } from "three";
import { clothingPieceFor } from "./clothingPieces";
import { getWardrobeActorBody, isWardrobeBodyDonor } from "./wardrobeBody";

/** A plain reference top for thumbnail captures only. It never becomes a saved garment. */
function referenceShirt(body: SkinnedMesh) {
  const geometry = body.geometry.clone();
  const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal"), index = geometry.getIndex();
  if (!index || !normal) { geometry.dispose(); return; }
  const joint = (name: string) => {
    const i = body.skeleton.bones.findIndex(bone => bone.name === name);
    return i < 0 ? undefined : new Vector3().setFromMatrixPosition(body.skeleton.boneInverses[i].clone().invert())
      .applyMatrix4(body.bindMatrix.clone().invert());
  };
  const neck = joint("neck_01"), waist = joint("spine_02");
  const arms = (["l", "r"] as const).flatMap(side => {
    const shoulder = joint("upperarm_" + side), elbow = joint("lowerarm_" + side);
    return shoulder && elbow ? [{ shoulder, axis: elbow.sub(shoulder) }] : [];
  });
  if (!neck || !waist || arms.length !== 2) { geometry.dispose(); return; }
  const torsoWidth = Math.abs(arms[0].shoulder.x) * 1.13;
  const point = new Vector3(), offset = new Vector3();
  const covered = (vertex: number) => {
    point.fromBufferAttribute(position, vertex);
    if (point.y < waist.y - .035) return false;
    // A small crew neck leaves the throat clear and the shoulders covered.
    const collar = neck.y - .008 - Math.max(0, point.z - neck.z) * .19;
    if (point.y > collar) return false;
    if (Math.abs(point.x) <= torsoWidth) return true;
    const arm = arms[point.x > 0 ? 0 : 1];
    const along = offset.copy(point).sub(arm.shoulder).dot(arm.axis) / arm.axis.lengthSq();
    return along < .47;
  };
  const triangles: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (covered(a) && covered(b) && covered(c)) triangles.push(a, b, c);
  }
  if (!triangles.length) { geometry.dispose(); return; }
  geometry.setIndex(triangles);
  geometry.clearGroups();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    offset.fromBufferAttribute(normal, i).multiplyScalar(.008);
    point.add(offset);
    // Give the cotton a little ease, keeping it behind the hair silhouette.
    if (Math.abs(point.x) < torsoWidth && point.y < neck.y - .055) {
      point.x *= 1.035;
      if (point.z > neck.z) point.z += .008;
    }
    position.setXYZ(i, point.x, point.y, point.z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({ color: "#9da9b0", roughness: .96, metalness: 0 });
  const shirt = new SkinnedMesh(geometry, material);
  shirt.name = "hair-preview-plain-tshirt";
  shirt.bind(body.skeleton, body.bindMatrix);
  shirt.frustumCulled = false;
  return shirt;
}

/** Hide costume layers and restore clean neck/shoulder skin on the owned thumbnail rig. */
export function prepareHairPreviewWearer(root: Object3D, donor?: Object3D, showShirt = true) {
  const actorBody = getWardrobeActorBody(root);
  root.traverse(part => {
    const piece = clothingPieceFor(part);
    // The stock braid requires its own bonnet; every other accessory is noise here.
    if (piece && piece !== "hat") part.visible = false;
  });
  if (!actorBody) {
    // Rook's stock body is a multi-material group cut around his coat. Its
    // neck primitive is complete; the shoulder scraps must not enter a hair crop.
    root.getObjectByName("BODY_OUTFIT_CUT")?.traverse(part => {
      if (part instanceof SkinnedMesh && !Array.isArray(part.material)
        && part.material.name === "MAT_SkinBody") part.visible = false;
    });
    return () => {};
  }
  const source = isWardrobeBodyDonor(donor, actorBody.skeleton) ? donor : actorBody;
  const geometry = source.geometry.clone();
  const waistIndex = actorBody.skeleton.bones.findIndex(bone => bone.name === "spine_02");
  const indices = geometry.getIndex(), positions = geometry.getAttribute("position");
  if (waistIndex >= 0 && indices) {
    const hem = new Vector3().setFromMatrixPosition(actorBody.skeleton.boneInverses[waistIndex].clone().invert())
      .applyMatrix4(source.bindMatrix.clone().invert()).y - .035;
    const upper: number[] = [];
    for (let i = 0; i < indices.count; i += 3) {
      const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2);
      if (Math.min(positions.getY(a), positions.getY(b), positions.getY(c)) >= hem) upper.push(a, b, c);
    }
    geometry.setIndex(upper);
  }
  // A bust-length reference leaves lower clothing out even when a very long cut widens the crop.
  const body = new SkinnedMesh(geometry, actorBody.material);
  body.name = "hair-preview-reference-body";
  body.bind(actorBody.skeleton, source.bindMatrix);
  body.frustumCulled = false;
  actorBody.visible = false;
  root.add(body);
  const shirt = showShirt ? referenceShirt(body) : undefined;
  if (shirt) root.add(shirt);
  root.updateMatrixWorld(true);
  return () => {
    body.removeFromParent();
    geometry.dispose();
    if (shirt) {
      shirt.removeFromParent();
      shirt.geometry.dispose();
      shirt.material.dispose();
    }
  };
}
