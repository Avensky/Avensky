import { clothingChange, stepDressing, type DressingClock } from "./clothingChange";
import type { MirrorCheckFit } from "./mirrorCheck";
import { useGarageParking } from "../preview/garageParkingStore";
import { RosterRigHandoff } from "./RosterRigHandoff";
import { measureFittingBody } from "./fullBodyFraming";
import { CharacterTurntable } from "./CharacterTurntable";
import { HairstylePreviewTurn } from "./HairstylePreviewTurn";
import { useHairstylePreviewTurn } from "./useHairstylePreviewTurn";
import { usesFittedAnimation } from "./animationFit";
import { clothingColors } from "./clothingPieces";
import { Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { useFrame, useThree } from "@react-three/fiber";
import { AnimationMixer, type Group, type Object3D } from "three";
import { buildEmoteClips, type CreatorEmoteMode } from "./garageEmotes";
import { GarageDevicePerformance } from "./GarageDevicePerformance";
import { GarageDeviceCue } from "./garageDeviceCue";
import { useRosterEmoteCycle } from "../preview/useRosterEmoteCycle";
import { DriverBag } from "./DriverBag";
import { SELECTION_POSES, holdCharacterPose } from "./selectionPoses";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import packTops from "../../../../packages/wardrobe-catalog/pack7-top-exports.json";
import { localHairUrl, restoreHairFile, subscribeHairFiles } from "./previewHairFile";
import { fittedHairAsset, ROOK_ID, VILLAGER_ID, characterLook, type CharacterChoice, type CharacterLook } from "./characterCatalog";
import { GarageEmotePlayer, type VictoryPlayback } from "./GarageEmotePlayer";
import { CharacterLoadingEffect } from "./CharacterLoadingEffect";
import { SpaceBunsMotion } from "./fittedWardrobe/SpaceBunsMotion";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { DressContactMotion } from "./fittedWardrobe/DressContactMotion";
import { WedgeSandalMotion } from "./fittedWardrobe/WedgeSandalMotion";
import { applyVillagerLook, prepareVillager, villagerModelUrl } from "./villagerModel";
import type { GarageLeanFit } from "./garageLean";
import type { GarageCockpit } from "../preview/garageCockpit";
import { PreviewLoadingStatus } from "../preview/PreviewLoadingSeal";
import { prepareGaragePointLights } from "../preview/garagePointLights";
import { isCompactPreview } from "../preview/previewBudget";
import { failCockpitPreview, refreshClothingFraming, useCharacterPreviewStore } from "./characterPreviewStore";
import { usePreparedHero } from "./usePreparedHero";
import { useUIStore } from "../../store/menus/uiStore";
import type { WardrobeRemoval } from "./wardrobeGarments";
import { resolveWardrobePreview, type WardrobeAssetSources, type WardrobeAssetTier, type WardrobePreview } from "./wardrobePreviewAssets";
import { rookDorianRoot } from "./rookDorian";
import { commitRookVisual, confirmRookWardrobe } from "./rookVisualState";
import { waitForAuthoredEyes } from "./authoredEyes";

const DRIVER_TILT: [number, number, number] = [-.095, -.16, -.045];
type WardrobeAssetListener = (url: string, scene: Object3D | null | undefined) => void;
type VillagerPlayback = {
  bag: boolean; previewPacks?: boolean; leanFit?: GarageLeanFit; mirrorFit?: MirrorCheckFit;
  victory?: VictoryPlayback; cockpit?: GarageCockpit; paused: boolean; upright: boolean; rosterPreview?: boolean;
  creatorEmotes?: CreatorEmoteMode; coverage?: { value: number };
  onSettled?: (available: boolean, rigId?: string) => void;
};

function WardrobeAsset({ url, onReady }: { url: string; onReady: WardrobeAssetListener }) {
  const { scene } = useAssetGLTF(url);
  useLayoutEffect(() => onReady(url, scene), [url, scene, onReady]);
  return null;
}

function MissingWardrobeAsset({ url, onReady }: { url: string; onReady: WardrobeAssetListener }) {
  useLayoutEffect(() => onReady(url, null), [url, onReady]);
  return null;
}

function MissingRosterHair({ url, onReady }: { url: string; onReady: WardrobeAssetListener }) {
  // A failed optional attachment keeps the natural hair. On leaving this
  // selection discard the rejected loader promise so returning can retry.
  useEffect(() => () => {
    useAssetGLTF.clear(url);
    onReady(url, undefined);
  }, [url, onReady]);
  return <MissingWardrobeAsset url={url} onReady={onReady} />;
}

function MissingCharacterModel({ cockpit, onSettled }: { cockpit?: GarageCockpit; onSettled?: VillagerPlayback["onSettled"] }) {
  useLayoutEffect(() => onSettled?.(false), [onSettled]);
  const waiting = useCharacterPreviewStore(s => Boolean(cockpit && s.insideCar));
  useEffect(() => {
    if (waiting) failCockpitPreview("The character model is unavailable.");
  }, [waiting]);
  return <PreviewLoadingStatus label="Character model unavailable" />;
}

// Keep one complete outfit visible while the hands reach. This controller
// survives a replacement body, so both skeletons sample the same gesture time.
function useDressingPreview(ready: WardrobePreview | undefined, enabled: boolean, loading: boolean) {
  const [shown, setShown] = useState(ready);
  const dressing = useRef<DressingClock["current"]>(null);
  const invalidate = useThree(state => state.invalidate);
  const reduced = usePreferencesStore(s => enabled && s.reducedMotion);
  const system = useMemo(() => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const allowed = useCharacterPreviewStore(s => enabled && s.dressingRoom && !s.insideCar && !s.brzExiting
    && !s.emote && !s.playbackPaused && (s.camera === "Full body" || s.camera === "Selected item" || s.camera === "Hands"));
  const animate = allowed && !reduced && !system?.matches;
  const cue = useMemo(() => animate && shown && ready && shown !== ready
    ? clothingChange(shown.look, ready.look) : null, [animate, shown, ready]);
  if (shown !== ready && !cue) setShown(ready);

  useLayoutEffect(() => {
    const current = dressing.current;
    if (!animate || !shown || !ready || (current && current.progress < current.swap && !cue)) {
      dressing.current = null;
    }
    if (current || cue) invalidate();
  }, [animate, shown, ready, cue, invalidate]);

  useFrame((_, delta) => {
    if (!animate || !ready || !shown) return;
    if (system?.matches) {
      dressing.current = null;
      if (cue) setShown(ready);
      return;
    }
    // A second selection can supersede a still-loading or pre-contact look.
    let take = dressing.current;
    if (loading && take && take.progress < take.swap) dressing.current = take = null;
    if (cue && !loading && (!take || (take.progress < take.swap && take.id !== cue.id))) {
      dressing.current = take = { ...cue };
    }
    if (!take) return;
    const phase = stepDressing(take, delta);
    if (phase === "swap" && cue && !loading) setShown(ready);
    if (phase === "done") dressing.current = null;
    invalidate();
  }, -1.7);
  return { displayed: animate ? shown : ready, dressing };
}

function VillagerDriver({ url: preferredUrl, look, kind, villageKind, fallback, ...playback }: VillagerPlayback & {
  url: string; look: CharacterLook; kind: WardrobeAssetTier; villageKind: WardrobeAssetTier; fallback: ReactNode;
}) {
  const [active, setActive] = useState<WardrobePreview>();
  const selectedHair = fittedHairAsset(look.character.id, look.appearance.hair);
  const fileStyle = selectedHair?.previewFromFile ? selectedHair : undefined;
  const hairFileUrl = useSyncExternalStore(subscribeHairFiles, () => fileStyle && localHairUrl(fileStyle), () => undefined);
  useEffect(() => { if (fileStyle) void restoreHairFile(fileStyle); }, [fileStyle]);
  const topFile = packTops.find(item => item.id === look.garments?.top);
  const topFileUrl = useSyncExternalStore(subscribeHairFiles, () => topFile && localHairUrl(topFile), () => undefined);
  useEffect(() => { if (topFile) void restoreHairFile(topFile); }, [topFile]);
  const boarding = useGarageParking(s => Boolean(playback.rosterPreview && s.departurePhase));
  const [sources, setSources] = useState<WardrobeAssetSources>({});
  const onReady = useCallback<WardrobeAssetListener>((asset, loaded) => setSources(current => current[asset] === loaded
    ? current : { ...current, [asset]: loaded }), []);
  const { scene, pendingUrls, optionalHairUrl, unavailable, preview } = useMemo(() => resolveWardrobePreview({
    preferredUrl, look, kind, villageKind, sources, previous: active, hairFileUrl, topFileUrl, allowStockHair: playback.rosterPreview,
  }), [preferredUrl, look, kind, villageKind, sources, active, hairFileUrl, topFileUrl, playback.rosterPreview]);
  // A late optional hair or clothing download can prepare a different skeleton.
  // Finish boarding on the dressed rig the player saw walk up to the door.
  if (preview !== active && (!boarding || active?.look.character.id !== look.character.id)) setActive(preview);
  useLayoutEffect(() => {
    // Publish only the committed, requested actor. The handoff can render an
    // outgoing and incoming ReadyVillager together, so neither child owns this
    // capability. A portrait or a world NPC must not change the editor catalog.
    if ((playback.rosterPreview || playback.previewPacks) && look.character.id === ROOK_ID
      && active?.look.character.id === look.character.id) commitRookVisual(Boolean(rookDorianRoot(active.scene)));
  }, [active, look.character.id, playback.rosterPreview, playback.previewPacks]);
  const { displayed, dressing } = useDressingPreview(active,
    Boolean(playback.previewPacks && !playback.rosterPreview && !playback.victory && !playback.paused),
    pendingUrls.length > 0);
  const failedRig = scene === null && active && active.look.character.id !== look.character.id;
  const onSettled = playback.onSettled;
  useLayoutEffect(() => {
    if (failedRig) onSettled?.(false);
  }, [failedRig, onSettled]);

  const status = scene === null ? "Character model unavailable"
    : pendingUrls.length ? "Loading garments" : unavailable ? "Garment unavailable" : undefined;
  const renderActor = (shown: WardrobePreview, coverage?: { value: number }) => <AssetBoundary key={shown.scene.uuid} fallback={fallback}>
    <ReadyVillager dressing={dressing} preview={shown} requestedHair={look.appearance.hair} {...playback} coverage={coverage} />
  </AssetBoundary>;
  return <>
    {optionalHairUrl && <AssetBoundary key={optionalHairUrl} fallback={<MissingRosterHair url={optionalHairUrl} onReady={onReady} />}>
      <Suspense fallback={null}><WardrobeAsset url={optionalHairUrl} onReady={onReady} /></Suspense>
    </AssetBoundary>}
    {pendingUrls.map(asset => <AssetBoundary key={asset} fallback={<MissingWardrobeAsset url={asset} onReady={onReady} />}>
      <Suspense fallback={null}><WardrobeAsset url={asset} onReady={onReady} /></Suspense>
    </AssetBoundary>)}
    {displayed ? <>
      {playback.rosterPreview ? <RosterRigHandoff preview={displayed} requested={look.character.id} creating={Boolean(playback.creatorEmotes)}>
        {renderActor}
      </RosterRigHandoff> : renderActor(displayed)}
      {status && !(playback.rosterPreview && pendingUrls.length) && <PreviewLoadingStatus label={status} />}
    </> : scene === null ? fallback : playback.victory ? <CharacterLoadingEffect />
      : <PreviewLoadingStatus label={scene ? "Loading garments" : "Loading driver"} />}
  </>;
}

function HighCollarMotion({ update }: { update: () => void }) {
  // The emote mixer and cockpit IK both run at a negative frame priority.
  useFrame(update, 0);
  return null;
}

function ReadyVillager({ preview, dressing, requestedHair, previewPacks, leanFit, mirrorFit, victory, cockpit, paused, upright, rosterPreview, creatorEmotes, onSettled, coverage }: VillagerPlayback & { preview: WardrobePreview; dressing: DressingClock; requestedHair: string }) {
  const creator = Boolean(creatorEmotes);
  const animateHair = Boolean((previewPacks || creator) && !victory);
  const { shown, turn: hairTurn } = useHairstylePreviewTurn(preview, requestedHair, animateHair, creator, paused);
  const { look, scene, garments, garmentBody, corsetScene, corsetSet, hairSource } = shown;
  const bag = look.bag;
  const wetEyes = !victory;
  const fitted = usesFittedAnimation(look);
  // Wardrobe and roster actors receive the same bounce from the live garage fixtures.
  const garageSubject = Boolean(rosterPreview || previewPacks);
  const committing = useGarageParking(s => s.committingDeparture);
  const worldVisible = useUIStore(s => s.screen === "sandbox");
  const handoff = Boolean(rosterPreview && committing && worldVisible);
  // Appearance edits can recreate the removal array without changing the rig.
  const removalKey = [...look.removedClothing].sort().join(",");
  const removedClothing = useMemo(() => removalKey ? removalKey.split(",") as WardrobeRemoval[] : [], [removalKey]);
  const rookLayers = shown.rookLayers;
  const rookSlots = rookLayers && look.rookWardrobe?.slots;
  const createModel = useCallback(() => {
    const model = prepareVillager(scene, {
      rookWardrobe: rookSlots && { slots: rookSlots }, rookLayers,
      female: look.female, animateFace: true, bag, wetEyes, fitted, garments, garmentBody, hairSource, removedClothing,
      corsetSource: corsetScene && corsetSet ? { set: corsetSet, scene: corsetScene } : undefined,
    });
    return model;
  }, [scene, rookSlots, rookLayers, look.female, removedClothing, bag, wetEyes, fitted, garments, garmentBody, hairSource, corsetScene, corsetSet]);
  const model = usePreparedHero(createModel, shown, Boolean(rosterPreview), !handoff);
  useLayoutEffect(() => {
    if (model && garageSubject) return prepareGaragePointLights(model.root, "subject", coverage);
  }, [model, garageSubject, coverage]);
  useLayoutEffect(() => { if (model) onSettled?.(true, look.character.id); }, [model, onSettled, look.character.id]);
  return <>
    {model && <>
      {animateHair && <HairstylePreviewTurn root={model.root} turn={hairTurn} />}
      <DressContactMotion root={model.root} source={garmentBody} active={Boolean(previewPacks)} />
      <WedgeSandalMotion root={model.root} active={Boolean(previewPacks)} />
      {model.fittedHair && look.appearance.hair === "Space_Buns" && <SpaceBunsMotion root={model.root} hair={model.fittedHair} />}
      {model.ponySway && <PonyMotion sway={model.ponySway} paused={paused} />}
      <PreparedVillager dressing={dressing} model={model} look={look} bag={bag} previewPacks={previewPacks}
        leanFit={leanFit} mirrorFit={mirrorFit} victory={victory} cockpit={cockpit} paused={paused} upright={upright} rosterPreview={rosterPreview} creatorEmotes={creatorEmotes} />
    </>}
  </>;
}

// A reduced-motion selection shows the same stance without advancing the mixer.
function HeldSelectionPose({ root }: { root: Object3D }) {
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    const mixer = new AnimationMixer(root);
    const [clip] = buildEmoteClips(root, [holdCharacterPose(SELECTION_POSES[0])]);
    mixer.clipAction(clip).play();
    mixer.update(0);
    root.updateMatrixWorld(true);
    invalidate();
    return () => { mixer.uncacheRoot(root); };
  }, [root, invalidate]);
  return <primitive object={root} dispose={null} />;
}

