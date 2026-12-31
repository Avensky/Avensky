import { hasConfirmedRookFit, useConfirmedRookFit } from "./rookVisualState";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { observeWorkshopViewport } from "../preview/workshopViewport";
import { isMirrorMakeupEmote, MAKEUP_EMOTES } from "./mirrorCheck";
import { useFittingTurnStore } from "./fittingControlsStore";
import { FitReview } from "./FitReview";
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type Ref } from "react";
import { useShallow } from "zustand/react/shallow";
import { readLocalCharacter, writeLocalCharacter } from "./localOutfits";
import { ControllerAction } from "../../components/controller";
import { MenuBackButton } from "../../components/menus/MenuFrame";
import { notifyWardrobeCommitted } from "../dialogue/garageDialogueRuntime";
import { requestSocial } from "../../net/socialClient";
import { formatAvenBits } from "../hub/hubQuestModel";
import { canUseDeviceCharacter, selectActiveCharacterName, selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { canEditCharacter, useUIStore } from "../../store/menus/uiStore";
import { CHARACTERS, DEFAULT_CHARACTER, ROOK_ID, type CharacterAppearance, characterAppearance, characterLook, isEquippableOutfit, type CharacterChoice } from "./characterCatalog";
import { CharacterDetails } from "./CharacterDetails";
import { BUILD_SECTIONS, type CreatorBuildSection } from "./CharacterBuildTiles";
import { CharacterPortrait } from "./CharacterPortrait";
import { CHARACTER_CAMERAS, useCharacterPreviewStore } from "./characterPreviewStore";
import { EMOTE_GROUPS } from "./garageEmotes";
import { CharacterPosePack } from "./CharacterPosePack";
import { CharacterEmoteList, type PreviewEmote, type PreviewEmoteGroup } from "./CharacterEmoteList";
import { EmoteFinderShortcuts } from "./EmoteFinderShortcuts";
import { unlockVehicleAudio } from "../../audio/sharedAudio";
import { GARAGE_STATIONS } from "../preview/garageStations";
import { CHARACTER_PERSONALITIES } from "./characterPersonality";
import { HandSpacingControls } from "./HandSpacingControls";
import { FittingCameraSelect } from "./FittingCameraSelect";
import { FittingAngleRail, FittingZoomRail } from "./FittingCameraToolbar";
import { DressingRoom, type WardrobeNavigation } from "./DressingRoom";
import { applyWardrobeItem, type PreviewSlot } from "./applyWardrobeItem";
import { AppearanceHeading } from "./AppearanceHeading";
import { WardrobeBody } from "./WardrobeBody.tsx";
import { clothingColorKey, UNDERWEAR_PIECES } from "./clothingPieces";
import { FittingRotationControls } from "./FittingRotationControls";
import { characterTurnLocked } from "./characterPreviewStage";
import { GARAGE_LEAN_ID } from "./garageLean";
import { PLAYER_ONBOARDING } from "../welcome/config";
import { useGarageDrive } from "../preview/garageDriveStore";
import { CLOSE_DRIVER_DOOR, CLOSE_PASSENGER_DOOR, ENTER_DRIVER, ENTER_PASSENGER, OPEN_DRIVER_DOOR, OPEN_PASSENGER_DOOR,
  PANEL_INTERACTIONS, SIT_IN_CHAIR, garageDoorForEmote, garagePanelForEmote } from "./garageInteractions";
import { CLOSE_BRZ_HOOD, OPEN_BRZ_HOOD, TWEAK_BRZ_ENGINE } from "./brzHoodMotion";
import { BRZ_GARAGE_ENABLED } from "../preview/brzCabin";
import { useVehicleStudioStore, type VehicleStudioPart } from "../heroes/vehicleStudioStore";
import { EmoteCreator } from "./EmoteCreator";
import { createEmoteDraft, createPosePackState } from "./motionPreviewDraft";
import { CREATED_EMOTE_ID, readCreatedEmotes } from "./emoteAuthoring";
import type { CharacterTab } from "./characterTabs";
export { WARDROBE_TABS, GROWTH_TABS, CHARACTER_TABS, type CharacterTab } from "./characterTabs";

function isBuildTab(tab: CharacterTab): tab is CreatorBuildSection {
  return tab === "voice" || BUILD_SECTIONS.some(section => section === tab);
}
const PREVIEW_CAST = CHARACTERS.map(item => ({ gender: item.gender, choice: { id: item.id, outfit: item.outfits[0].id } }));
const BODY_CAMERAS = ["Full body", "Hair", "Face", "Eyes", "Makeup", "Hands"] as const;
const VEHICLE_EMOTE_CAMERAS = [...CHARACTER_CAMERAS, "Whole car"] as const;
const COCKPIT_CAMERAS = ["Full body", "Whole car"] as const;
const EMOTE_PACKS = EMOTE_GROUPS.filter(group => group !== "Garage");
const NO_VEHICLE_PARTS: VehicleStudioPart[] = [];
const HAIRCUT_FEE = 50;
type EmoteSection = PreviewEmoteGroup | "Pose pack" | "Interactions" | "Creator";

function sameWardrobe(a: CharacterChoice["wardrobe"], b: CharacterChoice["wardrobe"]) {
  return a?.set === b?.set && a?.waist === b?.waist && a?.cut === b?.cut;
}

function sameFields<T>(a: Partial<Record<string, T>> | undefined, b: Partial<Record<string, T>> | undefined,
  equal: (left: T | undefined, right: T | undefined) => boolean = Object.is) {
  const keys = Object.keys(a ?? {});
  return a === b || (keys.length === Object.keys(b ?? {}).length && keys.every(key => equal(a?.[key], b?.[key])));
}

function sameRookWardrobe(a: CharacterChoice["rookWardrobe"], b: CharacterChoice["rookWardrobe"]) {
  if (!a || !b) return a === b;
  return sameFields(a.slots, b.slots) && sameFields(a.dyes, b.dyes, (left, right) => sameFields(left, right));
}

function revealCharacterControl(event: FocusEvent<HTMLElement>) {
  event.target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

function playEmote(item: PreviewEmote) {
  if (useCharacterPreviewStore.getState().brzExiting) return;
  if (item.id === "drive-honk") unlockVehicleAudio();
  const mirror = isMirrorMakeupEmote(item.id);
  const makeup = MAKEUP_EMOTES.some(emote => emote.id === item.id);
  if (mirror || makeup) useFittingTurnStore.setState({ characterYaw: 0 });
  useCharacterPreviewStore.setState(state => ({
    emote: { id: item.id },
    playbackPaused: false,
    loopEmote: false,
    cockpitError: null,
    ...(mirror ? { camera: "Whole car" } : makeup ? { camera: "Face", zoom: 1, focusRevision: state.focusRevision + 1 } : {}),
  }));
}

export function CharacterPage({ onWardrobeBack, onPreview, onReady, tab, previewTab = tab, beforeClose, wardrobeNavigation }: {
  onPreview?: (choice: CharacterChoice | null) => void;
  onReady: (ready: boolean) => void;
  tab: CharacterTab;
  /** Settings keeps the originating editor and its live preview active. */
  previewTab?: CharacterTab;
  beforeClose: Ref<() => Promise<boolean>>;
  onWardrobeBack?: () => void;
  wardrobeNavigation?: Ref<WardrobeNavigation>;
}) {
  const page = useRef<HTMLDivElement>(null);
  const settingsTab = tab === "settings";
  const motionTab = previewTab === "emotes" || previewTab === "poses";
  const suspendEditor = motionTab || settingsTab;
  const [wardrobeSurface, setWardrobeSurface] = useState(previewTab);
  const editorSurface = suspendEditor ? wardrobeSurface : previewTab;
  const editorNavigation = useRef<WardrobeNavigation>(null);
  const poseNavigation = useRef<WardrobeNavigation>(null);
  useLayoutEffect(() => { if (!suspendEditor) setWardrobeSurface(previewTab); }, [previewTab, suspendEditor]);
  const owner = useSocialStore(state => state.view?.profile.id ?? state.profileOwner);
  const slotId = useSocialStore(selectCharacterSlot);
  const connectedOwner = useSocialStore(state => state.view?.profile.id);
  const characterName = useSocialStore(selectActiveCharacterName);
  const voiceSlot = useSocialStore(state => state.view?.profile.characters?.find(slot => slot.id === slotId));
  const voice = voiceSlot?.voice_profile;
  const bodyTattoosAvailable = useSocialStore(state => state.bodyTattoosAvailable);
  const saved = useSocialStore(selectEquippedCharacter);
  const cash = useSocialStore(state => state.view?.profile.progression?.cash);
  const revision = useSocialStore(state => state.view?.profile.progression?.cosmetics_revision);
  const deviceCharacter = useSocialStore(canUseDeviceCharacter);
  // Null is a supported profile awaiting setup. Older servers omit the field.
  const saveToProfile = Boolean(owner) && saved !== undefined;
  const editingAllowed = useUIStore(canEditCharacter);
  const reducedMotion = usePreferencesStore(state => state.reducedMotion);
  const hasDriverDoor = useGarageDrive(state => state.hasDoor);
  const hoodOpen = useVehicleStudioStore(state => state.parts.hood);
  const leftDoorOpen = useVehicleStudioStore(state => state.parts["door-left"]);
  const rightDoorOpen = useVehicleStudioStore(state => state.parts["door-right"]);
  const brzDoorReady = useCharacterPreviewStore(state => state.brzDoorReady);
  const brzDoorBusy = useCharacterPreviewStore(state => state.brzDoorBusy);
  const passengerAvailable = useCharacterPreviewStore(state => state.brzPassengerAvailable);
  const passengerSeated = useCharacterPreviewStore(state => state.insideCar && state.brzPassenger);
  const brzExitSupported = useCharacterPreviewStore(state => state.brzExitSupported);
  const brzExitReady = useCharacterPreviewStore(state => state.brzExitReady);
  const brzExiting = useCharacterPreviewStore(state => state.brzExiting);
  const brzEngineAvailable = useCharacterPreviewStore(state => state.brzEngineAvailable);
  const brzHoodBusy = useCharacterPreviewStore(state => state.brzHoodBusy);
  const ownerKey = owner ?? "this-device";
  const favoritesKey = "avensky-emote-favorites-v1:" + ownerKey;
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const entries: unknown = JSON.parse(localStorage.getItem(favoritesKey) ?? "[]");
      return Array.isArray(entries) ? entries.filter((id): id is string => typeof id === "string").slice(0, 200) : [];
    } catch { return []; }
  });
  const [createdEmotes, setCreatedEmotes] = useState(() => readCreatedEmotes(ownerKey));
  const [emoteDraft, setEmoteDraft] = useState(createEmoteDraft);
  const [poseState, setPoseState] = useState(createPosePackState);
  const [initialChoice] = useState(() => characterLook(saved) ? saved! : deviceCharacter ? readLocalCharacter() : undefined);
  const [choice, setChoice] = useState(initialChoice ?? DEFAULT_CHARACTER);
  const [trial, setTrial] = useState<CharacterChoice>();
  const [loadedOutfit, setLoadedOutfit] = useState(false);
  const activeTrial = trial?.id === choice.id ? trial : undefined;
  const wardrobeChoice = activeTrial ?? choice;
  const [itemPreview, setItemPreview] = useState<{ slot: PreviewSlot; source: CharacterChoice }>();
  const itemTab = itemPreview?.slot === "hairstyle" ? "body" : "accessories";
  const item = itemPreview?.source.id === choice.id && (tab === itemTab || suspendEditor) ? itemPreview : undefined;
  const previewChoice = useMemo(() => item ? applyWardrobeItem(wardrobeChoice, item.source, item.slot) : wardrobeChoice, [item, wardrobeChoice]);
  useLayoutEffect(() => {
    setItemPreview(current => current && (current.source.id !== choice.id || (!suspendEditor && tab !== (current.slot === "hairstyle" ? "body" : "accessories")))
      ? undefined : current);
  }, [tab, choice.id, suspendEditor]);
  const [locked, setLocked] = useState(Boolean(initialChoice));
  const [status, setStatus] = useState<"idle" | "pending" | "saving" | "cutting" | "saved" | "local" | "error">("idle");
  const notify = useScreenNotice();
  const announceEntry = useScreenNotice();
  const [emoteBrowserOpen, setEmoteBrowserOpen] = useState(false);
  const [emotePacksOpen, setEmotePacksOpen] = useState(false);
  const [emoteFiltersOpen, setEmoteFiltersOpen] = useState(false);
  const [emoteGroup, setEmoteGroup] = useState<EmoteSection>();
  const [emoteSearch, setEmoteSearch] = useState("");
  const [selectedEmote, setSelectedEmote] = useState<PreviewEmote>();
  const [emoteDetail, setEmoteDetail] = useState<PreviewEmote>();
  const emoteBrowserId = useId();
  const emotePacksId = useId();
  const emoteResultsId = useId();
  const emoteFocus = useRef<string>(null);
  const emoteScroll = useRef(0);
  const selectedPreview = useRef<ReturnType<typeof useCharacterPreviewStore.getState>["emote"]>(null);
  const acknowledged = useRef(locked ? choice : null);
  const queued = useRef(new Map<string, CharacterChoice>());
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { character, outfit, appearance } = characterLook(previewChoice)!;
  const { camera, emote, playbackPaused, loopEmote, cockpitVehicle, cockpitAvailable, cockpitError, insideCar, leanAvailable, mirrorAvailable } = useCharacterPreviewStore(useShallow(state => ({
    camera: state.camera, emote: state.emote, playbackPaused: state.playbackPaused,
    cockpitVehicle: state.cockpitVehicle, cockpitAvailable: state.cockpitAvailable, cockpitError: state.cockpitError,
    insideCar: state.insideCar, leanAvailable: state.leanAvailable, mirrorAvailable: state.mirrorAvailable, loopEmote: state.loopEmote,
  })));
  // The prior car can remain visible while this selection loads. Its fitted
  // panels do not grant interactions for the newly requested vehicle.
  const availableParts = useVehicleStudioStore(state => cockpitVehicle && state.availableVehicle === cockpitVehicle ? state.availableParts : NO_VEHICLE_PARTS);

  useEffect(() => {
    if (!locked) return;
    const name = selectActiveCharacterName(useSocialStore.getState());
    announceEntry(name ?? "Fitting room", "status", name ? "Fitting room" : undefined);
  }, [locked, announceEntry]);

  // Only a priced button can supply a haircut. Keep purchases out of the
  // ordinary autosave queue, including its retry and reconnect paths.
  const flush = useCallback((cut?: { next: CharacterChoice; revision: number; trial?: CharacterChoice }): Promise<boolean> => {
    if (cut && (running.current || queued.current.size)) return Promise.resolve(false);
    clearTimeout(timer.current);
    if (running.current) return running.current;
    if (!cut && !queued.current.size) return Promise.resolve(true);
    const drain = async () => {
      setStatus(cut ? "cutting" : "saving");
      notify(cut ? "Getting haircut…" : "Saving…");
      while (cut || queued.current.size) {
        if (!canEditCharacter()) {
          if (cut) setStatus("idle");
          return false;
        }
        const [id, next] = cut ? [cut.next.id, cut.next] as const : queued.current.entries().next().value!;
        queued.current.delete(id);
        try {
          if (!owner || useSocialStore.getState().view?.profile.id !== owner) throw Error("Connect your player profile to save.");
          if (selectCharacterSlot(useSocialStore.getState()) !== slotId) {
            if (cut) setStatus("idle");
            return false;
          }
          const fields = { character: next, character_slot_id: slotId ?? undefined };
          const result = cut
            ? await requestSocial("character_haircut", { ...fields, haircut_revision: cut.revision, haircut_fee: HAIRCUT_FEE })
            : await requestSocial("character_equip", fields);
          const confirmed = result.character as CharacterChoice | undefined;
          const profile = useSocialStore.getState();
          if (selectCharacterSlot(profile) !== slotId) {
            if (cut) setStatus("idle");
            return false;
          }
          if (profile.view?.profile.id !== owner || !confirmed || confirmed.id !== next.id || !characterLook(confirmed)) {
            throw Error("The server did not confirm the equipped outfit. Reconnect and retry the save.");
          }
          if (cut && (characterAppearance(confirmed).hair !== characterAppearance(next).hair ||
              typeof result.cash !== "number" || !Number.isSafeInteger(result.cash) || result.cash < 0 ||
              typeof result.cosmetics_revision !== "number" || !Number.isSafeInteger(result.cosmetics_revision) ||
              result.cosmetics_revision <= cut.revision)) {
            throw Error("Haircut unconfirmed. Refresh your profile before trying again.");
          }
          const previous = acknowledged.current;
          profile.acknowledgeProgression(owner, progression => ({ ...progression, character: confirmed }), result);
          acknowledged.current = useSocialStore.getState().view?.profile.progression?.character ?? confirmed;
          if (!queued.current.size && canEditCharacter()) notifyWardrobeCommitted(previous, acknowledged.current);
          setLocked(true);
          if (cut) {
            setItemPreview(undefined);
            setTrial(cut.trial);
            if (!cut.trial) setLoadedOutfit(false);
            break;
          }
        } catch (error) {
          // Keep another model's pending edits and the order in which the player selected them.
          if (!cut && !queued.current.has(id)) queued.current = new Map([[id, next], ...queued.current]);
          setStatus(cut ? "idle" : "error");
          const detail = error instanceof Error ? error.message : "Could not save your character.";
          notify(detail);
          return false;
        }
      }
      if (acknowledged.current) setChoice(acknowledged.current);
      setStatus("saved");
      notify(cut ? "Haircut saved · " + formatAvenBits(HAIRCUT_FEE) : "Saved to your profile.");
      return true;
    };
    running.current = drain().finally(() => { running.current = null; });
    return running.current;
  }, [owner, slotId, notify]);

  useLayoutEffect(() => {
    if (saved && characterLook(saved) && !running.current && !queued.current.size) {
      acknowledged.current = saved;
      setChoice(saved);
      setLocked(true);
    }
  }, [saved]);
  useEffect(() => {
    if (editingAllowed && connectedOwner && queued.current.size) void flush();
  }, [editingAllowed, connectedOwner, flush]);
  useImperativeHandle(beforeClose, () => () => {
    if (locked && !saveToProfile && status === "error") return Promise.resolve(false);
    return locked ? flush() : running.current ?? Promise.resolve(true);
  }, [flush, locked, saveToProfile, status]);
  useLayoutEffect(() => {
    if (tab !== "appearance" && tab !== "accessories") return;
    useCharacterPreviewStore.setState({ dressingRoom: true });
    return () => { useCharacterPreviewStore.setState({ dressingRoom: false }); };
  }, [tab]);
  useLayoutEffect(() => { onPreview?.(previewChoice); }, [previewChoice, onPreview]);
  useLayoutEffect(() => { onReady(locked); }, [locked, onReady]);
  useLayoutEffect(() => {
    if (!motionTab) return;
    const { camera, zoom } = useCharacterPreviewStore.getState();
    const { characterYaw, garageYaw } = useFittingTurnStore.getState();
    return () => {
      useFittingTurnStore.setState({ characterYaw, garageYaw, dragging: false });
      useCharacterPreviewStore.setState(state => ({ camera, zoom, focusRevision: state.focusRevision + 1,
        emote: null, playbackPaused: false, loopEmote: false, automaticEmotes: true, insideCar: false, cockpitError: null }));
    };
  }, [motionTab]);
  useLayoutEffect(() => {
    if (!motionTab) return;
    if (locked && previewTab === "emotes") {
      setEmoteBrowserOpen(true);
      setEmoteGroup(current => current ?? "Gestures");
    }
    useFittingTurnStore.setState({ characterYaw: 0 });
    useCharacterPreviewStore.setState(state => ({ camera: "Full body", zoom: 1, focusRevision: state.focusRevision + 1,
      emote: null, playbackPaused: false, loopEmote: false, insideCar: false, cockpitError: null }));
  }, [previewTab, locked, motionTab]);
  useLayoutEffect(() => {
    if (emote) selectedPreview.current = emote;
  }, [emote]);
  useLayoutEffect(() => {
    if (settingsTab || !emoteFocus.current) return;
    const list = page.current?.querySelector<HTMLElement>(".character-emotes");
    if (list && !emoteDetail) list.scrollTop = emoteScroll.current;
    const destination = page.current?.querySelector<HTMLElement>(emoteFocus.current)
      ?? page.current?.querySelector<HTMLElement>('.character-emote-content:not([hidden]) input[type="search"]');
    destination?.focus({ preventScroll: true });
    emoteFocus.current = null;
  }, [emoteBrowserOpen, emoteGroup, emoteDetail, emoteFiltersOpen, insideCar, settingsTab, tab]);
  useLayoutEffect(() => {
    if (insideCar && (reducedMotion || (locked && previewTab !== "emotes"))) {
      useCharacterPreviewStore.setState({ insideCar: false, emote: null });
    }
  }, [locked, previewTab, reducedMotion, insideCar]);
  useLayoutEffect(() => () => {
    clearTimeout(timer.current);
    queued.current.clear();
  }, []);
  useEffect(() => () => {
    onPreview?.(null);
    onReady(false);
    useCharacterPreviewStore.setState({ camera: "Full body", zoom: 1, emote: null, insideCar: false, cockpitError: null });
  }, [onPreview, onReady]);

  function saveLocalCharacter(next: CharacterChoice) {
    if (!canEditCharacter()) return;
    try {
      const previous = acknowledged.current;
      writeLocalCharacter(next);
      acknowledged.current = next;
      notifyWardrobeCommitted(previous, next);
      setStatus("local");
      notify("Saved on this device.");
      setLocked(true);
    } catch {
      setStatus("error");
      notify("Browser storage could not save this character.");
    }
  }

  function update(next: CharacterChoice, preview?: CharacterChoice) {
    if (!canEditCharacter() || status === "cutting") return;
    if (PLAYER_ONBOARDING && next.id === choice.id && choice.driver_id) {
      next = { ...next, driver_id: choice.driver_id };
    }
    if (preview) setTrial(preview);
    else clearFittingPreview();
    setChoice(next);
    if (!locked) return;
    if (!saveToProfile) {
      saveLocalCharacter(next);
      return;
    }
    queued.current.delete(next.id);
    queued.current.set(next.id, next);
    setStatus("pending");
    notify("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 300);
  }

  function hasFittingPreview(next: CharacterChoice, fromSavedOutfit = loadedOutfit) {
    return fromSavedOutfit || next.outfit !== choice.outfit || !sameWardrobe(next.wardrobe, choice.wardrobe)
      || !sameWardrobe(next.wardrobeTrial, choice.wardrobeTrial) || next.wardrobeEase !== choice.wardrobeEase
      || next.bra !== choice.bra || !sameFields(next.garments, choice.garments) || !sameRookWardrobe(next.rookWardrobe, choice.rookWardrobe)
      || (next.removedClothing?.length ?? 0) !== (choice.removedClothing?.length ?? 0)
      || next.removedClothing?.some(piece => !choice.removedClothing?.includes(piece))
      || (next.appearance?.bra_style ?? "classic") !== (choice.appearance?.bra_style ?? "classic")
      || (next.appearance?.briefs_style ?? "briefs") !== (choice.appearance?.briefs_style ?? "briefs")
      || UNDERWEAR_PIECES.some(piece => {
        const key = clothingColorKey(next, piece);
        const preview = next.appearance?.item_colors?.[key];
        const equipped = choice.appearance?.item_colors?.[key];
        return preview?.color !== equipped?.color || preview?.accent !== equipped?.accent;
      });
  }

  function tryOn(next: CharacterChoice) {
    if (!canEditCharacter()) return;
    setTrial(hasFittingPreview(next) ? next : undefined);
  }

  function previewOutfit(next: CharacterChoice) {
    if (!canEditCharacter()) return;
    setLoadedOutfit(false);
    // Start a fresh outfit from the equipped body and dyes. A different
    // fitting-room trial may have colors that have never been equipped.
    const fresh = activeTrial ? { ...next, appearance: { ...characterAppearance(choice),
      color: next.appearance?.color ?? "original", accent: next.appearance?.accent } } : next;
    setTrial(hasFittingPreview(fresh, false) ? fresh : undefined);
  }

  function loadOutfit(next: CharacterChoice) {
    if (!canEditCharacter()) return;
    setLoadedOutfit(true);
    setTrial(next);
    useCharacterPreviewStore.setState({ camera: "Full body", zoom: 1 });
  }

  function clearFittingPreview() {
    setLoadedOutfit(false);
    setTrial(undefined);
  }

  function endOutfitPreview() {
    if (canEditCharacter()) clearFittingPreview();
  }

  function editPreviewAppearance(next: CharacterChoice) {
    if (!canEditCharacter()) return;
    if (activeTrial) setTrial(next);
    else update(next);
  }

  function saveClothingColors(next: CharacterChoice) {
    if (activeTrial && (loadedOutfit || activeTrial.outfit !== choice.outfit || !sameWardrobe(activeTrial.wardrobe, choice.wardrobe))) {
      editPreviewAppearance(next);
      return;
    }
    const itemColors = next.appearance?.item_colors;
    const previousColors = characterAppearance(previewChoice).item_colors;
    const keys = ["underwear:bra", "underwear:briefs"] as const;
    const changed = keys.filter(key => previousColors?.[key] !== itemColors?.[key]);
    if (!changed.length) {
      editPreviewAppearance(next);
      return;
    }
    const item_colors = { ...characterAppearance(choice).item_colors };
    for (const key of changed) {
      const colors = itemColors?.[key];
      if (colors) item_colors[key] = colors;
      else delete item_colors[key];
    }
    update({ ...choice, appearance: { ...characterAppearance(choice), item_colors } }, activeTrial ? next : undefined);
  }

  function previewItem(slot: PreviewSlot, source: CharacterChoice) {
    if (canEditCharacter()) setItemPreview({ slot, source });
  }
  function haircutFor(next?: CharacterChoice) {
    if (!slotId || !saved || !next || characterAppearance(next).hair === characterAppearance(saved).hair) return;
    const ready = cash !== undefined && revision !== undefined && Number.isSafeInteger(cash) && Number.isSafeInteger(revision);
    const affordable = ready && cash >= HAIRCUT_FEE;
    const disabled = !affordable || status === "saving" || status === "pending" || status === "cutting" || status === "error";
    const hint = !ready ? "Reconnect to check your balance."
      : "Balance " + formatAvenBits(cash) + (affordable ? "" : " · Need " + formatAvenBits(HAIRCUT_FEE - cash) + " more");
    return {
      price: formatAvenBits(HAIRCUT_FEE), hint, disabled,
      buy: (trial?: CharacterChoice) => {
        if (!disabled && canEditCharacter()) void flush({ next, revision, trial });
      },
    };
  }
  const haircut = item?.slot === "hairstyle" ? haircutFor(applyWardrobeItem(choice, item.source, item.slot)) : undefined;
  const itemActions = {
    label: haircut && "Haircut · " + haircut.price,
    hint: haircut?.hint,
    onDiscard: () => setItemPreview(undefined),
    onEquip: item && editingAllowed && !haircut?.disabled && (!saveToProfile || connectedOwner) ? () => {
      if (!canEditCharacter()) return;
      const trial = activeTrial && applyWardrobeItem(activeTrial, item.source, item.slot);
      if (haircut) return haircut.buy(trial);
      update(applyWardrobeItem(choice, item.source, item.slot), trial);
      setItemPreview(undefined);
      if (saveToProfile) void flush();
    } : undefined,
  };

  function editBodyAppearance(change: Partial<CharacterAppearance>) {
    const next = { ...choice, appearance: { ...(choice.appearance ?? characterAppearance(choice)), ...change } };
    const preview = activeTrial && { ...activeTrial, appearance: { ...(activeTrial.appearance ?? appearance), ...change } };
    update(next, preview);
  }

  const confirmedFit = useConfirmedRookFit(activeTrial);
  const outfitCut = haircutFor(activeTrial);
  const equipPreview = activeTrial && isEquippableOutfit(activeTrial)
    ? {
        label: outfitCut && "Wear + haircut · " + outfitCut.price,
        disabled: !confirmedFit || !editingAllowed || (saveToProfile && !connectedOwner) || status === "saving" || !!outfitCut?.disabled,
        hint: !confirmedFit ? "Equip is available when this outfit appears on Rook." : !saveToProfile ? "This device only. Sign in to save outfits to a player profile."
          : !connectedOwner ? "Reconnect your player profile to equip." : outfitCut?.hint,
        onEquip: () => {
          if (!canEditCharacter() || !hasConfirmedRookFit(activeTrial) || (saveToProfile && !connectedOwner) || running.current) return;
          if (outfitCut) return outfitCut.buy();
          update(activeTrial);
          if (saveToProfile) void flush();
        },
      }
    : undefined;

  const modelPicker = <div className="character-cast" role="group" aria-label="Gender" data-controller-row>
    {PREVIEW_CAST.map(({ gender, choice: next }) => <button key={next.id} type="button" className="menu-control"
      disabled={status === "saving"} data-character-option={next.id} aria-pressed={choice.id === next.id}
      onClick={() => {
        if (next.id === choice.id) return;
        useCharacterPreviewStore.setState({ emote: null });
        const state = useSocialStore.getState();
        const progression = state.view?.profile.progression ?? state.cachedCosmetics;
        const preset = progression?.character?.id === next.id ? progression.character : progression?.character_presets?.[next.id];
        update(preset && characterLook(preset) ? preset : next);
      }}>
      <CharacterPortrait choice={next} />
      <span>{gender === "female" ? "Female" : "Male"}</span>
    </button>)}
  </div>;
  const bag = Boolean(previewChoice.prop);
  const canEnterCar = !reducedMotion;
  const cockpitPending = insideCar && !cockpitAvailable;
  const station = cockpitVehicle ? GARAGE_STATIONS[cockpitVehicle] : null;
  const stagingBrz = BRZ_GARAGE_ENABLED && cockpitVehicle === "brz";
  const animatedExit = insideCar && stagingBrz && brzExitSupported && !reducedMotion;
  const stationName = passengerSeated ? "passenger seat" : station?.kind === "bridge" ? "bridge" : station?.kind === "levers" ? "driver station" : "cockpit";
  const exitLabel = animatedExit ? passengerSeated ? "Get out of passenger seat" : "Get out of driver seat" : `Exit ${stationName}`;
  const exitDisabled = brzExiting || (animatedExit && !brzExitReady);
  const selectEmote = useCallback((item: PreviewEmote) => {
    playEmote(item);
    setSelectedEmote(item);
  }, []);
  function openEmoteDetail() {
    if (!selectedEmote) return;
    emoteScroll.current = page.current?.querySelector<HTMLElement>(".character-emotes")?.scrollTop ?? 0;
    emoteFocus.current = ".character-emote-back";
    setEmoteDetail(selectedEmote);
  }
  function backToEmotes() {
    if (!emoteDetail) return;
    emoteFocus.current = `[data-emote-id="${emoteDetail.id}"]`;
    setEmoteDetail(undefined);
  }
  function toggleCockpit() {
    if (brzExiting || (animatedExit && !brzExitReady)) return;
    setEmoteFiltersOpen(false);
    setEmoteDetail(undefined);
    setEmoteSearch("");
    if (animatedExit) {
      useCharacterPreviewStore.setState({ brzExiting: true, emote: null, cockpitError: null, playbackPaused: false, camera: "Whole car", zoom: 1 });
      return;
    }
    if (!insideCar && stagingBrz && brzExitSupported && hasDriverDoor && !brzDoorReady) {
      previewInteraction(ENTER_DRIVER);
      return;
    }
    useCharacterPreviewStore.setState({ insideCar: !insideCar, brzPassenger: false, brzExitReady: false,
      emote: null, cockpitError: null, camera: "Full body", zoom: 1 });
  }
  function chooseEmoteGroup(group: typeof emoteGroup) {
    if (brzExiting) return;
    if (emoteFiltersOpen) emoteFocus.current = group === "Creator" ? '.emote-creator input[name="name"]'
      : group === "Interactions" ? '.character-emote-content button:not(:disabled)' : '[data-emote-id]';
    selectedPreview.current = null;
    setSelectedEmote(undefined);
    setEmoteGroup(group);
    setEmoteDetail(undefined);
    setEmoteSearch("");
    setEmoteFiltersOpen(false);
    emoteScroll.current = 0;
    if ((group === "Garage" || group === "Pose pack" || group === "Interactions" || group === "Creator") && emoteGroup !== group) {
      useFittingTurnStore.setState({ characterYaw: 0 });
      useCharacterPreviewStore.setState(state => ({
        camera: "Full body", zoom: 1, emote: null, insideCar: false, focusRevision: state.focusRevision + 1,
      }));
    } else useCharacterPreviewStore.setState({ emote: null });
  }
  function toggleEmoteBrowser() {
    if (emoteBrowserOpen) {
      chooseEmoteGroup(undefined);
      setEmotePacksOpen(false);
      if (insideCar) toggleCockpit();
    }
    setEmoteBrowserOpen(!emoteBrowserOpen);
  }
  const toggleFavorite = useCallback((id: string) => {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [id, ...favorites].slice(0, 200);
    setFavorites(next);
    try { localStorage.setItem(favoritesKey, JSON.stringify(next)); } catch { /* Keep this session's list. */ }
  }, [favorites, favoritesKey]);
  function previewInteraction(id: string) {
    if (brzExiting) return;
    useFittingTurnStore.setState({ characterYaw: 0 });
    useCharacterPreviewStore.setState(state => ({
      emote: { id }, playbackPaused: false, loopEmote: false, insideCar: false, brzPassenger: false, cockpitError: null, brzDoorReady: false,
      camera: garageDoorForEmote(id) || garagePanelForEmote(id) ? "Whole car" : "Full body", zoom: 1, focusRevision: state.focusRevision + 1,
    }));
  }
  function emoteCategory(group: NonNullable<typeof emoteGroup>, label: string = group) {
    return <button key={group} type="button" className="menu-control character-emote-disclosure" data-emote-group={group}
      aria-pressed={emoteGroup === group} aria-controls={emoteResultsId} onClick={() => chooseEmoteGroup(group)}>{label}</button>;
  }
  const emoteBrowser = <>
    {!locked && <button type="button" className="menu-control character-emote-disclosure character-emote-toggle" data-controller-row
      aria-expanded={emoteBrowserOpen} aria-controls={emoteBrowserId} onClick={toggleEmoteBrowser}>Preview emotes</button>}
    <div id={emoteBrowserId} className="character-emote-browser" hidden={!emoteBrowserOpen}>
      {!insideCar && !emoteDetail && emoteGroup !== "Creator" && emoteGroup !== "Interactions" && <>
        <div className="character-emote-categories motion-library-tabs" role="group" aria-label="Emote library" data-controller-row data-controller-columns="auto">
          {emoteCategory("Gestures", "Featured")}{emoteCategory("Favorites")}{emoteCategory("All")}
          <button type="button" className="menu-control" data-emote-filters aria-expanded={emoteFiltersOpen}
            aria-controls={emoteBrowserId + "-filters"} onClick={() => setEmoteFiltersOpen(!emoteFiltersOpen)}>Filters</button>
        </div>
      </>}
      {!locked && !insideCar && !emoteDetail && (emoteGroup === "Creator" || emoteGroup === "Interactions") && <div data-controller-row>
        <MenuBackButton label="Back to emote library" onClick={() => chooseEmoteGroup("Gestures")}>Library</MenuBackButton>
      </div>}
      <div id={emoteBrowserId + "-filters"} className="motion-library-filters" hidden={!emoteFiltersOpen || insideCar || !!emoteDetail}>
        <EmoteFinderShortcuts search={emoteSearch} onSearch={query => { chooseEmoteGroup("All"); setEmoteSearch(query); }} />
        <div className="character-emote-categories" data-controller-row data-controller-columns="auto">
          {emoteCategory("Personality", "My style")}{emoteCategory("Garage")}{emoteCategory("Interactions")}
          {emoteCategory("Best")}{!locked && emoteCategory("Pose pack", "Poses")}
          {emoteCategory("Creator", "Create emote")}
        </div>
        {createdEmotes.length > 0 && <label className="character-setting" data-controller-row>My emotes
          <select className="menu-control" value="" disabled={reducedMotion} onChange={event => {
            const created = createdEmotes.find(item => item.id === event.target.value);
            if (created) useCharacterPreviewStore.setState({ emote: { id: CREATED_EMOTE_ID, created }, playbackPaused: false, loopEmote: false, cockpitError: null });
          }}><option value="">Play a saved emote</option>{createdEmotes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        </label>}
        <div className="character-emote-categories" role="group" aria-label="Personality emotes" data-controller-row data-controller-columns="auto">
          {CHARACTER_PERSONALITIES.map(item => emoteCategory(item.id, item.label))}
        </div>
        <button type="button" className="menu-control character-emote-disclosure" data-controller-row
          aria-expanded={emotePacksOpen} aria-controls={emotePacksId} onClick={() => {
            setEmotePacksOpen(!emotePacksOpen);
          }}>Collections</button>
        <div id={emotePacksId} className="character-emote-categories" role="group" aria-label="Emote collection" data-controller-row data-controller-columns="auto" hidden={!emotePacksOpen}>
          {EMOTE_PACKS.map(group => emoteCategory(group))}
        </div>
        <button type="button" className="menu-control" data-controller-row data-cockpit-toggle disabled={!canEnterCar || !cockpitVehicle || brzDoorBusy}
          onClick={toggleCockpit}>Enter {stationName}</button>
      </div>
      {insideCar && <button type="button" className="menu-control" data-controller-row data-cockpit-toggle
        disabled={exitDisabled} onClick={toggleCockpit}>{exitLabel}</button>}
      {reducedMotion && <p>Emote playback is paused by Reduced Motion.</p>}
      {cockpitError && <p role="status">{cockpitError}</p>}
      {cockpitPending && <p role="status">Preparing the {stationName}…</p>}
      {brzExiting && <p role="status">Getting out…</p>}
      {insideCar && bag && <p>Handheld props are stowed while driving.</p>}
    </div>
  </>;
  const resultsOpen = emoteBrowserOpen && (insideCar || !!emoteGroup);
  const emoteResults = resultsOpen && (emoteDetail ? <>
    {!locked && <>
    <div data-controller-row>
      <MenuBackButton className="character-emote-back" label="Back to emotes" onClick={backToEmotes}>Back to emotes</MenuBackButton>
    </div>
    <h2>{emoteDetail.name}</h2>
    </>}
    <button type="button" className="menu-control" data-controller-row disabled={reducedMotion || cockpitPending}
      onClick={() => playEmote(emoteDetail)}>Replay emote</button>
    <FitReview compact choice={previewChoice} pose={emoteDetail.id} poseLabel={emoteDetail.name}
      subject={{ id: emoteDetail.id, label: emoteDetail.name, kind: "emote" }} />
  </> : passengerSeated ? <h2>Passenger seat</h2>
    : !insideCar && emoteGroup === "Creator" ? <EmoteCreator disabled={reducedMotion} owner={ownerKey} saved={createdEmotes} onSave={setCreatedEmotes}
      draft={emoteDraft} setDraft={setEmoteDraft} />
    : !insideCar && emoteGroup === "Interactions" ? <div className="character-emote-results">
      {!locked && <h2>Interactions</h2>}
      <button type="button" className="menu-control" data-controller-row
        disabled={brzExiting || reducedMotion || !hasDriverDoor || !cockpitAvailable || (stagingBrz && brzDoorBusy)}
        onClick={() => previewInteraction(stagingBrz && leftDoorOpen ? CLOSE_DRIVER_DOOR : OPEN_DRIVER_DOOR)}>
        {stagingBrz && leftDoorOpen ? "Close driver door" : "Open driver door"}
      </button>
      {stagingBrz && brzDoorReady && <button type="button" className="menu-control"
        data-controller-row disabled={!canEnterCar || brzExiting} onClick={toggleCockpit}>Get into the BRZ</button>}
      {stagingBrz && passengerAvailable && <>
        <button type="button" className="menu-control" data-controller-row disabled={brzExiting || reducedMotion || brzDoorBusy}
          onClick={() => previewInteraction(rightDoorOpen ? CLOSE_PASSENGER_DOOR : OPEN_PASSENGER_DOOR)}>
          {rightDoorOpen ? "Close passenger door" : "Open passenger door"}
        </button>
        <button type="button" className="menu-control" data-controller-row disabled={brzExiting || !canEnterCar || brzDoorBusy}
          onClick={() => previewInteraction(ENTER_PASSENGER)}>Get into passenger seat</button>
      </>}
      {!hasDriverDoor && <small>This vehicle has no fitted driver door.</small>}
      {PANEL_INTERACTIONS.map(action => <button key={action.id} type="button" className="menu-control" data-controller-row
        disabled={brzExiting || reducedMotion || !cockpitVehicle || !availableParts.includes(action.part)
          || (BRZ_GARAGE_ENABLED && cockpitVehicle === "brz" && action.part === "hood"
            && (brzHoodBusy || hoodOpen && action.id === OPEN_BRZ_HOOD))}
        onClick={() => previewInteraction(action.id)}>{action.label}</button>)}
      {BRZ_GARAGE_ENABLED && cockpitVehicle === "brz" && brzEngineAvailable && availableParts.includes("hood") && <button type="button"
        className="menu-control" data-controller-row disabled={brzExiting || reducedMotion || !hoodOpen || brzHoodBusy}
        onClick={() => previewInteraction(TWEAK_BRZ_ENGINE)}>Tweak engine</button>}
      {BRZ_GARAGE_ENABLED && cockpitVehicle === "brz" && availableParts.includes("hood") && <button type="button"
        className="menu-control" data-controller-row disabled={brzExiting || reducedMotion || !hoodOpen || brzHoodBusy}
        onClick={() => previewInteraction(CLOSE_BRZ_HOOD)}>Close hood</button>}
      <button type="button" className="menu-control" data-controller-row disabled={brzExiting || reducedMotion} onClick={() => previewInteraction(SIT_IN_CHAIR)}>Sit down</button>
      <button type="button" className="menu-control" data-controller-row disabled={brzExiting || !emote}
        onClick={() => {
          if (BRZ_GARAGE_ENABLED && cockpitVehicle === "brz") useVehicleStudioStore.getState().setPart("hood", false);
          useCharacterPreviewStore.setState({ emote: null, playbackPaused: false, cockpitError: null, brzDoorReady: false });
        }}>Reset interaction</button>
    </div>
    : !insideCar && emoteGroup === "Pose pack" ? <CharacterPosePack disabled={reducedMotion} state={poseState} onChange={setPoseState} />
    : <CharacterEmoteList choice={previewChoice} group={emoteGroup === "Pose pack" || emoteGroup === "Creator" || emoteGroup === "Interactions" ? undefined : emoteGroup} search={emoteSearch} station={station} insideCar={insideCar}
    disabled={brzExiting || reducedMotion || cockpitPending} mirrorAvailable={mirrorAvailable} leanAvailable={leanAvailable} selectedId={emote?.id}
    favorites={favorites} onFavorite={toggleFavorite} onSearch={setEmoteSearch} onSelect={selectEmote} />);
  const emoteResultsPanel = <section className="character-emote-content"
    id={emoteResultsId} aria-label={emoteDetail ? "Emote details" : "Emote results"} hidden={!resultsOpen || emoteFiltersOpen}>
    {emoteResults}
  </section>;
  const playback = previewTab === "emotes" && emoteBrowserOpen && emote && !emoteFiltersOpen && <div className="character-playback" data-controller-row>
    {!emoteDetail && <button type="button" className="menu-control" disabled={brzExiting || reducedMotion || (!emote && !selectedPreview.current)} onClick={() =>
      useCharacterPreviewStore.setState({ emote: selectedPreview.current && { ...selectedPreview.current }, playbackPaused: false })
    }>Replay</button>}
    <button type="button" className="menu-control" disabled={reducedMotion || !emote || insideCar || emoteGroup === "Interactions" || emoteGroup === "Pose pack"}
      aria-pressed={loopEmote}
      onClick={() => useCharacterPreviewStore.setState(state => ({ loopEmote: !state.loopEmote,
        emote: state.emote && { ...state.emote }, playbackPaused: false }))
    }>Loop</button>
    <button type="button" className="menu-control" disabled={brzExiting || !emote} onClick={() =>
      useCharacterPreviewStore.setState({ emote: null, loopEmote: false, automaticEmotes: false, playbackPaused: false, cockpitError: null })
    }>Stop</button>
    {!emoteDetail && selectedEmote && <button type="button" className="menu-control" data-emote-details
      onClick={openEmoteDetail}>Details</button>}
  </div>;
  const fitting = tab === "appearance" || tab === "accessories";
  const editorFitting = editorSurface === "appearance" || editorSurface === "accessories";
  const rotationDisabled = characterTurnLocked(insideCar, emote?.id);
  const vehiclePreview = previewTab === "emotes" && Boolean(cockpitVehicle);
  const cameraViews = previewTab === "body" ? BODY_CAMERAS : vehiclePreview ? VEHICLE_EMOTE_CAMERAS : CHARACTER_CAMERAS;
  const changeCamera = (view: typeof camera) => useCharacterPreviewStore.setState(s => ({ camera: view, zoom: 1, focusRevision: s.focusRevision + 1 }));
  const cameraSelect = insideCar
    ? <FittingCameraSelect views={COCKPIT_CAMERAS} driver view={camera === "Whole car" ? "Whole car" : "Full body"}
      viewLabels={{ "Full body": "Driver", "Whole car": "Whole vehicle" }} onViewChange={changeCamera} />
    : <FittingCameraSelect views={cameraViews}
      view={!vehiclePreview && camera === "Whole car" ? "Full body" : camera} onViewChange={changeCamera} />;
  const togglePose = () => useCharacterPreviewStore.setState({ playbackPaused: !playbackPaused });
  const angles = <div className="dressing-camera-block"><FittingAngleRail>{cameraSelect}</FittingAngleRail></div>;
  const framing = <FittingZoomRail insideCar={insideCar} />;
  const rookOwner = choice.id === ROOK_ID ? JSON.stringify([owner, slotId]) : undefined;
  const rotation = <FittingRotationControls key={previewTab} characterDisabled={rotationDisabled} garageDisabled={insideCar}
    paused={playbackPaused} reducedMotion={reducedMotion} onTogglePose={togglePose} />;
  const handSpacingLocked = rotationDisabled || brzExiting || Boolean(garagePanelForEmote(emote?.id))
    || emote?.id === SIT_IN_CHAIR || emote?.id === GARAGE_LEAN_ID;
  const handSpacing = <HandSpacingControls value={appearance.animation_fit ?? "auto"}
    disabled={!editingAllowed || handSpacingLocked}
    disabledReason={handSpacingLocked ? "Return to a standing pose to adjust hands." : undefined}
    onChange={animation_fit => editPreviewAppearance({ ...wardrobeChoice, appearance: {
      ...characterAppearance(wardrobeChoice), animation_fit,
    } })} />;

  useImperativeHandle(wardrobeNavigation, () => ({ back() {
    if (settingsTab) return false;
    if (tab === "poses") return poseNavigation.current?.back() ?? false;
    if (tab !== "emotes") return editorNavigation.current?.back() ?? false;
    const review = page.current?.querySelector<HTMLButtonElement>('.character-emote-content:not([hidden]) .fit-review-toggle[aria-expanded="true"]');
    if (review) { review.click(); review.focus(); return true; }
    if (emoteDetail) { backToEmotes(); return true; }
    if (emoteFiltersOpen) {
      emoteFocus.current = "[data-emote-filters]";
      setEmoteFiltersOpen(false);
      return true;
    }
    if (insideCar) { toggleCockpit(); return true; }
    if (emoteGroup === "Creator" || emoteGroup === "Interactions") {
      emoteFocus.current = '[data-emote-group="Gestures"]';
      chooseEmoteGroup("Gestures");
      return true;
    }
    return false;
  } }));

  if (!locked) return (
    <div ref={page} className="character-page character-page--setup" aria-label="Choose character gender" onFocus={revealCharacterControl}>
      <div className="character-stage" ref={observeWorkshopViewport} data-character-viewport data-character-preview={character.id} data-outfit-preview={outfit.id} />
      <section data-wardrobe-focus-group="content" className="character-controls menu-panel-frame">
        <header className="character-description"><h2>Choose gender</h2></header>
        {modelPicker}
        <div className="character-equip" data-controller-row>
          <ControllerAction button="A" className="menu-control" disabled={!editingAllowed || !connectedOwner || saved === undefined || status === "saving"}
            onClick={() => {
              if (!canEditCharacter()) return;
              queued.current.clear();
              queued.current.set(choice.id, choice);
              void flush();
            }}>
            {status === "saving" ? "Saving…" : `Confirm ${character.gender}`}
          </ControllerAction>
          {(!connectedOwner || saved === undefined) && <button type="button" className="menu-control" disabled={!editingAllowed} onClick={() => saveLocalCharacter(choice)}>
            Use locally
          </button>}
          {(!connectedOwner || saved === undefined) && <p role="status">{!connectedOwner ? "Connect your player profile to confirm." : "Update the game server to choose a character."}</p>}
        </div>
        {emoteBrowser}
        {emoteResultsPanel}
      </section>
      {angles}{framing}{rotation}
    </div>
  );

  return (
    <div ref={page} className={`character-page character-page--editor character-page--${fitting ? "dressing" : isBuildTab(tab) ? "details" : tab}`}
      role="tabpanel" id="character-editor-panel" aria-labelledby={"character-editor-tab-" + tab}
      onFocus={revealCharacterControl}>
      <div className="character-stage" ref={observeWorkshopViewport} data-character-viewport data-character-preview={previewChoice.id} data-outfit-preview={previewChoice.outfit}
        aria-label={`Preview of ${characterName ?? "Your character"}`} />
      {editorFitting && <div className="wardrobe-suspended-editor" hidden={suspendEditor} inert={status === "cutting"}>
        <DressingRoom onRootBack={onWardrobeBack} key={"catalog-" + editorSurface + (rookOwner ?? "")} rookOwner={rookOwner}
          accessories={editorSurface === "accessories"} navigation={editorNavigation} choice={previewChoice} equippedChoice={choice} onChange={editPreviewAppearance} onPreviewOutfit={previewOutfit} onTryOn={tryOn} onLoad={loadOutfit}
        equipPreview={equipPreview} onDiscardPreview={activeTrial ? endOutfitPreview : undefined}
        onEndPreview={loadedOutfit ? endOutfitPreview : undefined}
        onPreviewProp={next => previewItem("prop", next)} onPreviewAccessory={previewItem} itemActions={itemActions}
        onColors={saveClothingColors} />
      </div>}
      {editorSurface === "body" && <div className="wardrobe-suspended-editor" hidden={suspendEditor} inert={status === "cutting"}>
        <WardrobeBody onRootBack={onWardrobeBack} choice={previewChoice} baseChoice={wardrobeChoice} onChange={editBodyAppearance}
        onPreviewHair={next => previewItem("hairstyle", next)} pendingHair={item?.slot === "hairstyle"} itemActions={itemActions}
        navigation={editorNavigation} disabled={!editingAllowed} tattoosAvailable={!saveToProfile || bodyTattoosAvailable} />
      </div>}
      {isBuildTab(tab) && <CharacterDetails section={tab} name={characterName} gender={choice.identity ?? character.gender} body={(saved ?? choice).id === ROOK_ID ? "male" : "female"}
        voice={voice ?? undefined} voicePace={voiceSlot?.voice_pace ?? undefined} voiceOwner={connectedOwner} voiceSlotId={slotId}
        personality={choice.appearance?.personality} bag={bag} selectedId={emote?.id} disabled={brzExiting || reducedMotion}
        onPreview={playEmote} progressionDisabled={!editingAllowed} />}
      {previewTab === "emotes" && <div className="wardrobe-suspended-editor" hidden={settingsTab}>
        <section data-wardrobe-focus-group="content" className="character-controls character-motion-inspector character-emote-inspector" aria-label="Emotes">
          <AppearanceHeading title={emoteDetail?.name ?? (emoteGroup === "Interactions" ? "Interactions" : "Emotes")}
            section="root" parent={emoteDetail || emoteFiltersOpen || emoteGroup === "Interactions" || emoteGroup === "Creator" ? "Emotes" : "Wardrobe"}
            backClass={emoteDetail ? "character-emote-back" : undefined} onBack={onWardrobeBack ?? (emoteDetail ? backToEmotes : undefined)} />
          {emoteBrowser}
          {emoteResultsPanel}
          {playback}
        </section>
      </div>}
      {previewTab === "poses" && <div className="wardrobe-suspended-editor" hidden={settingsTab}>
        <section data-wardrobe-focus-group="content" className="character-controls character-motion-inspector" aria-label="Poses">
          <CharacterPosePack onBack={onWardrobeBack} disabled={reducedMotion} navigation={poseNavigation} state={poseState} onChange={setPoseState} />
        </section>
      </div>}
      {settingsTab && <section data-wardrobe-focus-group="content" className="character-controls wardrobe-settings-inspector" aria-label="Wardrobe settings">
        <AppearanceHeading title="Outfit fit" section="root" parent="Wardrobe" onBack={onWardrobeBack} />
        {handSpacing}
      </section>}
      {!fitting && angles}
      {framing}{rotation}
      {status === "error" && <section data-wardrobe-focus-group="content" className="character-controls menu-panel-frame character-controls--bottom" aria-label="Recover unsaved changes">
        <div className="character-equip" data-controller-row>
            <button type="button" className="menu-control" onClick={() => saveToProfile ? void flush() : saveLocalCharacter(choice)}>Retry</button>
            <button type="button" className="menu-control" onClick={() => {
              if (!canEditCharacter()) return;
              queued.current.clear();
              clearFittingPreview();
              if (acknowledged.current) setChoice(acknowledged.current);
              setStatus("idle");
              notify("");
            }}>Revert unsaved</button>
        </div>
      </section>}
    </div>
  );
}
