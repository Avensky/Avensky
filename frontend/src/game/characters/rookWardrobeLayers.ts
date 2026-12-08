import { Bone, Matrix4, MeshStandardMaterial, Object3D, Skeleton, SkinnedMesh } from "three";
import { isCompleteRookDorian, ROOK_STARTER_PIECES } from "./rookDorian";
import { hasBindableRookOriginalOutfit } from "./rookOriginalOutfits";
import { getWardrobeGarment } from "./wardrobeGarments";
import { inspectGarmentClearance, type GarmentCollision } from "./rookGarmentClearance";
import { coverRookSkin } from "./rookWardrobeCoverage";
import { getRookLayer, ROOK_LAYER_FOCUS, rookLayerModelUrl, ROOK_TUCKED_HAIR_URL, type RookLayerPiece, type RookWardrobe } from "./rookWardrobe";

export type RookLayerSource = { id: string; scene: Object3D };
const tuckedHair = "rook-support:tucked-hair";
const coatlessShirts: Record<string, string> = {
  "dorian-original-01:shirt": "dorian-original-07:shirt",
  "dorian-original-03:shirt": "dorian-original-06:shirt",
  "dorian-original-04:shirt": "dorian-original-06:shirt",
  "dorian-original-05:shirt": "dorian-original-02:shirt",
};

/** The coat-specific native tops contain cut torsos and separate cuffs. */
/**
 * Match a selected dress shirt to its original, coat-cut counterpart when a
 * matching Dorian coat is worn. Dorian 06 is the full, uncropped reference;
 * Dorian 03/04 are the native assemblies authored with those coats.
 *
 * Do not globally scale the shirt: doing so would move its collar and cuffs
 * away from the actor's native bind and make the leather jacket fit worse.
 */
export function rookNativeShirtDonor(id: string, outer?: string): string {
  if (id === "dorian-original-06:shirt") {
    if (outer === "dorian-original-03:coat") return "dorian-original-03:shirt";
    if (outer === "dorian-original-04:coat") return "dorian-original-04:shirt";
  }
  if (id === "dorian-original-03:shirt" && outer === "dorian-original-03:coat") return id;
  if (id === "dorian-original-04:shirt" && outer === "dorian-original-04:coat") return id;
  // The full 06 shirt remains selected beneath the leather jacket; it must
  // pass a separate actual-mesh clearance review before declaring that pairing fitted.
  const full = coatlessShirts[id];
  return full && outer !== getRookLayer(id)?.donorOutfit + ":coat" ? full : id;
}

function sourcePiece(id: string, state: RookWardrobe) {
  return getRookLayer(rookNativeShirtDonor(id, state.slots.outer));
}

export function rookWardrobeHasHood(state?: RookWardrobe) {
  return getRookLayer(state?.slots.mantle)?.meshPiece.startsWith("hood-") ?? false;
}

export function rookLayerAssetRequests(state: RookWardrobe | undefined, kind: "garage" | "portrait") {
  const requests: { id: string; url?: string }[] = [];
  if (!state) return requests;
  for (const id of Object.values(state.slots)) {
    const piece = sourcePiece(id, state);
    if (piece?.source !== "base") requests.push({ id, url: piece && rookLayerModelUrl(piece, kind) });
    if (piece?.meshPiece.startsWith("hood-")) requests.push({ id: tuckedHair, url: ROOK_TUCKED_HAIR_URL });
  }
  return requests;
}

function layerMeshes(scene: Object3D, item: RookLayerPiece | undefined, hair: boolean) {
  const meshes: SkinnedMesh[] = [];
  scene.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    if (hair && mesh.name === "Rook_Tucked_Hair") meshes.push(mesh);
    if (item?.source === "original" && mesh.userData.originalOutfitId === item.donorOutfit
      && mesh.userData.rookOriginalOutfitPart && mesh.userData.clothingPiece === item.meshPiece) meshes.push(mesh);
    if (item?.source === "medieval") {
      // GLTFLoader puts the node extras on a Group when a material creates several primitives.
      let node: Object3D | null = mesh;
      while (node && node !== scene) {
        if (node.userData.rookLayer === item.meshPiece && node.userData.nativeRig === "rook-dorian-v1") { meshes.push(mesh); break; }
        node = node.parent;
      }
    }
  });
  return meshes;
}