function RosterEmotePlayer({ root, look, bag, paused, creatorEmotes }: { root: Object3D; look: CharacterLook; bag: boolean; paused: boolean; creatorEmotes?: CreatorEmoteMode }) {
  const cycle = useRosterEmoteCycle(root, paused, look.appearance.personality ?? (creatorEmotes ? "neutral" : "friendly"), bag, creatorEmotes);
  const colors = clothingColors(look, "bag");
  if (cycle.paused) return <>
    <HeldSelectionPose root={root} />
    {bag && <DriverBag driver={root} colors={colors} />}
  </>;
  return <GarageEmotePlayer root={root} bag={bag} bagColors={colors} rosterEmote={cycle.emote} onSelectionEnd={cycle.onSelectionEnd} />;
}

function PonyMotion({ sway, paused }: { sway: NonNullable<ReturnType<typeof prepareVillager>["ponySway"]>; paused: boolean }) {
  const reducedMotion = usePreferencesStore(state => state.reducedMotion);
  const systemMotion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ invalidate }, delta) => {
    const enabled = !paused && !reducedMotion && !systemMotion.matches && !document.hidden && !useCharacterPreviewStore.getState().insideCar;
    if (sway.step(delta, enabled)) invalidate();
  });
  return null;
}

/** The effect borrows existing scene frames; it never wakes a sleeping garage. */
function LiveIrisMist({ sample, paused }: { sample: (seconds: number) => void; paused: boolean }) {
  const reducedMotion = usePreferencesStore(state => state.reducedMotion);
  const systemMotion = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ clock }) => sample(paused || reducedMotion || systemMotion?.matches ? 0 : clock.elapsedTime));
  return null;
}

