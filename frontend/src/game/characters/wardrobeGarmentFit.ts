import { preparePointedBriefSkin } from "./fittedWardrobe/briefSkin";
import { shareSwimwearAtlas } from "./fittedWardrobe/swimwearAtlas";
import { fitSwimWrap } from "./fittedWardrobe/swimSkirt";
import { prepareTennisFabric } from "./fittedWardrobe/tennisFabric";
import { prepareLacedTrouserCoverage, waistLacingSkinVertices, type LacedTrouser } from "./lacedTrouserCoverage";
import { fitFrontLacing, fitRibbonFlares } from "./trouserFit";
import { matchGarmentPanelDyes } from "./garmentPanelDyes";
import { applyFrontLacedTrim } from "./frontLacedTrousers";
import { BufferAttribute, type BufferGeometry, Color, Group, MathUtils, MeshStandardMaterial, SkinnedMesh, Vector3, type Material, type Object3D, type Skeleton } from "three";
import type { MeshBVH } from "three-mesh-bvh";
import type { CharacterLook } from "./characterCatalog";
import { clothingColors, clothingPieceFor, skirtUsesUnderwear, underwearColors, type ClothingPiece } from "./clothingPieces";
import { easeVillageBelt, prepareSkirtCorsetFit } from "./gothicCorsetTuck";
import { prepareGothicSkirtFit } from "./gothicSkirtFit";
import { seatRuffledSkirtLining } from "./gothicSkirtLayers";
import { seatHandkerchiefSkirtPanels } from "./gothicSkirtPanels";
import { isLacedShoulder, prepareLacedBodiceVillageWaist, showsTuckedLacingSkin } from "./lacedStrapFit";
import { isShortSkirt, prepareShortSkirtFit } from "./shortSkirtFit";
import { rebuildShortSkirtFabricNormals, shortSkirtWeave } from "./shortSkirtFabric";
import { prepareSockSkirtFit } from "./sockSkirtFit";
import { prepareShoelessSockFit } from "./wardrobeSocksFit";
import type { StandaloneCorset } from "./standaloneCorset";
import { wardrobeGarmentReplacements, wardrobeRemovalPieces, wardrobeReplacedPieces, type getWardrobeGarment, type WardrobeGarmentSlot, type WardrobeRemoval } from "./wardrobeGarments";
import { prepareWardrobeTopFit } from "./wardrobeTopFit";
import { WARDROBE_WAIST_OPTIONS } from "./wardrobe";
import { fitThreeBuckleBracer } from "./threeBuckleBracer";
import { prepareVillageBonnet } from "./villageBonnet";
import { smoothUnderarmSkin } from "./villagerUnderarm";
import { fitVillageBraidOverCollar } from "./villageBraid";
import { fitWedgeStraps } from "./fittedWardrobe/wedgeStraps";
import { prepareVillageShoes } from "./wardrobeShoes";
import { highCollarSkirtWaistband } from "./wardrobeSkirt";
import { prepareWardrobeCoverage, wardrobeCoverageSurface as bodySurface } from "./wardrobeCoverage";
import { insideBraNeckline, insideBriefs, prepareWardrobeUnderwear, type BraStyle, type BriefsStyle } from "./wardrobeUnderwear";
import { getWardrobeActorBody, isWardrobeBodyDonor, sharesWardrobeRig } from "./wardrobeBody";
import { BELL_SLEEVE_GOWN, HOODED_GOWN, LACED_LINEN_DRESS, LINEN_NIGHTGOWN, LINEN_NIGHTGOWN_BINDING, LINEN_NIGHTGOWN_FABRIC,
  RIBBON_WAIST_GOWN, needsCloseDressFit, prepareCloseDressFit, usesLongGownFit } from "./wardrobeDressFit";
import { gownOuterSurface } from "./gownFacings";
import { fitBoundGownHem } from "./boundGownHem";
import { fitLacedLinenLayers, LACED_LINEN_OVERDRESS, LACED_LINEN_SHIRT, LACED_LINEN_UNDERSKIRT } from "./lacedLinenLayers";
import { hoodedGownColors, prepareHoodedGown } from "./hoodedGown";
import { fitGownSkirts, fitHangingCuffs } from "./gownDrape";
import { fitGownBodices, fitGownTrim, fitRibbonCuffs, hasGownFit } from "./gownBodiceFit";
import { fitBellSleeveGown, insideBellGown } from "./bellSleeveGown";
import { prepareDressSleeves, rebuildCourtSleeves } from "./dressSleeves";
import { fitKaftanSleeves } from "./kaftanSleeves";
import { fitKaftanOuterTrim } from "./kaftanSurfaces";
import { fitKaftanContour } from "./kaftanContour";
import { fitKaftanFrontPanels } from "./kaftanFrontPanels";
import { fitArmorContour } from "./armorFit";
import { ORIGINAL_DRESS_BELT_COLORS, restoreDressMaterial } from "./dressMaterials";

export type WardrobeGarmentSource = { item: NonNullable<ReturnType<typeof getWardrobeGarment>>; scene: Object3D; authoredFit?: boolean };

const dressLayers = {
  [LACED_LINEN_DRESS]: { outer: LACED_LINEN_OVERDRESS, inner: [LACED_LINEN_SHIRT, LACED_LINEN_UNDERSKIRT] },
  "medieval-07": { outer: "CLOTH_MEDIEVAL_07_2_1", inner: ["CLOTH_MEDIEVAL_07_1_0"] },
  "medieval-08": { outer: "CLOTH_MEDIEVAL_08_0_0", inner: ["CLOTH_MEDIEVAL_08_1_1"] },
} as const;

function fitDressUnderlayers(meshes: readonly SkinnedMesh[], id: keyof typeof dressLayers) {
  const laced = id === LACED_LINEN_DRESS;
  const quiltedYoke = id === "medieval-07";
  const { outer: outerName, inner: innerNames } = dressLayers[id];
  const outer = meshes.find(mesh => mesh.name === outerName);
  const coat = outer && bodySurface(outer.geometry);
  if (!coat) return [];
  const inner = meshes.filter(mesh => innerNames.some(name => name === mesh.name));
  const hidden = laced || quiltedYoke ? prepareWardrobeCoverage([coat], -.026, .8, .026) : prepareWardrobeCoverage([coat]);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), center = new Vector3();
  const coveredTorso = laced
    ? (point: Vector3) => point.y > 1.025 && point.y < 1.205 && Math.abs(point.x) < .149
    : (point: Vector3) => !quiltedYoke && point.y < 1.385 && Math.abs(point.x) < .151;
  const underOuterLayer = laced
    // Keep the gathered neckline, the open sleeves and the exposed center panel.
    ? (point: Vector3) => point.y < 1.22 && (point.y < 1.025 || Math.abs(point.x) < .17)
      && (point.y > 1.025 || point.z < .002 || Math.abs(point.x) > .061)
    : quiltedYoke ? (point: Vector3) => point.y > 1.275 && point.y < 1.465
      : (point: Vector3) => point.y < 1.421 && point.y > 1.09 && Math.abs(point.x) < .34;
  const fitted: BufferGeometry[] = [];
  for (const mesh of inner) {
    const index = mesh.geometry.getIndex(), position = mesh.geometry.getAttribute("position");
    if (!index || !position) continue;
    const visible: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const ai = index.getX(i), bi = index.getX(i + 1), ci = index.getX(i + 2);
      a.fromBufferAttribute(position, ai);
      b.fromBufferAttribute(position, bi);
      c.fromBufferAttribute(position, ci);
      if (coveredTorso(a) && coveredTorso(b) && coveredTorso(c)) continue;
      center.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      if (underOuterLayer(a) && underOuterLayer(b) && underOuterLayer(c) && hidden(center, a, b, c, true)) continue;
      visible.push(ai, bi, ci);
    }
    if (visible.length >= index.count) continue;
    mesh.geometry = mesh.geometry.clone().setIndex(visible);
    fitted.push(mesh.geometry);
  }
  coat.geometry.dispose();
  return fitted;
}

export function replacesVillagerBody(slot: WardrobeGarmentSlot) {
  return slot === "top" || slot === "skirt" || slot === "pants" || slot === "dress";
}

export function removalNeedsVillagerBody(slot: WardrobeRemoval) {
  return slot === "top" || slot === "corset" || slot === "skirt" || slot === "shoes" || slot === "dress"
    || slot === "sleeves" || slot === "underskirt" || slot === "village-skirt";
}

/** Imported Vesper garments are authored in the same bind space as the actor. */
export function bindWardrobeGarmentMesh(source: SkinnedMesh, skeleton: Skeleton) {
  if (!sharesWardrobeRig(source, skeleton)) return;
  const mesh = source.clone(false);
  mesh.bind(skeleton, source.bindMatrix);
  mesh.frustumCulled = false;
  return mesh;
}

