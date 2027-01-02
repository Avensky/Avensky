import { prepareActorEyeShape } from "./actorEyeShape";
import { prepareBrowStyle } from "./browStyle";
import {
  type BufferGeometry, Box3, MathUtils, Mesh, MeshStandardMaterial, SkinnedMesh, SphereGeometry, Vector3, type Object3D, type Skeleton,
} from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { aimDriverJoint, driverArm } from "./garageEmotes";
import { ROOK_ID, VILLAGER_ID, type CharacterLook } from "./characterCatalog";
import { addVillagerFaceShapes, driverEyeFit, prepareVillagerFaceColors, prepareVillagerFaceLook } from "./villagerFace";
import { prepareVillagerFaceAccessories } from "./villagerFaceAccessories";
import { registerBundledDriverSurfaces } from "./seatedDriverBounds";
import { cockpitWardrobe } from "./cockpitWardrobe";
import { clothingColors, clothingPieceFor, type ClothingPiece } from "./clothingPieces";
import { corsetModelUrl, corsetRenderChoice, prepareWardrobe, wardrobeModelUrl } from "./wardrobe";
import { prepareWardrobeLining } from "./wardrobeLining";
import { fitBundledGothicWaist, prepareWardrobeSkirt } from "./wardrobeSkirt";
import { prepareVillageShoes } from "./wardrobeShoes";
import { prepareVillageNeckBows } from "./neckBowFit";
import { fitHoodFringe } from "./hoodedGown";
import { prepareVillageBonnet } from "./villageBonnet";
import { prepareWardrobeGarments, type WardrobeGarmentSource } from "./wardrobeGarmentFit";
import { prepareSharedCutDye } from "./fittedWardrobe/sharedCutDye";
import { prepareHairDye } from "./fittedWardrobe/hairDye";
import { softenHairStrandLighting } from "./fittedWardrobe/hairStrandLighting";
import { prepareSpaceBunsHairline, shapeSpaceBunsFringe, softenSpaceBunsCards } from "./fittedWardrobe/spaceBunsHairline";
import { appearanceHairPalette, DEFAULT_HAIR_PALETTE, isSharedCut, solidHairPalette } from "./fittedWardrobe/hairColors";
import { isCurlyCut, prepareCurlyScalp } from "./fittedWardrobe/curlyScalp";
import { fitCurlyCards } from "./fittedWardrobe/curlyFit";
import { fitMiaPonytail } from "./fittedWardrobe/miaFit";
import { fitCrownBraids } from "./fittedWardrobe/crownBraidFit";
import { createPonySway } from "./fittedWardrobe/ponySway";
import { rookHairDensity } from "./fittedWardrobe/rookHairDensity";
import { bindFittedHair } from "./fittedHair";
import { requiresVillageBonnet } from "./hairHeadwear";
import { prepareStandaloneCorset, type StandaloneCorsetSource } from "./standaloneCorset";
import { smoothUnderarmSkin } from "./villagerUnderarm";
import { applyCorsetDye } from "./corsetDye";
import { getWardrobeGarment, wardrobeGarmentModelUrl, wardrobeRemovalPieces, wardrobeReplacedPieces, type WardrobeRemoval } from "./wardrobeGarments";
import { getHairSkeleton, getWardrobeActorBody, getWardrobeBodyDonor, isWardrobeBodyDonor } from "./wardrobeBody";
import { prepareBodyTattoo } from "./bodyTattoo";
import { shareCharacterSkeletons } from "./characterSkeletons";
import { applyRookDorianColors, prepareRookDorian } from "./rookDorian";
import { prepareTiedLocsFade } from "./fittedWardrobe/tiedLocsContact";
import { prepareRookFaceColors } from "./rookFaceColors";
import { addRookFaceShapes } from "./rookFaceShapes";
import { prepareRookLayers, type RookLayerSource } from "./rookWardrobeLayers";
import type { RookWardrobe } from "./rookWardrobe";
import { prepareRookShirtFit } from "./rookShirtFit";
import { prepareRookLeatherFit } from "./rookLeatherFit";
import { applyRookOriginalOutfitColors, prepareRookOriginalOutfit } from "./rookOriginalOutfits";
import { disposeAuthoredEyes } from "./authoredEyes";
import { applySkinTone } from "./skinPigments";

