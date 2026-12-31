import { Bone, Color, Matrix4, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, type Object3D } from "three";
import type { CharacterLook } from "./characterCatalog";
import type { ClothingPiece } from "./clothingPieces";
import type { WardrobeGarmentSource } from "./wardrobeGarmentFit";
import { rookDorianRoot, ROOK_STARTER_PIECES } from "./rookDorian";

/** Native assemblies remain complete outfits: their cut skin matches their own clothes. */
export function isRookOriginalOutfit(item?: WardrobeGarmentSource["item"]) {
  return item?.nativeRig === "rook-dorian-v1" && item.characterId === "jules-okafor";
}

function parts(source: WardrobeGarmentSource) {
  let contract: Object3D | undefined;
  const meshes: SkinnedMesh[] = [];
  source.scene.traverse(part => {
    if (part.userData.rookOriginalOutfit === source.item.id) contract = part;
    if (part instanceof SkinnedMesh && part.userData.rookOriginalOutfitPart) meshes.push(part);
  });
  return { contract, meshes };
}

function actorBones(root: Object3D) {
  const bones = new Map<string, Bone>();
  root.traverse(part => { if (part instanceof Bone) bones.set(part.name, part); });
  return bones;
}

const compatibility = new WeakMap<Object3D, WeakMap<Object3D, boolean>>();

/** Reject partial donors and mismatched binds before changing the visible outfit. */
export function hasBindableRookOriginalOutfit(root: Object3D, source: WardrobeGarmentSource) {
  if (!isRookOriginalOutfit(source.item) || !rookDorianRoot(root)) return false;
  const cached = compatibility.get(root)?.get(source.scene);
  if (cached !== undefined) return cached;
  const { contract, meshes } = parts(source);
  const pieces = new Set(meshes.map(mesh => mesh.userData.clothingPiece as string));
  const bones = actorBones(root);
  root.updateMatrixWorld(true);
  source.scene.updateMatrixWorld(true);
  const actorInverse = root.matrixWorld.clone().invert();
  const sourceInverse = source.scene.matrixWorld.clone().invert();
  const actorRest = new Matrix4(), donorRest = new Matrix4();
  const valid = Boolean(contract?.userData.completeOutfit && contract.userData.nativeOutfitRig === "rook-dorian-v1"
    && contract.userData.originalMeshCount === meshes.length && meshes.length > 0
    && source.item.pieces?.every(piece => pieces.has(piece))
    && meshes.filter(mesh => mesh.userData.rookOriginalBody).length === 1
    && meshes.every(mesh => mesh.userData.originalOutfitId === source.item.id
      && mesh.geometry.getAttribute("position")?.count && mesh.geometry.getAttribute("skinIndex")?.itemSize === 4
      && mesh.geometry.getAttribute("skinWeight")?.itemSize === 4
      && mesh.skeleton.bones.length > 0 && mesh.skeleton.bones.every(bone => {
        const target = bones.get(bone.name);
        if (!target) return false;
        actorRest.multiplyMatrices(actorInverse, target.matrixWorld);
        donorRest.multiplyMatrices(sourceInverse, bone.matrixWorld);
        return actorRest.elements.every((value, index) => Math.abs(value - donorRest.elements[index]) < .0001);
      })));
  let checked = compatibility.get(root);
  if (!checked) compatibility.set(root, checked = new WeakMap());
  checked.set(source.scene, valid);
  return valid;
}

/** Bind to this actor's bones; source geometry, textures and animation stay shared/untouched. */
export function prepareRookOriginalOutfit(root: Object3D, sources: WardrobeGarmentSource[]) {
  const source = sources.find(({ item }) => isRookOriginalOutfit(item));
  if (!source || !hasBindableRookOriginalOutfit(root, source)) return false;
  let skin: MeshStandardMaterial | undefined;
  root.traverse(part => {
    if (!(part instanceof Mesh) || !part.userData.bodyPart || skin) return;
    skin = (Array.isArray(part.material) ? part.material : [part.material])
      .find(material => material instanceof MeshStandardMaterial && material.userData.appearanceRole === "skin") as MeshStandardMaterial | undefined;
  });
  if (!skin) return false;
  const bones = actorBones(root);
  const palettes = new Map<Skeleton, Skeleton>();
  // Outfit meshes are stored in the donor scene's local frame. Their placement
  // must follow the actor even when its root already has a world transform.
  const transform = new Matrix4().copy(source.scene.matrixWorld).invert();
  // Validate the complete donor above, then leave straps off the actor.
  // The same original mesh remains available as a standalone layer.
  const clothing = parts(source).meshes.filter(mesh => mesh.userData.clothingPiece !== "harness");
  const additions = clothing.map(original => {
    const mesh = original.clone(false);
    let skeleton = palettes.get(original.skeleton);
    if (!skeleton) {
      skeleton = new Skeleton(original.skeleton.bones.map(bone => bones.get(bone.name)!),
        original.skeleton.boneInverses.map(inverse => inverse.clone()));
      palettes.set(original.skeleton, skeleton);
    }
    mesh.matrix.copy(transform).multiply(original.matrixWorld);
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.bind(skeleton, original.bindMatrix);
    if (original.userData.rookOriginalBody) mesh.material = skin!;
    mesh.visible = true;
    mesh.frustumCulled = false;
    return mesh;
  });
  // Hide the coherent starter only after every native part has a compatible bind.
  root.traverse(part => {
    if (part.userData.bodyPart || ROOK_STARTER_PIECES.includes(part.userData.clothingPiece)) part.visible = false;
  });
  root.add(...additions);
  root.userData.rookOriginalOutfit = source.item.id;
  return true;
}

export function applyRookOriginalOutfitColors(palettes: Map<ClothingPiece, Map<MeshStandardMaterial, MeshStandardMaterial>>, look: CharacterLook) {
  for (const [piece, palette] of palettes) for (const [source, material] of palette) {
    if (source.userData.appearanceRole !== "original-clothing") continue;
    const color = look.appearance.item_colors?.[`${look.outfit.id}:${piece}`]?.color;
    material.color.copy(source.color);
    if (color) material.color.multiply(new Color(color));
  }
}