function PreparedVillager({ dressing, model, look, bag, previewPacks, leanFit, mirrorFit, victory, cockpit, paused, upright, rosterPreview, creatorEmotes }:
  VillagerPlayback & { dressing: DressingClock; model: ReturnType<typeof prepareVillager>; look: CharacterLook }) {
  const invalidate = useThree(s => s.invalidate);
  const departing = useGarageParking(s => Boolean(rosterPreview && s.departurePhase));
  const device = useContext(GarageDeviceCue);
  const stage = useRef<Group>(null);
  useLayoutEffect(() => {
    applyVillagerLook(model, look);
    if (previewPacks && stage.current) stage.current.userData.fittingBody = measureFittingBody(model.root, stage.current);
    invalidate();
    let cancelled = false;
    void waitForAuthoredEyes(model.root).then(() => {
      if (!cancelled) invalidate();
    });
    return () => { cancelled = true; };
  }, [model, look, previewPacks, invalidate]);
  useLayoutEffect(() => {
    if (!previewPacks || !model.rookDorian) return;
    if (look.rookWardrobe ? model.layers : model.root.userData.rookOriginalOutfit === look.outfit.id) {
      return confirmRookWardrobe(look.outfit.id, look.rookWardrobe);
    }
  }, [model, look.outfit.id, look.rookWardrobe, previewPacks]);
  useLayoutEffect(() => {
    if (model.trialGarments) refreshClothingFraming();
  }, [model]);

  return <group name="garage-driver" ref={stage} rotation={upright ? [0, 0, 0] : DRIVER_TILT}>
    {look.appearance.eye_effect === "soft-glow" && <LiveIrisMist sample={model.applyFaceColors.sampleEyeEffect} paused={Boolean(paused)} />}
    {model.detachedCorset?.updateShoulders && <HighCollarMotion update={model.detachedCorset.updateShoulders} />}
    {departing ? <primitive object={model.root} dispose={null} /> : device ? <GarageDevicePerformance root={model.root} cue={device} /> : rosterPreview ? <RosterEmotePlayer root={model.root} look={look} bag={bag} paused={paused} creatorEmotes={creatorEmotes} />
      : <GarageEmotePlayer dressing={dressing} root={model.root} bag={bag} personality={look.appearance.personality} bagColors={clothingColors(look, "bag")} previewPacks={previewPacks} leanFit={leanFit} mirrorFit={mirrorFit} victory={victory} cockpit={cockpit} paused={paused} />}
  </group>;
}

