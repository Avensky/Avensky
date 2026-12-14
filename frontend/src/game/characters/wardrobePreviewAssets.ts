import type { Object3D } from "three";
import { assetAvailable } from "../../assets/runtimeAssets";
import { fittedHairAsset, type CharacterLook } from "./characterCatalog";
import { fitsHairRig } from "./fittedHair";
import { tennisDressBodyUrl, tennisFittingBodyUrl } from "./fittedWardrobe/alphaAssets";
import { getHairSkeleton, getWardrobeActorBody, getWardrobeBodyDonor, isWardrobeBodyDonor, WARDROBE_BODY_DONOR_URLS } from "./wardrobeBody";
import { hasAuthoredLacedBodiceFit, hasBindableStandaloneCorset, rebuiltUnderbustPart } from "./standaloneCorset";
import { corsetModelUrls, corsetRenderChoice, isRebuiltHighCollarUrl, isRebuiltLacedBodiceUrl, isRebuiltUnderbustUrl, wardrobeModelUrls } from "./wardrobe";
import { hasBindableWardrobeGarment, removalNeedsVillagerBody, replacesVillagerBody, type WardrobeGarmentSource } from "./wardrobeGarmentFit";
import { getWardrobeGarment, hasWardrobeRevisionMesh, wardrobeGarmentModelUrl } from "./wardrobeGarments";
import { acceptsRookModel, rookDorianRoot } from "./rookDorian";
import { hasBindableRookOriginalOutfit, isRookOriginalOutfit } from "./rookOriginalOutfits";

import { resolveRookLayerSources, rookWardrobeHasHood, type RookLayerSource } from "./rookWardrobeLayers";

const [fittingBodyUrl, legacyBodyUrl] = WARDROBE_BODY_DONOR_URLS;

export type WardrobeAssetTier = "portrait" | "garage";
/** A missing entry is pending. A null entry is a settled failure. */
export type WardrobeAssetSources = Readonly<Partial<Record<string, Object3D | null>>>;
export type WardrobePreview = {
  look: CharacterLook;
  scene: Object3D;
  hairSource?: Object3D;
  garments: WardrobeGarmentSource[];
  rookLayers?: RookLayerSource[];
  garmentBody?: Object3D;
  corsetScene?: Object3D;
  corsetSet?: string;
};

/** A leased garage rig already supplies the base and every settled garment.
 * Continue just a late optional hairstyle; do not request a second portrait
 * body or downgrade to stock hair for the rest of the world session. */
export function resolveRetainedWardrobePreview(retained: WardrobePreview, sources: WardrobeAssetSources,
  previous?: WardrobePreview, hairFileUrl?: string) {
  const style = rookWardrobeHasHood(retained.look.rookWardrobe) ? undefined : fittedHairAsset(retained.look.character.id, retained.look.appearance.hair);
  const url = !retained.hairSource && style ? hairFileUrl ?? style.url : undefined;
  const hairScene = url ? assetAvailable(url) ? sources[url] : null : undefined;
  const mesh = style && hairScene ? hairScene.getObjectByName(style.mesh) : undefined;
  const hair = fitsHairRig(mesh, getHairSkeleton(retained.scene)) ? mesh : undefined;
  const preview = hair ? previous?.scene === retained.scene && previous.look === retained.look && previous.hairSource === hair
    ? previous : { ...retained, hairSource: hair } : retained;
  return { scene: retained.scene, pendingUrls: [] as string[], unavailable: false, preview,
    optionalHairUrl: url && hairScene === undefined ? url : undefined };
}

function isOutfitActor(scene: Object3D | null | undefined, bundledSet?: string) {
  if (scene === undefined) return true; // Request this candidate before trying a lower tier.
  if (!scene) return false;
  const body = getWardrobeActorBody(scene);
  if (!body || !isWardrobeBodyDonor(body, body.skeleton)) return false;
  // A donor-only or garment-only GLB may decode successfully without containing Vesper.
  if (!scene.getObjectByName("HEAD_FACE4")?.getObjectByProperty("type", "SkinnedMesh")
    || !scene.getObjectByName("CLOTH_BOTTOM_SKIRT")?.getObjectByProperty("type", "SkinnedMesh")) return false;
  return !bundledSet || hasBindableStandaloneCorset({ set: bundledSet, scene }, body.skeleton);
}