function wardrobeMeshCandidates({ item, scene }: WardrobeGarmentSource, removeSleeves: boolean) {
  const source = item.villageNode ? scene.getObjectByName(item.villageNode) : scene;
  const candidates: { part: SkinnedMesh; lining: boolean }[] = [];
  source?.traverse(part => {
    if (!(part instanceof SkinnedMesh)) return;
    if (removeSleeves && item.detachableSleeves && /_SLEEVE(?:_|$)/.test(part.name)) return;
    if (!Array.isArray(part.material) && part.material.userData.runtimeExclude) return;
    const data = { ...part.parent?.userData, ...part.userData };
    // These wrap skirts open at the center during normal movement.
    const lining = data.wardrobeRole === "shorts";
    if (lining && !item.outfit && item.id !== "skirt-01" && item.id !== "skirt-02") return;
    candidates.push({ part, lining });
  });
  return candidates;
}

export function hasBindableWardrobeGarment(source: WardrobeGarmentSource, skeleton: Skeleton, removeSleeves = false) {
  return wardrobeMeshCandidates(source, removeSleeves).some(({ part }) => sharesWardrobeRig(part, skeleton));
}

function tintChannel(material: Material, mesh: SkinnedMesh) {
  const data = material.userData;
  return String(data.tintChannel ?? data.color_slot ?? mesh.userData.wardrobePart ?? "fabric");
}

function isFabric(mesh: SkinnedMesh) {
  return !Array.isArray(mesh.material) && !mesh.material.transparent
    && !/hardware|ornament|buttons|buckle|^laces$|^closure$/.test(tintChannel(mesh.material, mesh));
}

const coversSkin = new Set<ClothingPiece>(["corset", "shirt", "sleeves", "skirt", "underskirt", "shorts", "shoes", "socks", "dress", "pants"]);
const coversTorso = new Set<ClothingPiece>(["corset", "shirt", "sleeves", "dress", "armor"]);
const MAX_SHARED_FITTED_MASKS = 8;

type RestoredSkin = {
  upper: boolean; arms: boolean; skirt: boolean; feet: boolean; shortSkirt: boolean; fittedSkirt: boolean; openFrontSkirt: boolean;
  gownSleeves: boolean | "court"; linedBellGown?: boolean; fittedGownSkirt?: boolean; linenNightgown: boolean; lacedTrousers?: LacedTrouser; openWaistLacing?: boolean; ribbonFlares?: boolean;
};
type SkinCover = { surface: MeshBVH; piece: ClothingPiece; opening?: (point: Vector3) => boolean };
type TriangleCoverage = (center: Vector3, a: Vector3, b: Vector3, c: Vector3) => boolean;

function captureSurface(geometry: BufferGeometry) {
  const index = geometry.getIndex();
  const position = geometry.getAttribute("position");
  const { start, count } = geometry.drawRange;
  return { geometry, index, position, start, count, indexVersion: index?.version,
    positionVersion: position && ("data" in position ? position.data.version : position.version) };
}

type SurfaceInput = ReturnType<typeof captureSurface>;
type VillageWaistFit = {
  body: SurfaceInput; skirt: SurfaceInput; explicit: boolean;
  adjustments?: Float32Array;
  skin?: { original: SurfaceInput; masks: Map<string, Uint32Array> };
};

function sameSurface(a: SurfaceInput, b: SurfaceInput) {
  return a.geometry === b.geometry && a.index === b.index && a.position === b.position
    && a.start === b.start && a.count === b.count && a.indexVersion === b.indexVersion && a.positionVersion === b.positionVersion;
}

type BaselineMatches = { donor: SurfaceInput; original: SurfaceInput; triangles: Int8Array };
const baselineByDonor = new WeakMap<BufferGeometry, WeakMap<BufferGeometry, BaselineMatches>>();

function baselineTriangleMatches(full: BufferGeometry, cut: BufferGeometry) {
  let byOriginal = baselineByDonor.get(full);
  if (!byOriginal) baselineByDonor.set(full, byOriginal = new WeakMap());
  const donor = captureSurface(full), original = captureSurface(cut);
  const saved = byOriginal.get(cut);
  if (saved && sameSurface(donor, saved.donor) && sameSurface(original, saved.original)) return saved.triangles;
  const triangles = new Int8Array(Math.ceil(donor.index!.count / 3));
  byOriginal.set(cut, { donor, original, triangles });
  return triangles;
}

const villageWaistFits = new WeakMap<Object3D, VillageWaistFit[]>();

function villageWaistFit(source: Object3D, donor: BufferGeometry, waistband: BufferGeometry, explicit: boolean) {
  const body = captureSurface(donor), skirt = captureSurface(waistband);
  let fits = villageWaistFits.get(source);
  if (!fits) villageWaistFits.set(source, fits = []);
  const existing = fits.find(fit => fit.explicit === explicit && sameSurface(fit.body, body) && sameSurface(fit.skirt, skirt));
  if (existing) return existing;
  const fit: VillageWaistFit = { body, skirt, explicit };
  // Cache CPU samples. Each actor owns its fitted geometry and GPU index buffer.
  if (fits.length >= 8) fits.shift();
  fits.push(fit);
  return fit;
}

// Raising the arms can uncover skin along the outer edge of either cup.
function isOuterCupOpening(point: Vector3) {
  return point.z > .10 && Math.abs(point.x) > .075 && point.y > 1.245;
}

function isUnderbustOpening(point: Vector3) {
  // Vesper bind space. The inner armhole curves forward below the upper edge.
  const underarm = point.y > 1.234 && Math.abs(point.x) > .10 && point.z > -.05 && point.z < .065;
  return point.y > 1.270 || isOuterCupOpening(point)
    || underarm || (point.z < 0 && point.y > 1.215 && (point.y > 1.240 || Math.abs(point.x) < .10));
}

function isTop01Opening(point: Vector3) {
  return isTop04Armhole(point) || (point.y > 1.306 && point.y < 1.405 && point.z > 0 && Math.abs(point.x) < .085);
}

function isTop03Armhole(point: Vector3) {
  // In Vesper's bind space the opening starts under the arm and curves inward
  // over the shoulder. Skin in this band can emerge when the arm moves.
  const innerEdge = MathUtils.lerp(.088, point.z > .011 && point.z < .063 ? .051 : .075, MathUtils.smoothstep(point.y, 1.32, 1.35));
  return point.y > 1.238 && Math.abs(point.x) > innerEdge && point.z > -.092 && point.z < .073;
}

function isTop04Armhole(point: Vector3) {
  // Preserve the moving armhole and the skin immediately beneath the standing collar.
  const armhole = point.y > 1.22 && point.y < 1.4 && Math.abs(point.x) > .078;
  const collar = point.y >= 1.4 && point.y < 1.45;
  return armhole || collar;
}

function isTop05SideOpening(point: Vector3) {
  return Math.abs(point.x) > .102 && point.y > 1.221 && point.y < 1.265
    && point.z > -.036 && point.z < .072;
}

function isTop02Armhole(point: Vector3) {
  const innerEdge = MathUtils.lerp(.089, .038, MathUtils.smoothstep(point.y, 1.30, 1.375));
  const neckline = point.y > 1.33 && point.y < 1.35 && point.z > .056 && point.z < .079;
  return neckline || (point.y > 1.238 && Math.abs(point.x) > innerEdge && point.z > -.092 && point.z < .080);
}

const shirtOpenings = new Map<string, (point: Vector3) => boolean>([
  ["top-01", isTop01Opening], ["top-02", isTop02Armhole], ["top-03", isTop03Armhole],
  ["top-04", isTop04Armhole], ["top-05", isTop05SideOpening],
  ["local-tennis-dress", p => p.y < .937 || (p.y > 1.271 && Math.abs(p.x) < .14) || (Math.abs(p.x) > .175 && p.y > 1.155 && p.y < 1.315)],
]);

function isStrapOpening(point: Vector3) {
  // Vesper bind space. The narrow strap roots and armholes move relative to
  // the body, so their cloth cannot guarantee coverage through an emote.
  const underarm = point.y > 1.245 && Math.abs(point.x) > .09 && point.z > -.06 && point.z < .065;
  return point.y > 1.265 || underarm;
}

function isAuthoredLacedBodiceOpening(point: Vector3) {
  // Preserve the skin between the back panels down to the lowest eyelets,
  // and underneath the front neckline as the upper body leans or stretches.
  const side = Math.abs(point.x);
  const backLacing = point.z < -.035 && side < .08 && point.y > 1.145;
  const frontOpening = showsTuckedLacingSkin(point) || (point.z > .10 && side < .04 && point.y > 1.245);
  return isStrapOpening(point) || backLacing || frontOpening || isOuterCupOpening(point);
}

function isHighCollarOpening(point: Vector3) {
  // The rear lacing and front keyhole can reveal skin below the strap roots.
  const x = Math.abs(point.x);
  return isStrapOpening(point)
    || (point.z < -.02 && x > .068 && point.y > 1.213)
    || (x > .100 && point.z < .080 && point.y > 1.185)
    || (x > .074 && point.z > .080 && point.y > 1.256)
    || (point.z > .080 && x < .048 && point.y > 1.188);
}