export function GarageDriver({ choice, previewPacks, leanFit, mirrorFit, victory, cockpit, upright = false, paused = false, rosterPreview, creatorEmotes, onSettled }: {
  choice: CharacterChoice; previewPacks?: boolean; leanFit?: GarageLeanFit; mirrorFit?: MirrorCheckFit; victory?: VictoryPlayback; cockpit?: GarageCockpit; upright?: boolean; paused?: boolean; rosterPreview?: boolean; creatorEmotes?: CreatorEmoteMode;
  onSettled?: VillagerPlayback["onSettled"];
}) {
  const look = useMemo(() => characterLook(choice), [choice]);
  const compact = useThree(s => isCompactPreview(s.size.width));
  const fallback = <MissingCharacterModel cockpit={cockpit} onSettled={onSettled} />;
  if (!look) return onSettled ? fallback : null;
  const bag = choice.prop === "shop-bag";
  const coatFitsLean = choice.id === ROOK_ID && (choice.outfit === "night-run" || choice.outfit === "race-crew");
  const kind = compact ? "portrait" : "garage";
  // The portrait export has the original mesh and rig with smaller textures.
  const villageKind = victory ? kind : "portrait";
  const url = villagerModelUrl(look, choice.id === VILLAGER_ID ? kind : "garage", villageKind);
  return (
    <CharacterTurntable enabled={Boolean(previewPacks)}>
      {url
        ? <VillagerDriver key={rosterPreview ? "roster" : choice.id} url={url} look={look} kind={kind} villageKind={villageKind} fallback={fallback} bag={bag}
            previewPacks={previewPacks} leanFit={coatFitsLean ? leanFit : undefined} mirrorFit={mirrorFit}
            victory={victory} cockpit={cockpit} paused={paused} upright={upright} rosterPreview={rosterPreview} creatorEmotes={creatorEmotes} onSettled={onSettled} />
        : fallback}
    </CharacterTurntable>
  );
}