const checked = new WeakMap<Object3D, WeakMap<Object3D, Map<string, boolean>>>();
function layerFits(base: Object3D, scene: Object3D, item: RookLayerPiece | undefined, hair: boolean) {
  const key = hair ? tuckedHair : item?.id;
  if (!key) return false;
  let bySource = checked.get(base);
  if (!bySource) checked.set(base, bySource = new WeakMap());
  let cache = bySource.get(scene);
  if (!cache) bySource.set(scene, cache = new Map());
  const previous = cache.get(key);
  if (previous !== undefined) return previous;
  const meshes = layerMeshes(scene, item, hair);
  let valid = false;
  if (item?.source === "original") {
    const outfit = getWardrobeGarment(item.donorOutfit);
    valid = Boolean(meshes.length && outfit && hasBindableRookOriginalOutfit(base, { item: outfit, scene }));
  } else if (meshes.length && (scene.getObjectByName("RookLayer")?.userData.characterId === "jules-okafor")) {
    base.updateWorldMatrix(true, true);
    scene.updateWorldMatrix(true, true);
    const baseFrame = base.matrixWorld.clone().invert(), sourceFrame = scene.matrixWorld.clone().invert();
    const rest = new Matrix4(), donor = new Matrix4();
    const bones = new Map<string, Bone>(), inverseBinds = new Map<string, Matrix4>();
    base.traverse(o => {
      if (o instanceof Bone) bones.set(o.name, o);
      if (o instanceof SkinnedMesh && o.userData.bodyPart && !inverseBinds.size)
        o.skeleton.bones.forEach((bone, index) => inverseBinds.set(bone.name, o.skeleton.boneInverses[index]));
    });
    const checkedSkins = new Set<Skeleton>();
    valid = meshes.every(mesh => {
      const g = mesh.geometry, skin = mesh.skeleton;
      if (!g.getAttribute("position")?.count || g.getAttribute("skinWeight")?.itemSize !== 4 || g.getAttribute("skinIndex")?.itemSize !== 4
        || g.getAttribute("skinWeight").count !== g.getAttribute("position").count || g.getAttribute("skinIndex").count !== g.getAttribute("position").count
        || !skin.bones.length || skin.bones.length !== inverseBinds.size || skin.bones.length !== skin.boneInverses.length) return false;
      if (checkedSkins.has(skin)) return true;
      checkedSkins.add(skin);
      return skin.bones.every((bone, i) => {
        const target = bones.get(bone.name), inverse = inverseBinds.get(bone.name);
        if (!target || !inverse || !inverse.elements.every((value, j) => Math.abs(value - skin.boneInverses[i].elements[j]) < .0001)) return false;
        rest.multiplyMatrices(baseFrame, target.matrixWorld);
        donor.multiplyMatrices(sourceFrame, bone.matrixWorld);
        return rest.elements.every((value, i) => Math.abs(value - donor.elements[i]) < .0001);
      });
    });
  }
  cache.set(key, valid);
  return valid;
}

export function resolveRookLayerSources(base: Object3D, state: RookWardrobe, kind: "garage" | "portrait",
  sourceFor: (url: string) => Object3D | undefined | null) {
  const layers: RookLayerSource[] = [], pending = new Set<string>();
  let unavailable = !isCompleteRookDorian(base);
  if (!unavailable) for (const { id, url } of rookLayerAssetRequests(state, kind)) {
    const scene = url ? sourceFor(url) : null;
    if (url && scene === undefined) { pending.add(url); continue; }
    if (!scene || !layerFits(base, scene, sourcePiece(id, state), id === tuckedHair)) { unavailable = true; continue; }
    layers.push({ id, scene });
  }
  return { layers, pendingUrls: [...pending], unavailable };
}

