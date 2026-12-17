import { createContext } from "react";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";
import { createDialogueDirector, type DialogueActor, type DialogueScene } from "../../../../packages/dialogue-catalog/director.mjs";
import { createPokeTracker } from "../../../../packages/dialogue-catalog/poke.mjs";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useUIStore } from "../../store/menus/uiStore";
import { canUseDeviceCharacter, selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { readLocalCharacter } from "../characters/deviceCharacter";
import { ROOK_ID, type CharacterChoice } from "../characters/characterCatalog";
import { resolveCharacterWardrobe } from "../characters/wardrobe";
import { readPointBuild } from "../characters/pointBuildStorage";
import { useGarageParking } from "../preview/garageParkingStore";
import { recordedVoiceUrl } from "./voiceAudition";
import { CHARACTER_VOICES, equippedCharacterVoice, type CharacterVoiceId } from "./characterVoices";
import { dialogueActorKey, harborBulletin, setStoryMark, storyMark } from "./garageStory";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { useRadioStore } from "../../store/radio/radioStore";
import { characterSpeech } from "./characterSpeech";

// The garage actor reports real animation starts. Use an exact text-and-audio
// pair whenever a trigger has recorded lines.
const idleEntriesByEmote = new Map([
  ["002", "idle.solo.001"],
  ["035", "idle.solo.003"],
  ["005", "idle.solo.004"],
]);

const voicedTriggers = new Map(CHARACTER_VOICES.map(({ id }) => [
  id, new Set(catalog.entries.filter(entry => recordedVoiceUrl(id, entry.id)).map(entry => entry.triggerId)),
]));

export const GarageIdleAnimation = createContext<((emote: string) => void) | null>(null);
export const dialogueDirector = createDialogueDirector(catalog, {
  acceptEntry: (event, entryId) => {
    if (typeof event.fields.idleEmote === "string" && idleEntriesByEmote.get(event.fields.idleEmote) !== entryId) return false;
    return !event.fields.recordedVoice || Boolean(recordedVoiceUrl(event.fields.equippedVoice as CharacterVoiceId, entryId));
  },
});
export type GarageDialogueContext = "garage" | "heroes" | "world_editor";
type Fields = Record<string, string | number | boolean>;
let current: DialogueScene | null = null;
let sequence = 0;
let idleReadyAt = Infinity;
let idleSpeaker: string | null = null;
let idleTurn = 0;
let lastIdleAt = -Infinity;
const SONG_GAP_MS = 8 * 60_000;
let nextSongAt = Infinity;
const pokeTracker = createPokeTracker();

// Preserve the existing saved personality enum. These provisional mappings affect
// only dialogue weighting; the point-based creator and save migration are separate.
const legacyTraits: Record<string, Record<string, number>> = {
  friendly: { guardian: 3, socialite: 2 }, playful: { joker: 4, rebel: 2 },
  shy: { lone_wolf: 3 }, tsundere: { rebel: 3, lone_wolf: 2 }, stoic: { lone_wolf: 4, commander: 2 },
  elegant: { socialite: 4 }, racer: { rebel: 4 }, mechanic: { analyst: 3 },
  scientist: { analyst: 4 }, explorer: { dreamer: 4 }, performer: { socialite: 3, joker: 2 },
};
export { dialogueActorKey } from "./garageStory";
function readActor(): (DialogueActor & { voice: CharacterVoiceId }) | null {
  const state = useSocialStore.getState();
  const choice = selectEquippedCharacter(state) ?? (canUseDeviceCharacter(state) ? readLocalCharacter() : undefined);
  const id = dialogueActorKey(state.view?.profile.id ?? state.profileOwner, selectCharacterSlot(state), choice?.id);
  if (!id) return null;
  const profile=state.view?.profile;
  const slot=profile?.characters?.find(item=>item.id===profile?.active_character_id);
  const build=profile&&slot ? readPointBuild(profile.id,slot.id,slot.level) : null;
  const voice = equippedCharacterVoice(choice?.id === ROOK_ID ? "male" : "female", choice?.appearance?.personality, slot?.voice_profile);
  return { id, consents: true, voice,
    traits: legacyTraits[choice?.appearance?.personality ?? "neutral"] ?? {}, ...(build??{}) };
}
function liveContext(): GarageDialogueContext | null {
  const ui = useUIStore.getState(), parking = useGarageParking.getState();
  if (ui.overlay || ui.isModeLoading || ui.mainWorldJoining || parking.driving || parking.departurePhase) return null;
  if (ui.screen === "heroes") return "heroes";
  if (ui.screen !== "main") return null;
  return useGarageEditor.getState().page ? "world_editor" : "garage";
}
export function activateGarageDialogue(speakerId: string, context: GarageDialogueContext) {
  const scene = { key: "garage:" + (++sequence), context, speakerId };
  current = scene;
  if (idleSpeaker !== speakerId) {
    idleSpeaker = speakerId;
    idleTurn = 0;
    lastIdleAt = -Infinity;
    nextSongAt = performance.now() + SONG_GAP_MS;
  }
  pokeTracker.reset();
  deferGarageIdle();
  dialogueDirector.setScene(scene);
  return () => {
    if (current !== scene) return;
    current = null;
    pokeTracker.reset();
    dialogueDirector.setScene(null);
  };
}
// Only local, self-scoped, catalog-defined events may enter this adapter. It
// never accepts arbitrary subtitle text, server messages, pings or enemy data.
export function emitGarageDialogue(triggerId: string, fields: Fields) {
  const prefs = usePreferencesStore.getState();
  if (triggerId.startsWith("idle.") && !prefs.ambientDialogue) return;
  const actor = readActor();
  if (!actor || !current || current.speakerId !== actor.id ||
      current.context !== liveContext() || document.hidden) return;
  const recordedVoice = prefs.characterVoices && voicedTriggers.get(actor.voice)?.has(triggerId) === true;
  if (!prefs.dialogueSubtitles && !recordedVoice) return;
  const trigger = catalog.triggers.find(t => t.id === triggerId);
  if (!trigger || trigger.scope !== "self" || trigger.source === "server_validated") return;
  const now = performance.now();
  return dialogueDirector.submit({ id: "local:" + (++sequence), sceneKey: current.key, context: current.context,
    triggerId, event: trigger.event, source: trigger.source, occurredAt: now,
    fields: { ...fields, equippedVoice: actor.voice, windowSeatMemory: Boolean(recordedVoiceUrl(actor.voice, "idle.story.brother")), recordedVoice }, actors: { self: actor } }, now);
}
export function deferGarageIdle() {
  idleReadyAt = performance.now() + 12000;
}

export function greetGarage() {
  if (!current || current.context !== "garage") return;
  const speaker = current.speakerId;
  if (storyMark(speaker, "firstDay") == null) setStoryMark(speaker, "firstDay", harborBulletin().day);
  if (storyMark(speaker, "opening") === "pending") {
    if (emitGarageDialogue("garage.origin", { transitionComplete: true, firstStory: true, beat: "song" }) === "started") {
      setStoryMark(speaker, "opening", "told");
      nextSongAt = performance.now() + SONG_GAP_MS;
    }
    return;
  }
  emitGarageDialogue("garage.enter", { transitionComplete: true });
}

export function notifyGarageIdleAnimation(emote: string) {
  if (current?.context === "garage" && idleEntriesByEmote.has(emote)) notifyGarageIdle(emote);
}

export const garageRadioAudible = (radio: ReturnType<typeof useRadioStore.getState>) =>
  radio.inRange && radio.powered && radio.playing && !radio.muted && radio.volume > 0;

export function notifyGarageIdle(emote?: string) {
  const now = performance.now();
  if (!current || now < idleReadyAt || now - lastIdleAt < 90000 || dialogueDirector.getSnapshot()) return;
  if (current.context === "heroes" && useUIStore.getState().workshopEntry !== "wardrobe") return;
  if (current.context === "world_editor" && useGarageEditor.getState().page !== "room") return;
  const { speakerId, context } = current;
  if (context === "garage" && storyMark(speakerId, "opening") === "pending") return;
  const { day, bulletin } = harborBulletin();
  const fields = { combatActive: false, speechChannelAvailable: true, idleEligible: true, alone: true };
  let result;
  if (characterSpeech.hasForegroundSpeech()) return;
  const radioAudible = garageRadioAudible(useRadioStore.getState());
  if (context === "garage" && idleTurn % 3 === 2 && now >= nextSongAt && !radioAudible) {
    result = emitGarageDialogue("idle.story", { ...fields, beat: "song" });
    if (result === "started") nextSongAt = now + SONG_GAP_MS;
  } else if (idleTurn % 3 === 1 && storyMark(speakerId, "news") !== day) {
    result = emitGarageDialogue("idle.story", { ...fields, beat: "news", bulletin });
    if (result === "started") setStoryMark(speakerId, "news", day);
  } else if (context === "garage" && idleTurn % 3 === 0 && (idleTurn > 0 || emote === "005")) {
    result = emitGarageDialogue("idle.solo", { ...fields, ...(emote ? { idleEmote: emote } : {}) });
  } else {
    result = emitGarageDialogue("idle.story", { ...fields, beat: "home" });
  }
  if (result === "started") {
    lastIdleAt = now;
    idleTurn++;
  }
}

// Only an active, visible local garage scene can accumulate a poke burst.
export function notifyCharacterPoke() {
  if (!current || current.context !== "garage" || liveContext() !== "garage" || document.hidden  ) { pokeTracker.reset(); return; }
  if (pokeTracker.record(current.key,performance.now())) emitGarageDialogue("garage.poke",{deliberateTap:true,burstCount:3});
}
const committed = { committed: true, changed: true, selectionSettled: true } as const;
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(k => Object.hasOwn(right, k) && same(left[k], right[k]));
}
// Called after a successful equip/save, not try-on, hover, focus or a failed request.
export function notifyWardrobeCommitted(previous: CharacterChoice | null | undefined, next: CharacterChoice) {
  if (!previous || previous.id !== next.id || liveContext() !== "heroes") return;
  if ((previous.appearance?.hair ?? "natural") !== (next.appearance?.hair ?? "natural")) {
    emitGarageDialogue("wardrobe.hair", committed); return;
  }
  const corset = resolveCharacterWardrobe(next);
  const corsetChanged = !same(resolveCharacterWardrobe(previous), corset);
  if (previous.outfit !== next.outfit || corsetChanged || !same(previous.removedClothing ?? [], next.removedClothing ?? []) ||
      !same(previous.garments ?? {}, next.garments ?? {})) {
    const slots = ["dress", "shoes", "skirt", "coat", "top"] as const;
    const category = corsetChanged && corset ? "corset" : slots.find(slot =>
      next.garments?.[slot] && next.garments[slot] !== previous.garments?.[slot]);
    emitGarageDialogue("wardrobe.item", { ...committed, ...(category ? { garmentCategory: category } : {}) }); return;
  }
  if (previous.appearance?.hair_color !== next.appearance?.hair_color ||
      !same(previous.appearance?.hair_palette ?? {}, next.appearance?.hair_palette ?? {}) ||
      (previous.appearance?.color ?? "original") !== (next.appearance?.color ?? "original") || previous.appearance?.accent !== next.appearance?.accent ||
      !same(previous.appearance?.item_colors ?? {}, next.appearance?.item_colors ?? {})) {
    emitGarageDialogue("wardrobe.color", committed);
  }
}
export function notifyVehicleCommitted(previousHero: string | null | undefined, nextHero: string | null | undefined) {
  if (previousHero && nextHero && previousHero !== nextHero && liveContext() === "heroes")
    emitGarageDialogue("vehicle.select", committed);
}
export function notifyVehiclePaintCommitted(previous: string | undefined, next: string | undefined) {
  if (previous !== undefined && next !== undefined && previous !== next && liveContext() === "heroes")
    emitGarageDialogue("vehicle.paint", committed);
}

export function notifyGarageEdit(kind: "layout" | "floor" | "lighting" | "neon" | "theme") {
  if (useGarageEditor.getState().page === "room")
    emitGarageDialogue("garage.edit", { ...committed, editKind: kind });
}