export function villagerModelUrl(look: CharacterLook, kind: "garage" | "portrait" = "garage", villageKind = kind) {
  if (look.character.id === ROOK_ID) return kind === "portrait" ? __ROOK_PORTRAIT_URL__ : __ROOK_MODEL_URL__;
  if (look.character.id !== VILLAGER_ID) return null;
  const bottom = getWardrobeGarment(look.garments?.pants ?? look.garments?.skirt);
  const assembled = bottom && wardrobeGarmentModelUrl(bottom, kind) && corsetModelUrl(corsetRenderChoice(look), kind);
  const wardrobeUrl = assembled ? null : wardrobeModelUrl(look.wardrobe, kind);
  if (wardrobeUrl) return wardrobeUrl;
  return villageKind === "portrait" ? __VILLAGER_PORTRAIT_URL__ : __VILLAGER_MODEL_URL__;
}

function prepareScalpCap(root: Object3D) {
  const head = root.getObjectByName("head");
  if (!head) return;
  const segments = 32, rows = 14;
  const geometry = new SphereGeometry(1, segments, rows, 0, Math.PI * 2, 0, Math.PI / 2);
  const position = geometry.getAttribute("position");
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= segments; column++) {
      const angle = column / segments * Math.PI * 2;
      const forward = Math.sin(angle);
      // Extend the hairline at the nape beneath the braid and keep the forehead clear.
      const edge = 1.81 - .63 * forward;
      const latitude = row / rows * edge;
      const radius = Math.sin(latitude);
      position.setXYZ(row * (segments + 1) + column,
        -.086 * radius * Math.cos(angle),
        1.574 + .102 * Math.cos(latitude),
        .012 + .093 * radius * forward);
    }
  }
  geometry.computeVertexNormals();
  const cap = new Mesh(geometry, new MeshStandardMaterial({ roughness: .91 }));
  cap.name = "villager-scalp-cap";
  root.add(cap);
  head.attach(cap);
  return cap;
}

