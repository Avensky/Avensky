import { createContext } from "react";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";
import { createDialogueDirector, type DialogueActor, type DialogueScene } from "../../../../packages/dialogue-catalog/director.mjs";
import { createPokeTracker } from "../../../../packages/dialogue-catalog/poke.mjs";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useUIStore } from "../../store/menus/uiStore";
import { canUseDeviceCharacter, selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { readLocalCharacter } from "../characters/deviceCharacter";
import type { CharacterChoice } from "../characters/characterCatalog";
import { readPointBuild } from "../characters/pointBuildStorage";
import { useGarageParking } from "../preview/garageParkingStore";
import { garageIdleVoiceSamples, voiceAuditionSamples, workshopVoiceSamples } from "./voiceAudition";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";

// The garage actor reports real animation starts. Use an exact text-and-audio
// pair whenever a trigger has recorded lines.
const idleEntriesByEmote = new Map([
  ["002", "idle.solo.001"],
  ["035", "idle.solo.003"],
  ["005", "idle.solo.004"],
]);

const recordedEntries = new Set([...voiceAuditionSamples, ...garageIdleVoiceSamples, ...workshopVoiceSamples].map(sample => sample.entryId));
const recordedTriggers = new Set(catalog.entries.filter(entry => recordedEntries.has(entry.id)).map(entry => entry.triggerId));

export const GarageIdleAnimation = createContext<((emote: string) => void) | null>(null);
export const dialogueDirector = createDialogueDirector(catalog, {
  acceptEntry: (event, entryId) => {
    if (typeof event.fields.idleEmote === "string") return idleEntriesByEmote.get(event.fields.idleEmote) === entryId;
    return event.fields.recordedVoice !== true || recordedEntries.has(entryId);
  },
});
export type GarageDialogueContext = "garage" | "heroes" | "world_editor";
type Fields = Record<string, string | number | boolean>;
let current: DialogueScene | null = null;
let sequence = 0;
let idleReadyAt = Infinity;
const pokeTracker = createPokeTracker();

// Preserve the existing saved personality enum. These provisional mappings affect
// only dialogue weighting; the point-based creator and save migration are separate.
const legacyTraits: Record<string, Record<string, number>> = {
  friendly: { guardian: 3, socialite: 2 }, playful: { joker: 4, rebel: 2 },
  shy: { lone_wolf: 3 }, tsundere: { rebel: 3, lone_wolf: 2 }, stoic: { lone_wolf: 4, commander: 2 },
  elegant: { socialite: 4 }, racer: { rebel: 4 }, mechanic: { analyst: 3 },
  scientist: { analyst: 4 }, explorer: { dreamer: 4 }, performer: { socialite: 3, joker: 2 },
};
export function dialogueActorKey(owner: string | null | undefined, slot: string | null | undefined, rig: string | undefined) {
  return rig ? JSON.stringify([owner ?? "device", slot ?? rig]) : null;
}
function readActor(): DialogueActor | null {
  const state = useSocialStore.getState();
  const choice = selectEquippedCharacter(state) ?? (canUseDeviceCharacter(state) ? readLocalCharacter() : undefined);
  const id = dialogueActorKey(state.view?.profile.id ?? state.profileOwner, selectCharacterSlot(state), choice?.id);
  if (!id) return null;
  const profile=state.view?.profile;
  const slot=profile?.characters?.find(item=>item.id===profile?.active_character_id);
  const build=profile&&slot ? readPointBuild(profile.id,slot.id,slot.level) : null;
  return { id, consents: true,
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
  const recordedVoice = prefs.characterVoices && recordedTriggers.has(triggerId);
  if (!prefs.dialogueSubtitles && !recordedVoice) return;
  if (triggerId === "idle.solo" && !prefs.ambientDialogue) return;
  const actor = readActor();
  if (!actor || !current || current.speakerId !== actor.id ||
      current.context !== liveContext() || document.hidden) return;
  const trigger = catalog.triggers.find(t => t.id === triggerId);
  if (!trigger || trigger.scope !== "self" || trigger.source === "server_validated") return;
  const now = performance.now();
  return dialogueDirector.submit({ id: "local:" + (++sequence), sceneKey: current.key, context: current.context,
    triggerId, event: trigger.event, source: trigger.source, occurredAt: now, fields: { ...fields, recordedVoice }, actors: { self: actor } }, now);
}
export function deferGarageIdle() {
  idleReadyAt = performance.now() + 12000;
}

export function notifyGarageIdleAnimation(emote: string) {
  if (!idleEntriesByEmote.has(emote) || current?.context !== "garage" ||
      performance.now() < idleReadyAt || dialogueDirector.getSnapshot()) return;
  const result = emitGarageDialogue("idle.solo", {
    combatActive: false, speechChannelAvailable: true, idleEligible: true, alone: true, idleEmote: emote,
  });
  if (result === "started") idleReadyAt = performance.now() + 90000;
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
  if (previous.outfit !== next.outfit || !same(previous.wardrobe, next.wardrobe) || !same(previous.garments ?? {}, next.garments ?? {})) {
    const before = previous.garments as Record<string, string> | undefined;
    const after = next.garments as Record<string, string> | undefined;
    const category = ["corset", "skirt", "dress", "boots", "coat", "top"].find(k => after?.[k] && after[k] !== before?.[k]);
    emitGarageDialogue("wardrobe.item", { ...committed, ...(category ? { garmentCategory: category } : {}) }); return;
  }
  if ((previous.appearance?.color ?? "original") !== (next.appearance?.color ?? "original") || previous.appearance?.accent !== next.appearance?.accent ||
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