function armVertices(body: SkinnedMesh, geometry: BufferGeometry) {
  const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
  const armBones = body.skeleton.bones.map(({ name }) => /^(?:clavicle|upperarm|lowerarm|hand)_/.test(name));
  const arms = new Uint8Array(joints.count);
  for (let i = 0; i < joints.count; i++) {
    let influence = 0;
    for (let channel = 0; channel < joints.itemSize; channel++) {
      if (armBones[joints.getComponent(i, channel)]) influence += weights.getComponent(i, channel);
    }
    if (influence >= .5) arms[i] = 1;
  }
  return arms;
}

function insideGownSleeve(point: Vector3) {
  const across = Math.abs(point.x);
  return (across > .181 && across < .353 && point.y > 1.018 && point.y < 1.324)
    || (across > .118 && across < .247 && point.y >= 1.29 && point.y < 1.414);
}

function enclosedLeg(p: Vector3) {
  return Math.abs(p.x) < .216 && p.y > .72 && p.y < 1.02;
}

function insideNightgownThigh(point: Vector3) {
  return point.y > .61 && point.y < .82 && point.z > 0;
}

function insideGownBodice(point: Vector3, court: boolean) {
  // The closed court armholes also cover the rear shoulder crease during a backward reach.
  const underArmhole = court && point.z < -.01 && Math.abs(point.x) > .095 && Math.abs(point.x) < .175;
  return Math.abs(point.x) > .067 && point.y > 1.14 && point.y < (underArmhole ? 1.325 : 1.29);
}

// A zero byte means the outer clothing or original body cut already hides this triangle.
const KEEP_SKIN = 1;
const CHECK_UNDERWEAR = 2;
type BodyMaskCache = {
  masks: Map<string, Uint32Array>; key: string; limit: number;
  clothByWaist?: Map<string, Uint8Array>; waist: string;
};

function rememberMask<T>(masks: Map<string, T>, key: string, mask: T, limit: number) {
  if (masks.size >= limit) {
    const oldest = masks.keys().next().value;
    if (oldest !== undefined) masks.delete(oldest);
  }
  masks.set(key, mask);
}

function fitBodyMask(
  body: SkinnedMesh, original: SkinnedMesh, full: BufferGeometry, top: boolean, bottom: boolean,
  restored: RestoredSkin, clothes: SkinCover[], coveredUnderwear: TriangleCoverage | undefined,
  checkTopEdges: boolean, lacedBodice: "tucked" | "over" | undefined,
  strapOpening: ((point: Vector3) => boolean) | undefined, ruffledWaist: "tucked" | "over" | undefined, cache?: BodyMaskCache,
) {
  const fittedIndex = body.geometry.getIndex()!;
  const saved = cache?.masks.get(cache.key);
  if (saved) {
    fittedIndex.array.set(saved);
    fittedIndex.needsUpdate = true;
    body.geometry.setDrawRange(0, saved.length);
    return;
  }
  const position = full.getAttribute("position"), index = full.getIndex()!;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), point = new Vector3();
  function sampleTriangle(ai: number, bi: number, ci: number) {
    a.fromBufferAttribute(position, ai);
    b.fromBufferAttribute(position, bi);
    c.fromBufferAttribute(position, ci);
    point.copy(a).add(b).add(c).multiplyScalar(1 / 3);
  }
  function finish(visible: number) {
    fittedIndex.needsUpdate = true;
    body.geometry.setDrawRange(0, visible);
    if (cache) rememberMask(cache.masks, cache.key, new Uint32Array(fittedIndex.array.subarray(0, visible)), cache.limit);
  }
  const previousCloth = cache?.clothByWaist?.get(cache.waist);
  if (previousCloth) {
    let visible = 0;
    for (let i = 0; i < index.count; i += 3) {
      const state = previousCloth[i / 3];
      if (!state) continue;
      const ai = index.getX(i), bi = index.getX(i + 1), ci = index.getX(i + 2);
      if (state === CHECK_UNDERWEAR && coveredUnderwear) {
        sampleTriangle(ai, bi, ci);
        if (coveredUnderwear(point, a, b, c)) continue;
      }
      fittedIndex.array[visible++] = ai;
      fittedIndex.array[visible++] = bi;
      fittedIndex.array[visible++] = ci;
    }
    finish(visible);
    return;
  }

  const cloth = cache?.clothByWaist ? new Uint8Array(Math.ceil(index.count / 3)) : undefined;
  const baselineDistance = .0016;
  let baseline: MeshBVH | null | undefined;
  let baselineMatches: Int8Array | undefined;
  const hit = { point: new Vector3(), distance: 0, faceIndex: 0 };
  const trousers = restored.lacedTrousers && prepareLacedTrouserCoverage(restored.lacedTrousers,
    clothes.filter(({ piece }) => piece === "pants").map(({ surface }) => surface));
  if (trousers) clothes = clothes.filter(({ piece }) => piece !== "pants");
  const surfaces = clothes.map(({ surface }) => surface);
  const covered = prepareWardrobeCoverage(surfaces);
  const coveredWithoutSkirt = restored.openFrontSkirt
    && prepareWardrobeCoverage(clothes.filter(({ piece }) => piece !== "skirt").map(({ surface }) => surface));
  const coveredShoulder = lacedBodice && prepareWardrobeCoverage(surfaces, .001);
  const coveredWithoutCorset = strapOpening || ruffledWaist
    // A separate high-waisted skirt can sit within the coverage tolerance of
    // the open keyhole without actually covering the exposed torso.
    ? prepareWardrobeCoverage(clothes.filter(({ piece }) => piece !== "corset"
      && (strapOpening !== isHighCollarOpening || coversTorso.has(piece))).map(({ surface }) => surface))
    : undefined;
  const torsoClothes = restored.upper ? clothes.filter(({ piece }) => coversTorso.has(piece)) : clothes;
  const coveredTorso = restored.upper
    ? prepareWardrobeCoverage(torsoClothes.map(({ surface }) => surface))
    : covered;
  // The selectable top or corset owns this opening; other layers can still mask it.
  const opening = torsoClothes.find(cover => cover.opening)?.opening;
  const coveredOpenings = opening
    ? prepareWardrobeCoverage(torsoClothes.filter(cover => cover.opening !== opening).map(({ surface }) => surface))
    : undefined;
  const hipSkin = restored.openWaistLacing && waistLacingSkinVertices(full, body.skeleton);
  const coveredHip = (hipSkin || restored.ribbonFlares) && prepareWardrobeCoverage(clothes.filter(cover => cover.piece !== "pants").map(cover => cover.surface));
  const arms = restored.arms || restored.gownSleeves || restored.ribbonFlares ? armVertices(body, full) : undefined;
  let visible = 0;
  for (let i = 0; i < index.count; i += 3) {
    const ai = index.getX(i), bi = index.getX(i + 1), ci = index.getX(i + 2);
    sampleTriangle(ai, bi, ci);
    // The opaque gown sleeves cover the elbows through the full arm blend.
    // Keep the wrists and shoulder opening beyond the covered band.
    if (restored.gownSleeves) {
      if (arms?.[ai] && arms[bi] && arms[ci] && insideGownSleeve(a) && insideGownSleeve(b) && insideGownSleeve(c)) continue;
      const court = restored.gownSleeves === "court";
      if (insideGownBodice(a, court) && insideGownBodice(b, court) && insideGownBodice(c, court)) continue;
    }
    if (restored.fittedGownSkirt && enclosedLeg(a) && enclosedLeg(b) && enclosedLeg(c)) continue;
    if (restored.linedBellGown && insideBellGown(a) && insideBellGown(b) && insideBellGown(c)) continue;
    // The opaque skirt covers the front of the thighs even when the knees bend.
    if (restored.linenNightgown && insideNightgownThigh(a) && insideNightgownThigh(b) && insideNightgownThigh(c)) continue;
    const upperBody = point.y > 1.10 || (point.y > .87 && Math.abs(point.x) > .17);
    // The long corset and high-waisted skirt overlap the usual upper/lower
    // split. Restore both sides of that seam and let the remaining cloth mask it.
    const restoredTorso = restored.upper && point.y > .92;
    const restoredArms = restored.arms && arms && (arms[ai] || arms[bi] || arms[ci]);
    // Gothic 02 rises in front of the thighs. The swinging train can cover
    // the backs of the knees, while the lower calves clear its hem.
    const openLeg = restored.openFrontSkirt && Math.abs(point.x) < .20 && point.y > .20 && point.y < .90
      && (point.z > 0 || point.y < .55);
    const openHip = (hipSkin && (hipSkin[ai] || hipSkin[bi] || hipSkin[ci]))
      || (restored.ribbonFlares && Math.max(a.y, b.y, c.y) > .956 && point.y < 1.045
        && !arms?.[ai] && !arms?.[bi] && !arms?.[ci]);
    const restoredSkin = Boolean(restoredTorso || restoredArms || openLeg || openHip)

      || (restored.skirt && point.y > .075 && point.y < 1.24)
      || (restored.feet && point.y < .16);
    const trouserSkin = trousers && Math.abs(point.x) < .24 && point.y > .085 && point.y < 1.11;
    const replaced = restoredSkin || trouserSkin || (upperBody ? top : bottom && point.y > .075);
    const openLacing = lacedBodice === "tucked" && showsTuckedLacingSkin(point, restored.fittedSkirt);
    if (!openLacing && !replaced) {
      // Each donor triangle has the same distance to the original cut across outfits.
      // Zero means untested. Query only when an outfit needs this triangle.
      baselineMatches ??= baselineTriangleMatches(full, original.geometry);
      const triangle = i / 3;
      if (baselineMatches[triangle] === 0) {
        if (baseline === undefined) baseline = bodySurface(original.geometry) ?? null;
        baselineMatches[triangle] = baseline?.closestPointToPoint(point, hit, baselineDistance, baselineDistance) ? 1 : -1;
      }
      if (baselineMatches[triangle] < 0) continue;
    }
    // A strap or neckline can cross the middle of a skin triangle. Keep the
    // skin at that edge unless the fabric covers the face and its corners.
    // Keep the exposed torso intact through pose changes at the skirt waist.
    // The rebuilt vest's narrow edges can expose parts of an otherwise masked
    // triangle as the actor moves. Leave skin under these edges and still mask
    // it against any separately equipped layer.
    // The strapless rim can reveal the upper torso when Vesper turns or leans.
    // A lowered waistband also exposes the bottom of the rear opening during a step.
    const ruffledRim = ruffledWaist && (Math.max(a.y, b.y, c.y) >= 1.15
      || (ruffledWaist === "tucked" && restored.fittedSkirt && point.y > 1.11 && point.z < -.025 && Math.abs(point.x) < .04));
    const isCovered = openHip && coveredHip ? coveredHip
      : openLeg && coveredWithoutSkirt ? coveredWithoutSkirt
      : coveredWithoutCorset && (ruffledRim || strapOpening?.(point)) ? coveredWithoutCorset
      : coveredOpenings && opening?.(point) ? coveredOpenings
      : coveredShoulder && isLacedShoulder(point) ? coveredShoulder : restoredTorso && !restoredArms ? coveredTorso : covered;
    // The stock bodice can move independently of the short skirt at its waistband.
    const openWaist = restored.shortSkirt && !top && point.y > 1.035 && point.y < 1.14;
    const canMask = !openLacing && !openWaist && replaced;
    if (canMask && (trousers?.(point, a, b, c) || isCovered(point, a, b, c, restoredSkin || (upperBody && checkTopEdges)))) continue;
    if (cloth) cloth[i / 3] = canMask ? CHECK_UNDERWEAR : KEEP_SKIN;
    if (canMask && coveredUnderwear?.(point, a, b, c)) continue;
    fittedIndex.array[visible++] = ai;
    fittedIndex.array[visible++] = bi;
    fittedIndex.array[visible++] = ci;
  }
  if (cloth && cache?.clothByWaist) rememberMask(cache.clothByWaist, cache.waist, cloth, WARDROBE_WAIST_OPTIONS.length);
  finish(visible);
  baseline?.geometry.dispose();
}