export function prepareRookLayers(root: Object3D, state: RookWardrobe, sources: readonly RookLayerSource[]) {
  if (!isCompleteRookDorian(root)) return;
  const donors = new Map(sources.map(({ id, scene }) => [id, scene]));
  const selected = Object.values(state.slots).map(id => ({ id, item: sourcePiece(id, state) }));
  const hasHood = rookWardrobeHasHood(state);
  // Verify the whole outfit before hiding any of the coherent fallback actor.
  if (selected.some(({ id, item }) => !item || (item.source !== "base" && (!donors.has(id) || !layerFits(root, donors.get(id)!, item, false))))
    || (hasHood && (!donors.has(tuckedHair) || !layerFits(root, donors.get(tuckedHair)!, undefined, true)))) return;
  const bones = new Map<string, Bone>();
  root.traverse(o => { if (o instanceof Bone) bones.set(o.name, o); });
  const palettes = new Map<Skeleton, Skeleton>();
  const dyeMeshes: { id: string; mesh: SkinnedMesh; original: MeshStandardMaterial[] }[] = [];
  const basePieces = new Map(selected.filter(({ item }) => item?.source === "base").map(({ id, item }) => [item!.meshPiece, id]));
  const record = (id: string, mesh: SkinnedMesh) => {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.every(m => m instanceof MeshStandardMaterial)) dyeMeshes.push({ id, mesh, original: materials as MeshStandardMaterial[] });
  };
  root.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || !ROOK_STARTER_PIECES.includes(mesh.userData.clothingPiece)) return;
    const id = basePieces.get(mesh.userData.clothingPiece);
    mesh.visible = Boolean(id);
    if (id) record(id, mesh);
  });
  const releaseCoverage = coverRookSkin(root, state, donors);
  const attach = (id: string, scene: Object3D, item?: RookLayerPiece) => {
    scene.updateWorldMatrix(true, true);
    const frame = scene.matrixWorld.clone().invert();
    for (const original of layerMeshes(scene, item, id === tuckedHair)) {
      const mesh = original.clone(false);
      let palette = palettes.get(original.skeleton);
      if (!palette) {
        palette = new Skeleton(original.skeleton.bones.map(bone => bones.get(bone.name)!),
          original.skeleton.boneInverses.map(inverse => inverse.clone()));
        palettes.set(original.skeleton, palette);
      }
      mesh.matrix.multiplyMatrices(frame, original.matrixWorld);
      mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.bind(palette, original.bindMatrix);
      mesh.visible = true; mesh.frustumCulled = false;
      mesh.userData = { ...mesh.userData, rookLayerId: id, ...(item ? { clothingPiece: ROOK_LAYER_FOCUS[item.slot] } : {}) };
      root.add(mesh);
      if (item) record(id, mesh);
    }
  };
  for (const { id, item } of selected) if (item && item.source !== "base") attach(id, donors.get(id)!, item);
  if (hasHood) {
    const originalHair = root.getObjectByName("Rook_Hair_Coat");
    if (originalHair) originalHair.visible = false;
    attach(tuckedHair, donors.get(tuckedHair)!);
  }
  // Developer-only: inspect the ACTOR'S attached, posed meshes on demand.
  // A manual rerun after raising an arm or taking the wheel samples that pose.
  let releaseFitAudit: (() => void) | undefined;
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("rookFitAudit")
    && state.slots.top === "dorian-original-06:shirt"
    && state.slots.outer === "rook-leather-jacket:coat") {
    const shirt: SkinnedMesh[] = [], jacket: SkinnedMesh[] = [];
    root.traverse(part => {
      if (!(part instanceof SkinnedMesh)) return;
      if (part.userData.rookLayerId === state.slots.top) shirt.push(part);
      if (part.userData.rookLayerId === state.slots.outer) jacket.push(part);
    });
    const audit = () => {
      let pairs: GarmentCollision[] = [];
      let error: string | undefined;
      try {
        if (!shirt.length || !jacket.length) throw new Error("Selected shirt and jacket were not attached");
        root.updateWorldMatrix(true, true);
        pairs = inspectGarmentClearance(shirt, jacket);
      } catch (cause) {
        error = cause instanceof Error ? cause.message : "Unknown clearance diagnostic error";
      }
      const collisions = pairs.filter(pair => pair.trianglesIntersect);
      const report = { shirt: state.slots.top, jacket: state.slots.outer,
        shirtMeshes: shirt.length, jacketMeshes: jacket.length,
        testedPairs: pairs.length, crossingPairs: collisions.length, collisions,
        ...(error ? { error } : {}) };
      root.userData.rookFitAudit = report;
      // Report only mesh names and counts; the licensed geometry stays local.
      console.info("[Rook wardrobe fit audit]", report);
      return report;
    };
    const inspector = window as Window & { __avenskyRookFitAudit?: typeof audit };
    inspector.__avenskyRookFitAudit = audit;
    releaseFitAudit = () => {
      if (inspector.__avenskyRookFitAudit === audit) delete inspector.__avenskyRookFitAudit;
    };
    audit();
  }
  return { hasHood, dispose: () => { releaseFitAudit?.(); releaseCoverage(); }, applyDyes(next?: RookWardrobe) {
    for (const { id, mesh, original } of dyeMeshes) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (let i = 0; i < materials.length; i++) {
        const mat = materials[i]; if (!(mat instanceof MeshStandardMaterial)) continue;
        const authored = original[i];
        const color = next?.dyes?.[id]?.[authored.userData.dyeChannel ?? "color"];
        mat.color.copy(authored.color);
        if (color) mat.color.set(color);
      }
    }
  } };
}