/** Resolve the next requests and the preview that can be displayed from the current sources. */
export function resolveWardrobePreview({
  preferredUrl, look, kind, villageKind, sources, previous, allowStockHair = false, hairFileUrl, topFileUrl,
}: {
  preferredUrl: string;
  look: CharacterLook;
  kind: WardrobeAssetTier;
  villageKind: WardrobeAssetTier;
  sources: WardrobeAssetSources;
  previous?: WardrobePreview;
  allowStockHair?: boolean;
  hairFileUrl?: string;
  topFileUrl?: string;
}) {
  // A candidate omitted from the verified release is already unavailable.
  // Resolve a shipped fallback without throwing inside the live scene.
  const sourceFor = (url: string) => assetAvailable(url) ? sources[url] : null;
  if (look.character.id === "jules-okafor") {
    let url: string | undefined = preferredUrl;
    const visited = new Set<string>();
    while (url && !visited.has(url)) {
      visited.add(url);
      const scene = sourceFor(url);
      if (scene === undefined) return { scene, pendingUrls: [url], optionalHairUrl: undefined, unavailable: false, preview: previous };
      if (scene && acceptsRookModel(url, scene)) {
        const skeleton = getHairSkeleton(scene);
        const style = skeleton && !rookWardrobeHasHood(look.rookWardrobe) ? fittedHairAsset(look.character.id, look.appearance.hair) : undefined;
        const hairUrl = style && (hairFileUrl ?? style.url);
        const loaded = hairUrl ? sourceFor(hairUrl) : undefined;
        const mesh = style && loaded ? loaded.getObjectByName(style.mesh) : undefined;
        const hairSource = fitsHairRig(mesh, skeleton) ? mesh : undefined;
        const pending = loaded === undefined ? hairUrl : undefined;
        const pendingUrls = pending && !allowStockHair ? [pending] : [];
        const optionalHairUrl = allowStockHair && (pending || loaded === null) ? hairUrl : undefined;
        const layers = look.rookWardrobe ? resolveRookLayerSources(scene, look.rookWardrobe, kind, sourceFor) : undefined;
        if (layers) pendingUrls.push(...layers.pendingUrls);
        const outfit = look.rookWardrobe ? undefined : getWardrobeGarment(look.garments?.dress);
        // A legacy fallback can display its own clothes immediately. Downloading a
        // native outfit for that skeleton cannot produce a compatible preview.
        const outfitUrl = outfit && isRookOriginalOutfit(outfit) && rookDorianRoot(scene)
          ? wardrobeGarmentModelUrl(outfit, kind) : undefined;
        const outfitScene = outfitUrl ? sourceFor(outfitUrl) : undefined;
        const outfitSource = outfit && outfitScene ? { item: outfit, scene: outfitScene } : undefined;
        const outfitFits = outfitSource && hasBindableRookOriginalOutfit(scene, outfitSource);
        if (outfitUrl && outfitScene === undefined) pendingUrls.push(outfitUrl);
        const unavailable = Boolean(layers?.unavailable) || Boolean(style && !pending && !hairSource && !allowStockHair)
          || Boolean(outfit && (!outfitUrl || (outfitScene !== undefined && !outfitFits)));
        const changing = previous?.scene === scene && previous.look.appearance.hair !== look.appearance.hair;
        // Keep an outfit already fitted to this rig on a failed try-on. During a
        // character switch, the previous preview can still be Vesper or legacy Rook.
        if (pendingUrls.length || (pending && changing) || (unavailable && previous?.scene === scene)) {
          return { scene, pendingUrls, optionalHairUrl, unavailable, preview: previous };
        }
        const garments = outfitSource && outfitFits ? [outfitSource] : [];
        const same = previous?.scene === scene && previous.garments.length === garments.length
          && previous.garments.every((source, index) => source.item.id === garments[index].item.id && source.scene === garments[index].scene);
        const nextLayers = layers && !layers.unavailable ? layers.layers : undefined;
        const priorLayers = previous?.rookLayers;
        const sameLayers = nextLayers === priorLayers || Boolean(nextLayers && priorLayers && nextLayers.length === priorLayers.length
          && nextLayers.every((source, i) => priorLayers[i].id === source.id && priorLayers[i].scene === source.scene));
        const preview: WardrobePreview = same && sameLayers && previous.look === look && previous.hairSource === hairSource ? previous
          : { look, scene, hairSource, garments: same ? previous.garments : garments, rookLayers: sameLayers ? priorLayers : nextLayers };
        return { scene, pendingUrls, optionalHairUrl, unavailable, preview };
      }
      // Decode success alone cannot promote an incomplete replacement actor.
      // Keep the current actor until the complete fallback is ready.
      url = __CHARACTER_MODEL_FALLBACKS__[url];
    }
    return { scene: null, pendingUrls: [], optionalHairUrl: undefined, unavailable: true, preview: previous };
  }
  const preferredPortrait = __VILLAGER_PORTRAIT_URL__;
  const portrait = preferredPortrait && sourceFor(preferredPortrait) === null
    ? __CHARACTER_MODEL_FALLBACKS__[preferredPortrait] ?? preferredPortrait : preferredPortrait;
  const original = __VILLAGER_MODEL_URL__;
  const originalVillage = kind !== villageKind && portrait && original !== portrait && sourceFor(portrait) === null ? original : null;
  // The Village layers live inside the actor. Resolve both roles to the same loaded scene.
  const villageUrl = (asset: string) => asset === preferredPortrait ? originalVillage ?? portrait ?? asset : asset;
  const bundles = wardrobeModelUrls(look.wardrobe, kind);
  let url = villageUrl(preferredUrl);
  let stockActor: string | undefined;
  if (bundles.includes(preferredUrl)) {
    const bundle = bundles.find(asset => isOutfitActor(sourceFor(asset), look.wardrobe?.set));
    if (bundle) url = bundle;
    else {
      const authoredPortrait = preferredPortrait && __CHARACTER_MODEL_FALLBACKS__[preferredPortrait];
      const stock = villageKind === "garage" ? [original, preferredPortrait, authoredPortrait]
        : [preferredPortrait, authoredPortrait, kind === "garage" ? original : null];
      stockActor = stock.find((asset): asset is string => Boolean(asset && isOutfitActor(sourceFor(asset))));
      if (!stockActor) return { scene: null, pendingUrls: [], unavailable: true, preview: previous };
      url = stockActor;
    }
  }
  const villageAssetKind = originalVillage ? kind : villageKind;
  const scene = sourceFor(url);
  const skeleton = scene ? getWardrobeActorBody(scene)?.skeleton : undefined;
  const corset = corsetRenderChoice(look);
  const corsetUrls = corsetModelUrls(corset, kind);
  const corsetUrl = corset && corsetUrls.find(asset => {
    if (scene && !skeleton) return false;
    const source = sourceFor(asset);
    if (!source) return source !== null;
    if (isRebuiltUnderbustUrl(asset) && !rebuiltUnderbustPart(source, corset.waist)) return false;
    if ((isRebuiltHighCollarUrl(asset) || isRebuiltLacedBodiceUrl(asset)) && !hasAuthoredLacedBodiceFit(source)) return false;
    return !skeleton || hasBindableStandaloneCorset({ scene: source, set: corset.set }, skeleton);
  });
  const removeSleeves = look.removedClothing.includes("sleeves");
  const garmentFits = (item: WardrobeGarmentSource["item"], source: Object3D) =>
    !scene || Boolean(skeleton && hasBindableWardrobeGarment({ item, scene: source }, skeleton, removeSleeves));
  const requested = Object.values(look.garments ?? {}).flatMap(id => {
    const item = getWardrobeGarment(id);
    if (!item) return [];
    const tier = item.villageNode ? villageAssetKind : kind;
    const preferred = (item.slot === "top" && topFileUrl) || (item.villageNode && stockActor) || wardrobeGarmentModelUrl(item, tier);
    if (!preferred) return [];
    const loaded = sourceFor(preferred);
    const brokenRevision = preferred === item.revisionUrl && loaded !== undefined
      && (!loaded || !hasWardrobeRevisionMesh(item, loaded) || !garmentFits(item, loaded));
    const url = (brokenRevision ? wardrobeGarmentModelUrl(item, tier, { useRevision: false }) : undefined) ?? villageUrl(preferred);
    const source = sourceFor(url);
    const rejected = url === item.revisionUrl ? brokenRevision : Boolean(source && !garmentFits(item, source));
    return [{ item, url, rejected }];
  });

  const compatibleBody = (source: Object3D | null | undefined) => skeleton ? getWardrobeBodyDonor(source, skeleton) : undefined;
  const tennisBodyRequested = Boolean(scene && skeleton && requested.some(({ item, rejected }) =>
    !rejected && (item.id === "local-wave-wedges" || item.id === "local-tennis-dress")));
  const dressBodyRequested = tennisBodyRequested && requested.some(({ item, rejected }) => !rejected && item.id === "local-tennis-dress");
  const tennisBodyUrl = dressBodyRequested ? tennisDressBodyUrl : tennisFittingBodyUrl;
  const tennisBody = tennisBodyRequested ? compatibleBody(sourceFor(tennisBodyUrl)) : undefined;
  // Replacements can expose skin cut from the stock Village outfit.
  const needsBody = Boolean(scene && (corsetUrl || requested.some(({ item, rejected }) => !rejected && (replacesVillagerBody(item.slot) || (item.slot === "shoes" && item.preserveSkin)))
    || look.removedClothing.some(removalNeedsVillagerBody)) && !compatibleBody(scene));
  const loadedCorset = corsetUrl ? sourceFor(corsetUrl) : undefined;
  const bundledCorset = corsetUrl?.startsWith("/models/characters/wardrobe/");
  const bundledBody = needsBody && bundledCorset ? compatibleBody(loadedCorset) : undefined;
  // Wait for a pending bundle that might supply its own donor.
  const needsSeparateBody = needsBody && Boolean(skeleton) && !bundledBody && !(bundledCorset && loadedCorset === undefined);
  const fittingBodySource = sourceFor(fittingBodyUrl);
  const fittingBody = needsSeparateBody ? compatibleBody(fittingBodySource) : undefined;
  let bodyUrl: string = fittingBodySource !== undefined && !fittingBody
    ? legacyBodyUrl : fittingBodyUrl;
  let garmentBody = tennisBody ?? bundledBody ?? (needsSeparateBody
    ? (bodyUrl === fittingBodyUrl ? fittingBody : compatibleBody(sourceFor(bodyUrl))) : undefined);
  // A desktop-only install can have the complete High Collar outfit but neither common donor.
  if (needsSeparateBody && !garmentBody && corsetUrl && isRebuiltHighCollarUrl(corsetUrl)
    && bodyUrl === legacyBodyUrl && sourceFor(legacyBodyUrl) !== undefined) {
    const fallback = wardrobeModelUrls(corset, kind).find(asset => {
      const source = sourceFor(asset);
      return source === undefined || compatibleBody(source);
    });
    if (fallback) {
      bodyUrl = fallback;
      garmentBody = compatibleBody(sourceFor(bodyUrl));
    }
  }
  const urls = new Set([url, ...requested.map(item => item.url)]);
  if (tennisBodyRequested) urls.add(tennisBodyUrl);
  if (needsSeparateBody && !tennisBody) urls.add(bodyUrl);
  if (corsetUrl) urls.add(corsetUrl);
  const assetUrls = [...urls];
  const pendingUrls = assetUrls.filter(asset => sourceFor(asset) === undefined);
  const style = fittedHairAsset(look.character.id, look.appearance.hair);
  const hairUrl = style && (hairFileUrl ?? style.url);
  const hairScene = hairUrl ? sourceFor(hairUrl) : undefined;
  const pendingHair = hairScene === undefined ? hairUrl : undefined;
  const optionalHairUrl = allowStockHair && hairUrl && (pendingHair || sources[hairUrl] === null) ? hairUrl : undefined;
  if (pendingHair && !allowStockHair) pendingUrls.push(pendingHair);
  const hairMesh = style && hairScene ? hairScene.getObjectByName(style.mesh) : undefined;
  const hairSource = fitsHairRig(hairMesh ?? undefined, skeleton) ? hairMesh : undefined;
  const unavailable = Boolean(!allowStockHair && style && hairScene !== undefined && !hairSource) || (corsetUrls.length > 0 && !corsetUrl) || requested.some(({ rejected }) => rejected)
    || assetUrls.some(asset => sourceFor(asset) === null)
    || (needsBody && !garmentBody && (!skeleton || (needsSeparateBody && sourceFor(bodyUrl) !== undefined)));

  // Keep the last complete preview while a new selection is pending or unavailable.
  // The roster can show stock hair on entry, but a cut change on an existing
  // actor should swap directly to the fitted cut once its model has loaded.
  const changingRosterHair = allowStockHair && pendingHair && previous?.look.character.id === look.character.id
    && previous.look.appearance.hair !== look.appearance.hair;
  if (!scene || pendingUrls.length || changingRosterHair || (unavailable && previous)) {
    return { scene, pendingUrls, optionalHairUrl, unavailable, preview: previous };
  }

  const corsetScene = !needsBody || garmentBody ? loadedCorset ?? undefined : undefined;
  const corsetSet = corsetScene ? corset?.set : undefined;
  const garments = requested.flatMap(({ item, url, rejected }): WardrobeGarmentSource[] => {
    const source = sourceFor(url);
    if (!source || rejected || (needsBody && !garmentBody && replacesVillagerBody(item.slot))) return [];
    return [{ item, scene: source, authoredFit: url === item.revisionUrl }];
  });
  // Preserve the garment array for a dye-only edit so the renderer keeps its rig.
  const sameGarments = previous?.garments.length === garments.length && garments.every((garment, index) => {
    const loaded = previous.garments[index];
    return loaded.item === garment.item && loaded.scene === garment.scene && loaded.authoredFit === garment.authoredFit;
  });
  const preview = sameGarments && previous.look === look && previous.scene === scene && previous.garmentBody === garmentBody
    && previous.corsetScene === corsetScene && previous.corsetSet === corsetSet && previous.hairSource === hairSource
    ? previous
    : { look, scene, garments: sameGarments ? previous.garments : garments, garmentBody, corsetScene, corsetSet, hairSource };
  return { scene, pendingUrls, optionalHairUrl, unavailable, preview };
}