export function prepareWardrobeGarments(
  root: Object3D, sources: readonly WardrobeGarmentSource[], fullBody?: Object3D, corset?: StandaloneCorset,
  removedClothing: readonly WardrobeRemoval[] = [],
) {
  const original = getWardrobeActorBody(root);
  if ((!sources.length && !corset && !removedClothing.length) || !original) return;
  const full = isWardrobeBodyDonor(fullBody, original.skeleton) ? fullBody.geometry : undefined;
  const stock: { part: Object3D; piece: ClothingPiece }[] = [];
  root.traverse(part => {
    const piece = clothingPieceFor(part);
    if (piece) stock.push({ part, piece });
  });
  // A cut outfit cannot safely expose its skin when its body donor is unavailable.
  const removals = removedClothing.filter(slot => (full || !removalNeedsVillagerBody(slot))
    && (((slot === "top" || slot === "skirt") && removedClothing.includes("dress"))
      || wardrobeRemovalPieces[slot].some(piece => stock.some(part => part.piece === piece))));
  const exposesTop = removals.includes("top") || removals.includes("corset");
  const exposesBottom = removals.includes("skirt") || removals.includes("village-skirt");
  const removeSleeves = Boolean(full) && removedClothing.includes("sleeves");
  const shortSkirt = sources.some(({ item }) => isShortSkirt(item.id));
  const restored: RestoredSkin = {
    upper: exposesTop,
    arms: removals.includes("dress") || (removeSleeves && (removals.includes("sleeves") || sources.some(({ item }) => item.detachableSleeves))),
    skirt: exposesBottom || removals.includes("underskirt") || shortSkirt,
    shortSkirt,
    fittedSkirt: shortSkirt || sources.some(({ item }) => item.id.startsWith("gothic-skirt-")),
    openFrontSkirt: sources.some(({ item, authoredFit }) => item.id === "gothic-skirt-02" && !authoredFit),
    feet: removals.includes("shoes") || sources.some(({ item }) => item.slot === "shoes" && item.preserveSkin),
    gownSleeves: false,
    linenNightgown: false,
  };
  const restoresBody = restored.upper || restored.arms || restored.skirt || restored.feet || restored.openFrontSkirt;
  const replacements = new Set<ClothingPiece>(removals.flatMap(slot => wardrobeRemovalPieces[slot]));
  const group = new Group();
  group.name = "fitting-room-garments";
  const materials = new Map<ClothingPiece, { base: Color; color: Color; accent: boolean; tennisDye?: { value: number } }[]>();
  const swimwearAtlases = new Map<string, MeshStandardMaterial>();
  const utilityBeltLeather: { itemId: string; base: Color; color: Color }[] = [];
  const ownedMaterials = new Set<Material>();
  const fittedGarments: BufferGeometry[] = [];
  const fittedUnderwear: Partial<Record<"bra" | "briefs", Group>> = {};
  const tallSocks: SkinnedMesh[] = [];
  let villageBonnet: ReturnType<typeof prepareVillageBonnet>;
  let disposeVillageShoes: ReturnType<typeof prepareVillageShoes>;
  let villageBodySwap = false;
  let checkTopEdges = Boolean(corset);
  const fitVillageWaist = Boolean(corset?.authoredLacedBodice || corset?.sweetheartSkin);
  const shapes: SkinCover[] = [];
  const selectedSkirt: SkinnedMesh[] = [];
  let ridingWaist: SkinnedMesh | undefined;
  let gothicWaist = false;
  const shortSkirtSurfaces: MeshBVH[] = [];
  const fitOnlySurfaces: MeshBVH[] = [];
  const villageSkirtSurfaces: MeshBVH[] = [];
  const villageSkirtMeshes: SkinnedMesh[] = [];
  const villageBeltMeshes: SkinnedMesh[] = [];
  const tuckedSkirtSurfaces: MeshBVH[] = [];
  const fittedShapes = new Map<string, SkinCover[]>();
  // The Village body's bind-space coverage is fixed for the prepared actor.
  // Bundled outfits can change their source body indices with the fit.
  const fixedBody = original.name === "BODY_OUTFIT_CUT" && !original.geometry.getAttribute("_aven_coverage");
  let fittedMasks: Map<string, Uint32Array> | undefined;
  if (corset) {
    group.add(corset.group);
    for (const piece of wardrobeGarmentReplacements.top) replacements.add(piece);
  }
  let upperGarment = false, skirt = false, pants = false, skirtNeedsBriefs = false, hasDress = false;
  let tucksHair = false;
  let scalpCap = false;
  let skirtRadius: number | undefined;
  let disposeGownCuffs: (() => void) | undefined;
  let hoodedGown: ReturnType<typeof prepareHoodedGown>;
  for (const { item, scene, authoredFit } of sources) {
    if (replacesVillagerBody(item.slot) && !full?.getIndex()) continue;
    const fitTop = item.slot === "top" && item.piece === "shirt" && full ? prepareWardrobeTopFit(full, item.id, original.skeleton) : undefined;
    const garment = new Group();
    garment.name = `wardrobe-${item.id}`;
    garment.userData.clothingPiece = item.piece;
    const liningColors: Color[] = [];
    const garmentMeshes: SkinnedMesh[] = [];
    const isHoodedGown = item.id === HOODED_GOWN;
    const isTailoredDress = item.slot === "dress" && needsCloseDressFit(item.id);
    const dyeableBelt = ORIGINAL_DRESS_BELT_COLORS.has(item.id);
    const linenNightgown = item.id === LINEN_NIGHTGOWN;
    const ribbonGown = item.id === RIBBON_WAIST_GOWN;
    const courtDress = item.id === "medieval-04";
    const kaftan = /^medieval-kaftan-0[1-5]$/.test(item.id);
    const boundLinen = linenNightgown || ribbonGown;
    const bindingName = ribbonGown ? "CLOTH_MEDIEVAL_03_1_1" : LINEN_NIGHTGOWN_BINDING;
    const fitSleeves = isTailoredDress && prepareDressSleeves(original.skeleton, linenNightgown, full);
    let fabricColor: Color | undefined;
    for (const { part, lining } of wardrobeMeshCandidates({ item, scene }, removeSleeves)) {
      const mesh = bindWardrobeGarmentMesh(part, original.skeleton);
      if (!mesh) continue;
      if (item.id === "local-tennis-dress") {
        garment.userData.tennisContactPoses ??= part.parent?.userData.tennisContactPoses ?? part.userData.tennisContactPoses;
      }
      mesh.userData.clothingPiece = item.piece;
      if (lining) mesh.userData.wardrobeRole = "shorts";
      const cloneMaterial = (source: Material) => {
        const material = source.clone();
        shareSwimwearAtlas(swimwearAtlases, item.pbrAtlasSha256, material);
        const channel = tintChannel(source, mesh);
        if (isTailoredDress && !lining) restoreDressMaterial(material, item.id, channel, mesh.geometry.hasAttribute("uv"));
        if (item.id === "skirt-02" && channel === "fabric" && !lining && material instanceof MeshStandardMaterial && !material.map) {
          material.map = shortSkirtWeave();
        }
        ownedMaterials.add(material);
        if ("color" in material && material.color instanceof Color) {
          const base = material.color.clone();
          if (lining) liningColors.push(base);
          else if (channel === "fabric") fabricColor ??= base;
          if (dyeableBelt && channel !== "hardware" && /^(?:Belt|Bag)_FRONT_/.test(source.name)) {
            utilityBeltLeather.push({ itemId: item.id, base, color: material.color });
          } else if (!(item.dye && (channel === "hardware" || channel === "fixed"))
            && (!isHoodedGown || lining) && !(isTailoredDress && (channel === "hardware" || /(?:belt|bag)/i.test(source.name)))) {
            let palette = materials.get(item.piece);
            if (!palette) materials.set(item.piece, palette = []);
            const tennisDye = item.id === "local-tennis-dress" && material instanceof MeshStandardMaterial
              ? prepareTennisFabric(material) : undefined;
            palette.push({ base, color: material.color, accent: !lining && channel !== "fabric", tennisDye });
          }
        }
        return material;
      };
      mesh.material = Array.isArray(part.material) ? part.material.map(cloneMaterial) : cloneMaterial(part.material);
      if (item.id === "village-belt" && fitVillageWaist) villageBeltMeshes.push(mesh);
      garmentMeshes.push(mesh);
      garment.add(mesh);
    }
    if (!garmentMeshes.length) continue;
    if (ribbonGown) {
      for (const mesh of garmentMeshes) {
        if (mesh.name !== "CLOTH_MEDIEVAL_03_0_1" && mesh.name !== bindingName) continue;
        const shell = gownOuterSurface(mesh.geometry, "ribbon-panels");
        if (shell) {
          mesh.geometry = shell;
          fittedGarments.push(shell);
        }
      }
    }
    const trimSources = ribbonGown || courtDress
      ? new Map(garmentMeshes.map(mesh => [mesh.name, mesh.geometry])) : undefined;
    const kaftanSources = kaftan ? new Map(garmentMeshes.map(mesh => [mesh.name, mesh.geometry])) : undefined;
    if (item.id === "pants-01") {
      applyFrontLacedTrim(garment);
      const fabric = garmentMeshes.find(mesh => mesh.name === "CLOTH_PANTS_01_FABRIC");
      if (fabric && full && !Array.isArray(fabric.material) && fabric.material.userData.frontLacedTrimMask) {
        const fit = fitFrontLacing(fabric, full);
        if (fit) {
          fabric.geometry = fit;
          fittedGarments.push(fit);
        }
      }
    }
    if (item.id === "pants-04") {
      restored.ribbonFlares = true;
      fittedGarments.push(...fitRibbonFlares(garmentMeshes));
    }
    if (item.id === "pants-01" || item.id === "pants-02") restored.lacedTrousers = item.id;
    if (item.id === "pants-03") restored.openWaistLacing = garmentMeshes.some(mesh => mesh.geometry.userData.openWaistLacing === true);
    if (item.id === "bracer-01") fittedGarments.push(...fitThreeBuckleBracer(garmentMeshes));
    if (item.id === "local-wave-wedges" && full && fullBody instanceof SkinnedMesh) {
      const fit = fitWedgeStraps(garmentMeshes, fullBody);
      if (fit) {
        for (const post of fit.posts) garment.add(post);
        fittedGarments.push(...fit.geometries);
      }
    }
    const fitShortSkirt = item.slot === "skirt" && full ? prepareShortSkirtFit(item.id, full,
      garmentMeshes.find(mesh => mesh.userData.wardrobeRole === "shorts")?.geometry) : undefined;
    if (item.villageNode) {
      villageBodySwap ||= replacesVillagerBody(item.slot);
      if (item.slot === "hat") villageBonnet = prepareVillageBonnet(garment.getObjectByName(item.villageNode));
      if (item.slot === "shoes") disposeVillageShoes = prepareVillageShoes(garment);
    }
    if (item.slot === "hat") {
      tucksHair ||= Boolean(item.tucksHair);
      scalpCap ||= Boolean(item.scalpCap);
    }
    if (item.id === "socks-04") tallSocks.push(...garmentMeshes);
    const skirtBody = full && item.slot === "skirt" && item.id.startsWith("gothic-skirt-") ? bodySurface(full) : undefined;
    const skirtSurfaces = skirtBody ? garmentMeshes.filter(isFabric).flatMap(mesh => bodySurface(mesh.geometry) ?? []) : [];
    const fitSkirt = skirtBody && skirtSurfaces.length ? prepareGothicSkirtFit(skirtBody, skirtSurfaces, item.id, original.skeleton, authoredFit) : undefined;
    const sockBody = item.slot === "socks" && restored.feet && full ? bodySurface(full) : undefined;
    const fitSocks = sockBody && prepareShoelessSockFit(sockBody);
    const fitDress = isTailoredDress && full && !isHoodedGown && !kaftan
      ? prepareCloseDressFit(full, original.skeleton, item.id) : undefined;
    if (fitDress && (usesLongGownFit(item.id) || item.id === LACED_LINEN_DRESS)) root.userData.longGown = true;
    for (const { geometry } of skirtSurfaces) geometry.dispose();
    for (const mesh of garmentMeshes) {
      const lining = mesh.userData.wardrobeRole === "shorts";
      const fit = fitTop ?? fitSkirt ?? fitSocks ?? (lining ? undefined : fitShortSkirt);
      const source = mesh.geometry;
      const raisedDetail = !Array.isArray(mesh.material)
        && (tintChannel(mesh.material, mesh) === "hardware" || /belt|bag|straps|laces/i.test(mesh.material.name));
      // Fitting the fabric can take it closer to the body, while the fasteners
      // and belts need to retain the space given by the authored layers.
      let fitted = fit?.(source) ?? (lining ? undefined : fitDress?.fit(source, mesh.name, raisedDetail));
      if (!lining && fitSleeves) fitted = fitSleeves(source, fitted, mesh.name === bindingName,
        item.id === LACED_LINEN_DRESS && mesh.name === LACED_LINEN_SHIRT);
      if (fitted) {
        if (fitShortSkirt && mesh.userData.wardrobePart === "fabric") rebuildShortSkirtFabricNormals(mesh.geometry, fitted);
        mesh.geometry = fitted;
        fittedGarments.push(fitted);
      }
      // Match the bundled High Collar's layer cleanup after fitting, so the
      // approved waist and long-skirt coordinates keep the same fit samples.
      if (item.id === "gothic-skirt-05" && !Array.isArray(mesh.material) && mesh.material.name === "MAT_GOTHIC_05_Fabric_0") {
        const waistband = highCollarSkirtWaistband(mesh.geometry, source);
        if (waistband) {
          mesh.geometry = waistband;
          fittedGarments.push(waistband);
        }
      }
    }
    fitDress?.dispose();
    if (full && item.piece === "armor") fittedGarments.push(...fitArmorContour(garmentMeshes, full, item.id));
    if (kaftanSources) {
      fittedGarments.push(...fitKaftanOuterTrim(garmentMeshes, kaftanSources));
      if (full) fittedGarments.push(...fitKaftanContour(garmentMeshes, full, item.id));
      fittedGarments.push(...fitKaftanFrontPanels(garmentMeshes, item.id));
      const sleeves = fitKaftanSleeves(garmentMeshes, kaftanSources);
      if (sleeves) {
        fittedGarments.push(...sleeves.geometries);
        disposeGownCuffs = sleeves.disposeCuffs;
      }
    }
    if (full && hasGownFit(item.id)) fittedGarments.push(...fitGownBodices(garmentMeshes, full));
    if (trimSources) fittedGarments.push(...fitGownTrim(garmentMeshes, trimSources));
    if (item.id === BELL_SLEEVE_GOWN) {
      const fit = fitBellSleeveGown(garmentMeshes);
      fittedGarments.push(...fit.geometries);
      disposeGownCuffs = fit.disposeCuffs;
      restored.linedBellGown = fit.lined;
    }
    if (item.id === LACED_LINEN_DRESS) fittedGarments.push(...fitLacedLinenLayers(garmentMeshes));
    if (courtDress) {
      const sleeves = rebuildCourtSleeves(garment);
      if (sleeves) {
        restored.gownSleeves = "court";
        fittedGarments.push(...sleeves);
      }
    }
    if (boundLinen) {
      const fabricName = ribbonGown ? "CLOTH_MEDIEVAL_03_2_0" : LINEN_NIGHTGOWN_FABRIC;
      const fabric = garmentMeshes.find(mesh => mesh.name === fabricName);
      const binding = garmentMeshes.find(mesh => mesh.name === bindingName);
      if (fabric && binding) {
        restored.linenNightgown = linenNightgown;
        restored.gownSleeves ||= ribbonGown;
        const cuffs = ribbonGown && fitRibbonCuffs(binding, fabric);
        if (cuffs) {
          binding.geometry = cuffs;
          fittedGarments.push(cuffs);
        }
        const fit = fitBoundGownHem(binding.geometry, fabric.geometry, ribbonGown ? .162 : .196);
        if (fit) {
          fabric.geometry = fit.skirt;
          binding.geometry = fit.binding;
          fittedGarments.push(fit.skirt, fit.binding);
        }
      }
    }
    if (Object.hasOwn(dressLayers, item.id)) {
      fittedGarments.push(...fitDressUnderlayers(garmentMeshes, item.id as keyof typeof dressLayers));
    }
    if (hasGownFit(item.id) && item.id !== BELL_SLEEVE_GOWN) {
      const skirts = fitGownSkirts(garmentMeshes);
      fittedGarments.push(...skirts);
      restored.fittedGownSkirt = skirts.length > 0;
      if (skirts.length) root.userData.longGown = true;
    }
    if (isHoodedGown) {
      hoodedGown = prepareHoodedGown(garmentMeshes.filter(mesh => mesh.userData.wardrobeRole !== "shorts"), original.skeleton);
      restored.gownSleeves = Boolean(hoodedGown);
      if (hoodedGown?.laces) garment.add(hoodedGown.laces);
    }
    if ((isHoodedGown && hoodedGown) || item.id === LACED_LINEN_DRESS) {
      const cuffs = garmentMeshes.filter(mesh => isHoodedGown
        ? mesh.name.startsWith("CLOTH_MEDIEVAL_05_") && mesh.geometry.hasAttribute("color")
        : mesh.name === LACED_LINEN_SHIRT && fittedGarments.includes(mesh.geometry));
      disposeGownCuffs = fitHangingCuffs(cuffs, isHoodedGown ? .46 : .30);
    }
    if (skirtBody) {
      const lining = item.id === "gothic-skirt-01" ? seatHandkerchiefSkirtPanels(garmentMeshes, skirtBody)
        : item.id === "gothic-skirt-03" ? seatRuffledSkirtLining(garmentMeshes, skirtBody) : undefined;
      if (lining) fittedGarments.push(lining);
    }
    // Build coverage from the completed layers, including any inner-panel fit.
    for (const mesh of garmentMeshes) {
      const lining = mesh.userData.wardrobeRole === "shorts";
      const coversRestoredSkin = restoresBody && (coversSkin.has(item.piece) || (restored.arms && item.piece === "coat"));
      // The short skirt can swing clear of either thigh. Its shell can fit
      // corset hems and hardware, but cannot reliably occlude skin in motion.
      const masksSkin = !item.preserveSkin && !fitShortSkirt && (replacesVillagerBody(item.slot) || coversRestoredSkin);
      const fitsBodice = fitShortSkirt && !lining && corset?.fitSkirt && !corset.sweetheartSkin;
      const fitsHardware = item.slot === "skirt" && !lining && !fitSkirt && !fitShortSkirt && corset?.fitTuckedHardware;
      if ((masksSkin || fitsBodice || fitsHardware) && isFabric(mesh)) {
        const surface = bodySurface(mesh.geometry);
        if (surface) {
          if (masksSkin) shapes.push({ surface, piece: item.piece, opening: shirtOpenings.get(item.id) });
          else fitOnlySurfaces.push(surface);
          if (fitsBodice) shortSkirtSurfaces.push(surface);
          if (item.id === "village-skirt" && fitVillageWaist) {
            villageSkirtSurfaces.push(surface);
            villageSkirtMeshes.push(mesh);
          }
          if (fitsHardware) tuckedSkirtSurfaces.push(surface);
        }
      }
      // A low bell sleeve does not make the skirt wider. Measure the kaftan's
      // body panels so its cuffs do not force the hands away from the hips.
      if ((item.slot === "skirt" || item.slot === "dress") && !(kaftan && mesh.name.includes("_SLEEVE_"))) {
        const position = mesh.geometry.getAttribute("position"), point = new Vector3();
        for (let i = 0; i < position.count; i++) {
          point.fromBufferAttribute(position, i);
          if (point.y > .73 && point.y < 1.04) skirtRadius = Math.max(skirtRadius ?? 0, Math.abs(point.x));
        }
      }
    }
    if (corset && item.id === "pants-05") {
      ridingWaist = garmentMeshes.find(mesh => mesh.name === "CLOTH_PANTS_05_FABRIC" && isFabric(mesh));
    }
    if (item.slot === "skirt" && (fitShortSkirt || fitSkirt)) {
      selectedSkirt.push(...garmentMeshes.filter(mesh => mesh.userData.wardrobeRole !== "shorts"));
      gothicWaist = Boolean(fitSkirt);
    }
    skirtBody?.geometry.dispose();
    sockBody?.geometry.dispose();
    checkTopEdges ||= item.slot === "top" || item.id === "local-tennis-dress" || Boolean(item.outfit);
    if (fabricColor) for (const color of liningColors) color.copy(fabricColor);
    if (courtDress || item.id === "pants-04") matchGarmentPanelDyes(garment, fittedGarments);
    group.add(garment);
    if (item.slot === "bra" || item.slot === "briefs") fittedUnderwear[item.slot] = garment;
    for (const piece of wardrobeReplacedPieces(item)) replacements.add(piece);
    upperGarment ||= item.slot === "top" || item.slot === "dress";
    pants ||= item.slot === "pants";
    skirt ||= item.slot === "skirt" || item.slot === "dress";
    hasDress ||= item.slot === "dress";
    skirtNeedsBriefs ||= skirtUsesUnderwear(item.id);
  }
  const swimWrap = group.getObjectByName("wardrobe-vesper-swim-03-skirt");
  if (swimWrap && fittedUnderwear.briefs) fittedGarments.push(...fitSwimWrap(swimWrap, fittedUnderwear.briefs));
  let villageTuckedWaist: ReturnType<typeof prepareLacedBodiceVillageWaist> | undefined;
  if (shortSkirtSurfaces.length) corset?.fitSkirt?.(shortSkirtSurfaces);
  else if (fitVillageWaist && corset?.fitSkirt) {
    const stockSkirt = !replacements.has("skirt")
      ? root.getObjectByName("CLOTH_BOTTOM_SKIRT") : undefined;
    const stockSurfaces: MeshBVH[] = [];
    stockSkirt?.traverse(part => {
      if (!(part instanceof SkinnedMesh) || Array.isArray(part.material) || part.material.name !== "MAT_ClothLower") return;
      const index = part.geometry.getIndex();
      const { start, count } = part.geometry.drawRange;
      if (index && count > 0 && start < index.count) villageSkirtMeshes.push(part);
    });
    const explicitSkirt = villageSkirtSurfaces.length > 0;
    const cache = full && corset.villageWaistSource && villageSkirtMeshes.length === 1
      ? villageWaistFit(corset.villageWaistSource, full, villageSkirtMeshes[0].geometry, explicitSkirt)
      : undefined;
    if (!villageSkirtSurfaces.length && !cache?.adjustments) {
      for (const mesh of villageSkirtMeshes) {
        const surface = bodySurface(mesh.geometry);
        if (surface) stockSurfaces.push(surface);
      }
    }
    const villageSkirt = villageSkirtSurfaces.length ? villageSkirtSurfaces : stockSurfaces;
    if (villageSkirt.length || cache?.adjustments) {
      if (!replacements.has("belt")) root.getObjectByName("ACC_BELT")?.traverse(part => {
        if (part instanceof SkinnedMesh) villageBeltMeshes.push(part);
      });
      corset.fitSkirt(villageSkirt, { hasBelt: villageBeltMeshes.some(mesh => mesh.visible) }, cache);
      villageTuckedWaist = prepareLacedBodiceVillageWaist(
        villageSkirtMeshes, villageBeltMeshes, corset.sweetheartSkin);
      // Belts and other layers can affect coverage without changing the
      // waistband samples. Share masks only for the original Laced cases.
      if (cache && corset.authoredLacedBodice && fixedBody && !removedClothing.length
        && (!sources.length || (sources.length === 1 && sources[0].item.id === "village-skirt" && explicitSkirt))) {
        const sourceBody = captureSurface(original.geometry);
        if (!cache.skin || !sameSurface(cache.skin.original, sourceBody)) {
          cache.skin = { original: sourceBody, masks: new Map() };
        }
        fittedMasks = cache.skin.masks;
      }
    }
    for (const { geometry } of stockSurfaces) geometry.dispose();
  }
  if (tuckedSkirtSurfaces.length) corset?.fitTuckedHardware?.(tuckedSkirtSurfaces);
  for (const { geometry } of fitOnlySurfaces) geometry.dispose();
  const ruffledTucked = corset?.group.getObjectByName("CLOTH_CORSET_TUCKED");
  const corsetScope = corset?.group ?? (!replacements.has("corset") ? root : undefined);
  const skirtCloth = ridingWaist ? [ridingWaist] : selectedSkirt.filter(isFabric);
  let layeredBelt: SkinnedMesh | undefined;
  if (corset?.layeredVillageTuck && full && original.name === "BODY_OUTFIT_CUT" && !skirtCloth.length) {
    const outer = group.getObjectByName("wardrobe-village-skirt")?.getObjectByName("CLOTH_BOTTOM_SKIRT")
      ?? (!replacements.has("skirt") && root.getObjectByName("CLOTH_BOTTOM_SKIRT"));
    const belt = group.getObjectByName("wardrobe-village-belt")?.getObjectByName("ACC_BELT")
      ?? (!replacements.has("belt") && root.getObjectByName("ACC_BELT"));
    if (outer instanceof SkinnedMesh && belt instanceof SkinnedMesh
      && outer.geometry.index && outer.geometry.drawRange.count > 0
      && belt.geometry.index && belt.geometry.drawRange.count > 0) {
      // The skirt supplies motion. Both original contours constrain the tucked panels.
      skirtCloth.push(outer, belt);
      layeredBelt = belt;
    }
  }
  const waistFit = layeredBelt ? "village" : ridingWaist ? "riding" : gothicWaist;
  const tuck = corsetScope && full ? prepareSkirtCorsetFit(corsetScope, skirtCloth, full, waistFit) : undefined;
  if (skirtCloth.length && corset?.fitTuckedHardware) {
    // Test the buckle against the unchanged waistband after seating the corset.
    const panels = skirtCloth.flatMap(mesh => bodySurface(mesh.geometry) ?? []);
    corset.fitTuckedHardware(panels);
    for (const panel of panels) panel.geometry.dispose();
  }
  let villageBelt: { mesh: SkinnedMesh; original: BufferGeometry; tucked: BufferGeometry } | undefined;
  if (layeredBelt && tuck) {
    const original = layeredBelt.geometry;
    const tucked = easeVillageBelt(original);
    if (tucked) {
      villageBelt = { mesh: layeredBelt, original, tucked };
      fittedGarments.push(tucked);
    }
  }
  if (ruffledTucked?.userData.ruffledSourceFit === true && (
    group.getObjectByName("wardrobe-village-skirt")
    || (original.name === "BODY_OUTFIT_CUT" && !replacements.has("skirt") && root.getObjectByName("CLOTH_BOTTOM_SKIRT"))
  )) {
    const belt = !replacements.has("belt") && root.getObjectByName("ACC_BELT");
    if (belt instanceof SkinnedMesh) {
      const original = belt.geometry;
      const tucked: BufferGeometry = original.clone();
      const position = tucked.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), depth = position.getZ(i) - .025;
        const radius = Math.hypot(x, depth);
        if (!radius) continue;
        const rear = MathUtils.smoothstep(-depth / radius, -.50, .36);
        const room = rear * MathUtils.lerp(.003, .016, MathUtils.smoothstep(y, 1.099, 1.131));
        position.setXYZ(i, x * (1 + room / radius), y, .025 + depth * (1 + room / radius));
      }
      tucked.computeBoundingBox();
      tucked.computeBoundingSphere();
      villageBelt = { mesh: belt, original, tucked };
      fittedGarments.push(tucked);
    }
    const waistband = belt ? 1.113 : 1.096;
    const waistFade = belt ? 1.139 : 1.119;
    // Roll the lower side and rear panels under the Village waistband.
    ruffledTucked.traverse(mesh => {
      if (!(mesh instanceof SkinnedMesh)) return;
      const fitted = mesh.geometry.clone();
      const position = fitted.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), depth = position.getZ(i) - .025;
        const radius = Math.hypot(x, depth);
        if (!radius || y >= waistFade) continue;
        const rear = MathUtils.smoothstep(-depth / radius, -.49, .36);
        const inset = .027 * rear * (1 - MathUtils.smoothstep(y, waistband, waistFade));
        const scale = 1 - inset / radius;
        position.setX(i, x * scale);
        position.setZ(i, .025 + depth * scale);
      }
      fitted.computeBoundingBox();
      fitted.computeBoundingSphere();
      mesh.geometry = fitted;
      fittedGarments.push(fitted);
    });
  }
  if (!group.children.length && !replacements.size) return;
  const collarBraid = !tucksHair && group.getObjectByName("wardrobe-top-03")
    ? root.getObjectByName("Village_Braid_01") ?? root.getObjectByName("HAIR_HAIR20") : undefined;
  let restoreBraid: ReturnType<typeof fitVillageBraidOverCollar>;
  // The High Collar's over fit encloses Vesper's entire Village belt.
  const coveredBelt = corset?.updateShoulders
    ? group.getObjectByName("wardrobe-village-belt") ?? (replacements.has("belt") ? undefined : root.getObjectByName("ACC_BELT"))
    : undefined;
  const beltWasVisible = coveredBelt?.visible;
  const top = Boolean(corset) || upperGarment;
  const bottom = skirt || pants;
  const body = (top || bottom || restoresBody) && full && fullBody instanceof SkinnedMesh ? bindWardrobeGarmentMesh(fullBody, original.skeleton) : undefined;
  const stockBodice = stock.some(({ piece }) => (piece === "corset" || piece === "shirt") && !replacements.has(piece));
  const bra = (exposesTop || Boolean(corset)) && !upperGarment && !stockBodice && (!corset || corset.underbust);
  const tennisDress = hasDress && group.getObjectByName("wardrobe-local-tennis-dress");
  const briefs = !restored.linedBellGown && !restored.fittedGownSkirt && (tennisDress ? "under-tennis-dress" : hasDress ? "under-dress"
    : skirtNeedsBriefs ? "under-skirt" : exposesBottom && !bottom && "standalone");
  // A fitted panel and its procedural fallback must never draw on the same skin.
  const stockBra = bra && !fittedUnderwear.bra;
  const stockBriefs = fittedUnderwear.briefs ? false : briefs;
  const underwear = body && (stockBra || stockBriefs) ? prepareWardrobeUnderwear(body, { bra: stockBra, briefs: stockBriefs }) : undefined;
  if (fittedUnderwear.briefs) fittedUnderwear.briefs.visible = Boolean(body && (briefs || (skirt && !pants)));
  const restoreBriefSkin = fittedUnderwear.briefs?.visible
    ? preparePointedBriefSkin(original.material, fittedUnderwear.briefs.name) : undefined;
  const braShapes = new Map<Group, { surfaces: MeshBVH[]; covers: TriangleCoverage }>();
  function underwearSurfaces(piece?: Group) {
    const surfaces: MeshBVH[] = [];
    piece?.traverse(mesh => {
      if (!(mesh instanceof SkinnedMesh) || Array.isArray(mesh.material) || mesh.material.userData.color_slot !== "fabric") return;
      const surface = bodySurface(mesh.geometry);
      if (surface) surfaces.push(surface);
    });
    return surfaces;
  }
  function activeBraCoverage(bra?: Group) {
    if (!bra) return;
    const cached = braShapes.get(bra);
    if (cached) return cached.covers;
    const style = bra === underwear?.bra ? "classic" : "push-up";
    const surfaces = underwearSurfaces(bra);
    const covered = prepareWardrobeCoverage(surfaces, 0, 1);
    // The moving binding can reveal skin even when all three corners
    // intersect its outer lip in the bind pose.
    const covers: TriangleCoverage = (center, a, b, c) => covered(center, a, b, c, true)
      && insideBraNeckline(style, a) && insideBraNeckline(style, b) && insideBraNeckline(style, c);
    braShapes.set(bra, { surfaces, covers });
    return covers;
  }
  if (underwear) group.add(underwear.group);
  if (body && full) {
    body.name = "fitting-room-body";
    const wedgeFit = body.morphTargetDictionary?.WedgeFootFit;
    if (wedgeFit !== undefined && body.morphTargetInfluences && group.getObjectByName("wardrobe-local-wave-wedges")) {
      body.morphTargetInfluences[wedgeFit] = 1;
    }
    body.material = original.material;
    body.geometry = full.clone();
    smoothUnderarmSkin(body.geometry, full, !corset && !stock.some(({ piece }) => piece === "corset" && !replacements.has(piece)));
    body.geometry.setIndex(new BufferAttribute(new Uint32Array(full.getIndex()!.count), 1));
    group.add(body);
  }
  // Actor-local masks fit all selectable waist and underwear combinations. Shared
  // Laced masks keep their separate bound across actors.
  const maskLimit = fittedMasks ? MAX_SHARED_FITTED_MASKS
    : WARDROBE_WAIST_OPTIONS.length * (underwear?.bra ? 3 : 1) * (underwear?.briefs ? 2 : 1);
  if (fixedBody && body && (corset || underwear)) fittedMasks ??= new Map();
  // The same outer clothing can be reused across underwear styles.
  const clothByWaist = fixedBody && underwear ? new Map<string, Uint8Array>() : undefined;
  if (skirt) root.userData.skirtHandRoom = MathUtils.clamp((skirtRadius ?? .23) - .23, 0, .12);
  else if (pants) root.userData.skirtHandRoom = 0;
  root.add(group);
  let maskedWaist: string | undefined;
  let maskedBra: BraStyle | undefined;
  let maskedBriefs: BriefsStyle | undefined;
  let socksFitted = false;
  return {
    tucksHair,
    hood: hoodedGown ? group.getObjectByName(`wardrobe-${HOODED_GOWN}`) : undefined,
    scalpCap,
    apply(look: CharacterLook) {
      if (collarBraid?.visible && !restoreBraid) restoreBraid = fitVillageBraidOverCollar(collarBraid);
      const corsetWaist = look.corset?.waist ?? look.wardrobe?.waist ?? "tucked";
      const waist = `${corset ? corsetWaist : look.wardrobe?.waist ?? "original"}:${look.overEase}`;
      const braEnabled = look.bra ?? (restored.upper && !corset);
      if (fittedUnderwear.bra) fittedUnderwear.bra.visible = Boolean(body && bra && braEnabled);
      const showBra = Boolean(underwear?.bra) && braEnabled;
      const braStyle = showBra ? look.appearance.bra_style ?? "classic" : undefined;
      const activeBra = underwear?.setBraStyle(braStyle);
      const briefsStyle = underwear?.setBriefsStyle(look.appearance.briefs_style ?? "briefs");
      corset?.apply(corsetWaist, look.overEase);
      villageTuckedWaist?.apply(corsetWaist === "tucked");
      if (villageBelt) villageBelt.mesh.geometry = corsetWaist === "tucked" ? villageBelt.tucked : villageBelt.original;
      villageBonnet?.setBowVisible(!look.removedClothing.includes("bonnet-bow"));
      for (const { part, piece } of stock) if (replacements.has(piece)) part.visible = false;
      if (coveredBelt) coveredBelt.visible = Boolean(beltWasVisible) && corsetWaist === "tucked";
      if (tallSocks.length && !socksFitted) {
        const skirt: MeshBVH[] = [];
        root.traverseVisible(part => {
          if (!(part instanceof SkinnedMesh) || clothingPieceFor(part) !== "skirt" || !isFabric(part)
            || Array.isArray(part.material) || part.material.opacity < .99 || part.material.alphaTest > 0) return;
          const surface = bodySurface(part.geometry);
          if (surface) skirt.push(surface);
        });
        const fit = prepareSockSkirtFit(skirt);
        for (const mesh of tallSocks) {
          const geometry = fit?.(mesh.geometry);
          if (!geometry) continue;
          mesh.geometry = geometry;
          fittedGarments.push(geometry);
        }
        for (const { geometry } of skirt) geometry.dispose();
        socksFitted = true;
      }
      if (body && full && (maskedWaist !== waist || maskedBra !== braStyle || maskedBriefs !== briefsStyle)) {
        const maskKey = `${waist}:${braStyle ?? "off"}:${briefsStyle ?? "off"}`;
        let surfaces = fittedShapes.get(waist);
        if ((corset || restoresBody || villageBodySwap) && !surfaces && !fittedMasks?.has(maskKey)) {
          const fittedSurfaces: SkinCover[] = [];
          const addSurface = (part: Object3D, piece: ClothingPiece) => {
            if (!(part instanceof SkinnedMesh) || !isFabric(part)) return;
            const surface = bodySurface(part.geometry);
            if (surface) fittedSurfaces.push({ surface, piece,
              opening: part.userData.rebuiltUnderbust === true ? isUnderbustOpening : undefined });
          };
          // This fitted shell is worn over the full chest and armholes.
          if (corset && !corset.sweetheartSkin) corset.group.traverseVisible(part => addSurface(part, "corset"));
          if (restoresBody || villageBodySwap) {
            for (const { part, piece } of stock) {
              if (!coversSkin.has(piece) && !(restored.arms && piece === "coat")) continue;
              let ancestor: Object3D | null = part;
              while (ancestor?.visible) ancestor = ancestor.parent;
              if (!ancestor) addSurface(part, piece);
            }
          }
          fittedShapes.set(waist, fittedSurfaces);
          surfaces = fittedSurfaces;
        }
        const visibleShapes = [...shapes, ...(surfaces ?? [])];
        const fit = corset?.group.getObjectByName(corsetWaist === "tucked" ? "CLOTH_CORSET_TUCKED" : "CLOTH_CORSET_OVER");
        const strapOpening = corset?.authoredLacedBodice ? isAuthoredLacedBodiceOpening
          : fit?.userData.preserveShoulderSkin === true ? isHighCollarOpening : undefined;
        const braCovers = activeBraCoverage(activeBra);
        const underwearCovers: TriangleCoverage | undefined = briefsStyle ? (center, a, b, c) =>
          (center.y < 1.05 && insideBriefs(briefsStyle, a, tennisDress ? "tennis" : hasDress) && insideBriefs(briefsStyle, b, tennisDress ? "tennis" : hasDress) && insideBriefs(briefsStyle, c, tennisDress ? "tennis" : hasDress))
          || Boolean(braCovers?.(center, a, b, c)) : braCovers;
        fitBodyMask(body, original, full, top, bottom, restored, visibleShapes,
          underwearCovers, checkTopEdges, corset?.group.userData.lacedBodiceStraps ? corsetWaist : undefined,
          strapOpening, ruffledTucked?.userData.ruffledSourceFit === true ? corsetWaist : undefined,
          fittedMasks && { masks: fittedMasks, key: maskKey, limit: maskLimit, clothByWaist, waist });
        maskedWaist = waist;
        maskedBra = braStyle;
        maskedBriefs = briefsStyle;
      }
      if (body) original.visible = false;
      underwear?.applyColors(piece => underwearColors(look, piece));
      const outfitColor = look.appearance.color !== "original" ? look.fabric : undefined;
      hoodedGown?.apply(hoodedGownColors(look), outfitColor, look.appearance.accent);
      for (const { itemId, color, base } of utilityBeltLeather) {
        const utilityBeltColor = look.appearance.item_colors?.[`${itemId}:belt`]?.color;
        color.copy(base);
        if (utilityBeltColor) color.set(utilityBeltColor);
      }
      for (const [piece, palette] of materials) {
        const dye = clothingColors(look, piece);
        const fabric = dye?.color ?? outfitColor;
        const trim = dye?.accent ?? look.appearance.accent;
        for (const { color, base, accent, tennisDye } of palette) {
          const tint = accent ? trim : fabric;
          if (tennisDye) tennisDye.value = tint ? 1 : 0;
          color.copy(base);
          if (tint) color.set(tint);
        }
      }
    },
    dispose() {
      group.removeFromParent();
      if (coveredBelt) coveredBelt.visible = Boolean(beltWasVisible);
      underwear?.dispose();
      restoreBriefSkin?.();
      body?.geometry.dispose();
      villageBonnet?.dispose();
      restoreBraid?.();
      disposeVillageShoes?.();
      tuck?.dispose();
      villageTuckedWaist?.dispose();
      if (villageBelt) villageBelt.mesh.geometry = villageBelt.original;
      for (const geometry of fittedGarments) geometry.dispose();
      disposeGownCuffs?.();
      hoodedGown?.dispose();
      for (const { surface } of shapes) surface.geometry.dispose();
      for (const { surfaces } of braShapes.values()) for (const { geometry } of surfaces) geometry.dispose();
      for (const surfaces of fittedShapes.values()) for (const { surface } of surfaces) surface.geometry.dispose();
      for (const material of ownedMaterials) material.dispose();
    },
  };
}