export function prepareVillager(scene: Object3D, { female = true, animateFace = false, bag = false, wetEyes = false, fitted = false,
  garments = [], garmentBody, corsetSource, hairSource, removedClothing = [], rookWardrobe, rookLayers = [],
}: { female?: boolean; animateFace?: boolean; bag?: boolean; wetEyes?: boolean; fitted?: boolean;
  garments?: WardrobeGarmentSource[]; garmentBody?: Object3D; corsetSource?: StandaloneCorsetSource; hairSource?: Object3D; removedClothing?: readonly WardrobeRemoval[]; rookWardrobe?: RookWardrobe; rookLayers?: readonly RookLayerSource[];
} = {}) {
  const root = clone(scene);
  root.name = female ? "garage-villager-female" : "garage-villager-male";
  const rookDorian = prepareRookDorian(root);
  // The live actor and its fallback share an account ID. Identify the
  // loaded rig for animation tools without changing the player's name.
  root.userData.animationRigName = rookDorian ? "Dorian" : female ? "Vesper" : "Rook";
  const layers = rookDorian && rookWardrobe ? prepareRookLayers(root, rookWardrobe, rookLayers) : undefined;
  const originalOutfit = rookDorian && !rookWardrobe ? prepareRookOriginalOutfit(root, garments) : false;
  const disposeRookShirtFit = rookDorian && !originalOutfit && (!layers || rookWardrobe?.slots.top === "rook-base:shirt") ? prepareRookShirtFit(root) : undefined;
  const disposeLeatherFit = rookDorian && (originalOutfit || layers) ? prepareRookLeatherFit(root) : undefined;
  const disposeLining = prepareWardrobeLining(root);
  const disposeSkirt = prepareWardrobeSkirt(root);
  const disposeShoes = female ? prepareVillageShoes(root) : undefined;
  const hat = root.getObjectByName("ACC_HAT");
  const bonnet = female ? prepareVillageBonnet(hat) : undefined;
  const actorBody = getWardrobeActorBody(root);
  let scalpSurface: BufferGeometry | undefined;
  if (female && (hairSource?.name === "Curly_01" || hairSource?.name === "RCut_08" || hairSource?.name.startsWith("VCut_"))) {
    root.getObjectByName("HEAD_FACE4")?.traverse(part => {
      if (part instanceof SkinnedMesh && part.material.name === "MAT_SkinFace") scalpSurface = part.geometry;
    });
  } else if (rookDorian && (hairSource?.name.startsWith("RCut_") || hairSource?.name.startsWith("Rook_"))) {
    root.getObjectByName("Rook_Head")?.traverse(part => {
      if (part instanceof SkinnedMesh && (!scalpSurface ||
        part.geometry.attributes.position.count > scalpSurface.attributes.position.count)) scalpSurface = part.geometry;
    });
  }
  // The restored crown penetrates the bonnet. Its paired style uses the
  // original bundled braid, including when an older caller supplies the GLB.
  const hairRig = female || rookDorian ? getHairSkeleton(root) : undefined;
  const fittedHair = hairRig && !layers?.hasHood && !requiresVillageBonnet(hairSource?.name)
    ? bindFittedHair(hairSource, hairRig, scalpSurface) : undefined;
  if (fittedHair) {
    root.add(fittedHair);
    const stock = rookDorian && root.getObjectByName("Rook_Hair_Coat");
    if (stock) stock.visible = false;
  } else if (rookDorian && !layers?.hasHood) {
    const natural = root.getObjectByName("Rook_Hair_Coat");
    if (natural instanceof SkinnedMesh && natural.visible) natural.geometry = rookHairDensity("natural", natural.geometry);
  }
  const mia = fittedHair?.name === "Mia_01" ? fittedHair : undefined;
  const curlyHair = fittedHair?.name.startsWith("Curly_") ?? false;
  const head = root.getObjectByName("head");
  const waves = fittedHair?.name === "Flora_01";
  const ponySway = (mia || waves) && head ? createPonySway(root, head, waves ? root.getObjectByName("index_03_r") : undefined) : undefined;
  let releaseMiaFit: (() => void) | undefined;
  let releaseCrownFit: (() => void) | undefined;
  let hairSupport: string | undefined;
  const hairMaterials: MeshStandardMaterial[] = [];
  const suppliedBody = actorBody && isWardrobeBodyDonor(garmentBody, actorBody.skeleton) ? garmentBody : undefined;
  const tennisBody = suppliedBody?.morphTargetDictionary?.TennisUnderarmFit !== undefined
    && garments.some(({ item }) => item.id === "local-wave-wedges" || item.id === "local-tennis-dress") ? suppliedBody : undefined;
  const fullBody = actorBody && (tennisBody ?? getWardrobeBodyDonor(scene, actorBody.skeleton) ?? suppliedBody);
  const detachedCorset = female && corsetSource && actorBody
    ? prepareStandaloneCorset(corsetSource, actorBody.skeleton, fullBody) : undefined;
  const replaced = new Set<ClothingPiece>([
    ...garments.flatMap(({ item }) => wardrobeReplacedPieces(item)), ...removedClothing.flatMap(slot => wardrobeRemovalPieces[slot]),
  ]);
  const bundledWaist = fullBody && !replaced.has("skirt")
    ? fitBundledGothicWaist(root, fullBody.geometry, detachedCorset?.group ?? (!replaced.has("corset") ? root : undefined)) : undefined;
  const materials = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const pieceMaterials = new Map<ClothingPiece, Map<MeshStandardMaterial, MeshStandardMaterial>>();
  root.userData.fittedClothing = fitted;
  root.updateMatrixWorld(true);
  const vertex = new Vector3();
  let skirtRadius: number | undefined;
  const skeletons = new Set<Skeleton>();
  const hairDyes = new Map<MeshStandardMaterial, ReturnType<typeof prepareHairDye>>();
  for (const part of [root, detachedCorset?.group]) part?.traverse(object => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof SkinnedMesh) {
      skeletons.add(object.skeleton);
      // Geometry and textures are immutable; every actor owns its face weights.
      if (object.morphTargetInfluences) object.morphTargetInfluences = [...object.morphTargetInfluences];
    }
    const piece = clothingPieceFor(object);
    if (piece) { object.userData.clothingPiece = piece; if (!pieceMaterials.has(piece)) pieceMaterials.set(piece, new Map()); }
    if (piece === "skirt" || piece === "underskirt") {
      skirtRadius ??= 0;
      // Measure at the relaxed hands, where the full hem width is irrelevant.
      const position = object.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
        if (vertex.y > .73 && vertex.y < 1.04) skirtRadius = Math.max(skirtRadius, Math.abs(vertex.x));
      }
    }
    const owned = (material: MeshStandardMaterial) => {
      const palette = piece && !/Skin|Hair|Lash|Cornea/.test(material.name) ? pieceMaterials.get(piece)! : materials;
      const fittedPart = fittedHair && object.parent === fittedHair;
      const existing = !fittedPart && palette.get(material);
      if (existing) return existing;
      const copy = material.clone();
      if (detachedCorset?.authoredLacedBodice && part === detachedCorset.group) copy.userData.rebuiltLacedBodice = true;
      const taggedHair = object.geometry.hasAttribute("_avensky_groom") || object.geometry.hasAttribute("_avensky_tail");
      if (copy.map && ((fittedPart && isSharedCut(fittedHair.name)) || (rookDorian && copy.name === "Rook_Hair"))) {
        hairDyes.set(copy, prepareSharedCutDye(copy, fittedPart && /^[RV]Cut_01$/.test(fittedHair.name), fittedPart && fittedHair.name === "RCut_01"));
      } else if ((copy.map && copy.name === "MAT_Hair") || (fittedPart && (copy.map || taggedHair))) {
        hairDyes.set(copy, prepareHairDye(copy, object.geometry, Boolean(fittedPart && curlyHair), fittedPart ? ponySway?.offset : undefined, rookDorian ? "dorian" : !female, waves && fittedPart, fittedPart ? ponySway?.touchPoint : undefined));
      }
      // Fitted primitives can share a source material but export different groom channels.
      if (fittedPart) {
        softenHairStrandLighting(fittedHair.name, object.geometry, copy);
        if (curlyHair && !object.userData.manePeak) fitCurlyCards(fittedHair.name, copy, Boolean(fittedHair.userData.curlyScalp));
        if (fittedHair.name === "Space_Buns") {
          softenSpaceBunsCards(copy);
          shapeSpaceBunsFringe(copy);
        }
        hairMaterials.push(copy);
      }
      else palette.set(material, copy);
      return copy;
    };
    object.material = Array.isArray(object.material) ? object.material.map(owned) : owned(object.material);
    // The authored culling bounds describe the original rest pose.
    object.frustumCulled = false;
  });
  const skirtRoom = skirtRadius === undefined || (fullBody && removedClothing.includes("skirt"))
    ? undefined : MathUtils.clamp(skirtRadius - .23, 0, .12);
  root.userData.skirtHandRoom = skirtRoom;
  const releaseFaceShapes = rookDorian ? addRookFaceShapes(root) : addVillagerFaceShapes(root, female, animateFace);
  const faceLook = prepareVillagerFaceLook(root);
  const eyeShape = prepareActorEyeShape(root, female, Boolean(rookDorian));
  const applyFaceLook = (shape?: string, ...eyes: Parameters<typeof eyeShape.apply>) => {
    faceLook(shape);
    eyeShape.apply(...eyes);
  };
  const wardrobe = prepareWardrobe(root);
  const trialGarments = female ? prepareWardrobeGarments(root, garments, fullBody, detachedCorset, removedClothing) : undefined;
  // Vesper's bare thighs need the same minimum clearance as a slim skirt.
  // Removing clothing must not bring the relaxed hands back through the body.
  if (female && actorBody) root.userData.skirtHandRoom ??= 0;
  // Fitted outfits already prepare their full donor before cutting the skin mask.
  const stockSkin: BufferGeometry[] = [];
  if (!root.getObjectByName("fitting-room-body")) {
    for (const part of [root.getObjectByName("BODY_OUTFIT_CUT"), root.getObjectByName("BODY_WARDROBE")]) {
      part?.traverse(mesh => {
        if (!(mesh instanceof SkinnedMesh) || mesh.material.name !== "MAT_SkinBody") return;
        const maskedSource = wardrobe.sourceForMaskedGeometry(mesh.geometry);
        const donor = maskedSource ?? mesh.geometry;
        if (!donor.boundingBox) donor.computeBoundingBox();
        if (donor.boundingBox && (donor.boundingBox.min.y > 1.415 || donor.boundingBox.max.y < 1.18)) return;
        // Masked outfits already own the geometry that receives waist and layer updates.
        if (!maskedSource) {
          mesh.geometry = donor.clone();
          stockSkin.push(mesh.geometry);
        }
        smoothUnderarmSkin(mesh.geometry, donor);
      });
    }
  }
  const disposeVillageNeckBows = female ? prepareVillageNeckBows(root) : undefined;
  const applyFaceColors = rookDorian ? prepareRookFaceColors(root) : prepareVillagerFaceColors(materials.values(), female);
  const applyBrowStyle = prepareBrowStyle(materials.values(), female, Boolean(rookDorian), eyeShape.browMaterial);
  const curlyScalp = fittedHair?.userData.curlyScalp as string | undefined;
  const locs = fittedHair?.name === "RCut_08";
  const face = (locs || curlyScalp || fittedHair?.name === "Space_Buns")
    ? [...materials.values()].find(material => material.name === (rookDorian ? "Rook_SkinFace" : "MAT_SkinFace")) : undefined;
  const curlAtlas = curlyScalp && hairMaterials.find(material => material.map?.channel === 3)?.map;
  const fittedHairline = face && (locs ? prepareTiedLocsFade(face, female)
    : curlyScalp && isCurlyCut(curlyScalp) && curlAtlas
    ? prepareCurlyScalp(curlyScalp, face, curlAtlas, Boolean(fittedHair?.userData.manePeak))
    : fittedHair?.name === "Space_Buns" ? prepareSpaceBunsHairline(face) : undefined);
  if (face && fittedHairline) hairDyes.set(face, fittedHairline.setPalette);
  const faceAccessories = prepareVillagerFaceAccessories(root, female, wetEyes, driverEyeFit(root, female));
  for (const side of ["l", "r"] as const) {
    const joints = driverArm(root, side);
    if (!joints) continue;
    const { shoulder, elbow, hand } = joints;
    const sideSign = Math.sign(elbow.getWorldPosition(new Vector3()).x - shoulder.getWorldPosition(new Vector3()).x);
    const fittedRest = fitted && !(side === "l" && bag);
    const handRoom: number | undefined = root.userData.skirtHandRoom;
    const skirtRest = handRoom !== undefined && !(side === "l" && bag);
    // The bag hangs inside the grip on the return stroke. Share the measured
    // skirt allowance and cap the reach so a wide hem cannot pull the arm out.
    const bagRoom = female && bag && side === "l" ? Math.min(.28, .16 + 2 * (handRoom ?? 0)) : 0;
    const elbowSpread = fittedRest ? .12 : Math.max(fitted ? .20 : .43, .20 + bagRoom);
    aimDriverJoint(shoulder, elbow, new Vector3(sideSign * elbowSpread, -1, -.06));
    // Keep the shoulder pose and open the forearm just enough to clear the skirt.
    const forearm = skirtRest ? new Vector3(sideSign * ((fittedRest ? .64 : .29) + 4 * handRoom), -.96, .32 + handRoom)
      : fittedRest ? new Vector3(sideSign * .035, -.96, .25) : side === "r" ? new Vector3(-sideSign * .62, .36, .72)
      : female && !bag ? new Vector3(sideSign * .12, -.83, .56)
        : new Vector3(sideSign * (.32 + bagRoom), -.73, .64);
    aimDriverJoint(elbow, hand, forearm);
  }

  // The face mesh stops at the hairline. This opaque short-hair cap follows the
  // head bone and sits below the authored bonnet, which covers the open scalp.
  const crop = female ? new Mesh(
    new SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * .52),
    new MeshStandardMaterial({ roughness: .97 }),
  ) : null;
  if (crop) {
    crop.name = "villager-short-hair";
    crop.position.set(0, 1.584, .018);
    crop.scale.set(.082, .086, .095);
    root.add(crop);
    root.getObjectByName("head")?.attach(crop);
  }
  // The hood covers the crown and nape. Keep the stock face-framing locks in its opening.
  const longHair = root.getObjectByName("HAIR_HAIR20");
  const hood = trialGarments?.hood;
  const hoodFringe = hood && longHair instanceof SkinnedMesh
    ? fitHoodFringe(longHair.geometry, hood) : undefined;
  if (hoodFringe && longHair instanceof SkinnedMesh) longHair.geometry = hoodFringe;
  const scalpCap = trialGarments?.scalpCap ? prepareScalpCap(root) : undefined;

  cockpitWardrobe(root);
  root.updateMatrixWorld(true);
  const shoes = rookDorian ? root.getObjectByName("Rook_Shoes") : root.getObjectByName(female ? "CLOTH_FEET_SHOES" : "CLOTH_FEET_BOOTS");
  const grounded = removedClothing.includes("shoes") ? root.getObjectByName("fitting-room-body") ?? shoes : shoes;
  if (grounded) root.position.y = -new Box3().setFromObject(grounded, true).min.y;
  const applyTattoo = prepareBodyTattoo(getWardrobeActorBody(root) ?? actorBody);
  shareCharacterSkeletons(detachedCorset ? [root, detachedCorset.group] : [root], skeletons, actorBody?.skeleton);
  if (female && !rookDorian && !fittedHair && !garments.length && !detachedCorset && !bag) registerBundledDriverSurfaces(root);
  return {
    root, materials, pieceMaterials, crop, scalpCap, hairDyes, fittedHairline, applyFaceColors, applyFaceLook, applyBrowStyle, faceAccessories, wardrobe, trialGarments, detachedCorset,
    hat, bonnet, bundledWaist, applyTattoo, fittedHair, ponySway, rookDorian, layers,
    fitHair(look: CharacterLook) {
      if (!actorBody || (!mia && fittedHair?.name !== "Sophie_01")) return;
      // These controls reshape or toggle support on an already prepared actor.
      // Refit from the original hair after they change, not on dyes or animation.
      const support = JSON.stringify([look.wardrobe?.set, look.wardrobe?.waist, look.corset?.set, look.corset?.waist,
        look.overEase, look.bra, look.appearance.bra_style]);
      if (support === hairSupport) return;
      releaseMiaFit?.();
      releaseCrownFit?.();
      hairSupport = support;
      if (mia) {
        releaseMiaFit = fitMiaPonytail(mia, root, fullBody ?? actorBody);
      }
      if (fittedHair?.name === "Sophie_01") {
        releaseCrownFit = fitCrownBraids(fittedHair, root, fullBody ?? actorBody);
      }
    },
    longHair, hoodFringe,
    bow: root.getObjectByName("ACC_BOW"),
    dispose() {
      disposeAuthoredEyes(root);
      disposeLeatherFit?.();
      disposeRookShirtFit?.();
      layers?.dispose();
      releaseMiaFit?.();
      releaseCrownFit?.();
      hairMaterials.forEach(material => material.dispose());
      disposeVillageNeckBows?.();
      stockSkin.forEach(geometry => geometry.dispose());
      trialGarments?.dispose();
      wardrobe.dispose();
      bundledWaist?.dispose();
      detachedCorset?.dispose();
      disposeSkirt?.();
      disposeLining?.();
      disposeShoes?.();
      bonnet?.dispose();
      eyeShape.dispose();
      releaseFaceShapes();
      faceAccessories.dispose();
      materials.forEach(material => material.dispose());
      pieceMaterials.forEach(palette => palette.forEach(material => material.dispose()));
      skeletons.forEach(skeleton => skeleton.dispose());
      hoodFringe?.dispose();
      crop?.geometry.dispose();
      crop?.material.dispose();
      scalpCap?.geometry.dispose();
      scalpCap?.material.dispose();
    },
  };
}

function applyHairPalette(model: ReturnType<typeof prepareVillager>, look: CharacterLook) {
  const palette = appearanceHairPalette(look.appearance)
    ?? (model.rookDorian && look.appearance.hair_color !== "original" ? solidHairPalette(look.hair) : undefined);
  for (const setPalette of model.hairDyes.values()) {
    setPalette(palette ?? DEFAULT_HAIR_PALETTE, !palette, model.ponySway ? look.appearance.hair_groom : undefined);
  }
}

export function applyVillagerLook(model: ReturnType<typeof prepareVillager>, look: CharacterLook) {
  const { face_shape, eye_shape, brow_style, brow_adjustments } = look.appearance;
  model.applyBrowStyle(brow_style, look.brow ?? look.appearance.hair_palette?.roots
    ?? (look.appearance.hair_color !== "original" ? look.hair : undefined), brow_adjustments);
  if (model.rookDorian) {
    applyRookDorianColors([...model.materials, ...[...model.pieceMaterials.values()].flatMap(palette => [...palette])], look);
    applyRookOriginalOutfitColors(model.pieceMaterials, look);
    model.layers?.applyDyes(look.rookWardrobe);
    applyHairPalette(model, look);
    model.applyFaceColors(look);
    model.applyFaceLook(face_shape, eye_shape, brow_style, brow_adjustments);
    model.faceAccessories.setGlasses(look.appearance.glasses);
    model.faceAccessories.setColors(clothingColors(look, "glasses"));
    return;
  }
  const harborDress = look.outfit.id === "dockwear" && !look.wardrobe;
  const savedWardrobe = look.wardrobe && model.detachedCorset && look.corset
    ? { ...look.wardrobe, waist: look.corset.waist } : look.wardrobe;
  model.wardrobe.apply(savedWardrobe, model.detachedCorset ? 0 : look.overEase);
  model.applyFaceColors(look);
  model.applyFaceLook(face_shape, eye_shape, brow_style, brow_adjustments);
  model.applyTattoo?.(look.appearance.tattoo);
  model.faceAccessories.setGlasses(look.appearance.glasses);
  model.faceAccessories.setColors(clothingColors(look, "glasses"));
  for (const [source, material] of [...model.materials, ...[...model.pieceMaterials.values()].flatMap(palette => [...palette])]) {
    material.color.copy(source.color);
    const slot = source.userData.color_slot;
    if (source.userData.dye_with_outfit !== false) {
      if (slot === "fabric" && look.appearance.color !== "original") material.color.set(look.fabric);
      if (slot === "accent" && look.appearance.accent) material.color.set(look.trim);
    }
    switch (material.name) {
      case "MAT_ClothUpper":
      case "MAT_ClothLower":
        if (harborDress || look.appearance.color !== "original" || look.outfit.id === "shop-crew" || look.outfit.id === "race-crew") {
          const tint = material.color.set(look.fabric);
          if (!look.appearance.color.startsWith("#")) {
            // Keep a trace of the source on lighter dyes without washing out deep shades.
            tint.lerp(source.color, .32 * Math.max(tint.r, tint.g, tint.b));
          }
        }
        material.color.multiplyScalar(.74);
        material.roughness = Math.max(source.roughness, .82);
        material.metalness = Math.min(source.metalness, .2);
        break;
      case "MAT_Hair":
      case "MAT_LashBrow":
        if (look.appearance.hair_color !== "original") {
          const tint = material.color.set(look.hair);
          tint.lerp(source.color, .22 * Math.max(tint.r, tint.g, tint.b));
        }
        break;
      case "MAT_SkinBody":
      case "MAT_SkinFace":
        if (look.appearance.skin !== "original" && !applySkinTone(material.color, look.appearance.skin, source.color, "villager")) {
          material.color.set(look.skin).lerp(source.color, .25);
        }
        break;
    }
  }
  for (const [source, material] of [...(model.pieceMaterials.get("bow") ?? []), ...(model.pieceMaterials.get("belt") ?? [])]) {
    const map = harborDress || look.appearance.accent ? null : source.map;
    if (material.map !== map) {
      material.map = map;
      material.needsUpdate = true;
    }
    if (harborDress || look.appearance.accent) material.color.set(look.trim);
  }
  const outfitColor = look.appearance.color === "original" ? undefined : look.fabric;
  for (const [piece, palette] of model.pieceMaterials) {
    const colors = clothingColors(look, piece);
    for (const [source, material] of palette) {
      if (piece === "corset" && applyCorsetDye(source, material, colors, outfitColor, look.appearance.accent)) continue;
      const accent = source.userData.color_slot === "accent" || source.userData.color_slot === "hardware" || /Details/.test(source.name);
      const color = accent ? colors?.accent ?? colors?.color : colors?.color;
      if (color) material.color.set(color);
    }
  }
  const headwear = getWardrobeGarment(look.garments?.hat);
  const tuckedHair = headwear?.hideLongHair && model.root.getObjectByName(`wardrobe-${headwear.id}`);
  const cropped = look.appearance.hair === "cropped" || Boolean(tuckedHair);
  const tucksHair = model.trialGarments?.tucksHair;
  // Classic Braid includes the original bonnet; the full gown hood tucks both
  // underneath it using the same covered-head behavior as the stock braid.
  const hood = model.trialGarments?.hood;
  if (model.hat) model.hat.visible = (!model.fittedHair || look.requiresBonnet) && !hood;
  if (model.fittedHair) model.fittedHair.visible = !hood && !cropped && !tucksHair;
  if (model.scalpCap) model.scalpCap.visible = !hood && !(model.fittedHair?.visible && (model.fittedHair.userData.curlyScalp || model.fittedHair.name === "RCut_08" || model.fittedHair.name.startsWith("VCut_")));
  model.fittedHairline?.setVisible(Boolean(model.fittedHair?.visible));
  // The atlas shader normalizes its source tint after the legacy material dyes.
  applyHairPalette(model, look);
  if (model.longHair) model.longHair.visible = hood ? Boolean(model.hoodFringe) : !model.fittedHair && !cropped && !tucksHair;
  if (model.bow) model.bow.visible = !look.removedClothing.includes("bow")
    && (Boolean(look.appearance.accent) || look.outfit.id === "shop-crew");
  if (model.crop) {
    model.crop.visible = !hood && cropped && !tucksHair && !model.scalpCap;
    model.crop.material.color.set(look.hair);
  }
  model.scalpCap?.material.color.set(look.hair);
  model.trialGarments?.apply(look);
  if (hood && headwear) {
    const hat = model.root.getObjectByName(`wardrobe-${headwear.id}`);
    if (hat) hat.visible = false;
  }
  model.fitHair(look);
  if (model.hat?.visible) model.bonnet?.setBowVisible(!look.removedClothing.includes("bonnet-bow"));
}
