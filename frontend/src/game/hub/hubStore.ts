import { create } from "zustand";
import { CHARACTER_VOICES, equippedCharacterVoice, type CharacterVoiceId } from "../dialogue/characterVoices";
import { isSocialIntent, nativeLanguage, type SpeechLanguage, type SocialIntent } from "../dialogue/socialSpeech";
import { ROOK_ID } from "../characters/characterCatalog";
import type { CharacterChoice } from "../characters/characterCatalog";
import { decodeHubCharacters, hubActorId, MAX_HUB_CHARACTERS } from "./hubCharacters";
import { decodeHubTransition, finishHubTransitionPreparation, receiveHubTransitions, resetHubTransitions, useHubTransitionStore, type HubVehicleTransition } from "./hubTransitionStore";

import { decodeTaxiPickup, type TaxiPickup } from "./taxiPickup";

export type HubActor = { id: string; feet: [number, number, number]; yaw: number; speed: number; grounded: boolean; transition?: HubVehicleTransition; taxi?: TaxiPickup };
export type HubTarget = { id: string; label: string; kind: "vehicle" | "object" | "quest"; reachable: boolean };
type NearbyLine = { id: number; speaker: string; name: string; intent: SocialIntent; language: SpeechLanguage; voice?: CharacterVoiceId; expiresAt: number };
type HubState = {
  speech: NearbyLine | null;
  lastSpeechId: number;
  world: number | null;
  tick: number;
  curbsideRevision: number;
  actors: Readonly<Record<string, HubActor>>;
  characters: Readonly<Record<string, CharacterChoice>>;
  characterRevision: number;
  selected: HubTarget | null;
  nearby: HubTarget | null;
  pending: number | null;
  notice: string | null;
  noticeRevision: number;
  walkingVehicles: readonly string[];
};
const empty: HubState = { speech: null, lastSpeechId: 0, world: null, tick: -1, curbsideRevision: 0, actors: {}, characters: {}, characterRevision: -1, selected: null, nearby: null, pending: null, notice: null, noticeRevision: 0, walkingVehicles: ["brz"] };
export const useHubStore = create<HubState>(() => empty);
export const hubEnabled = import.meta.env?.MODE === "staging";

export function resetHub() {
  resetHubTransitions();
  useHubStore.setState(empty);
}

export function receiveWalkingVehicles(value: unknown) {
  const walkingVehicles = value === undefined ? ["brz"] : Array.isArray(value) && value.length <= 64 && value.every(id => typeof id === "string" && /^[a-z0-9_-]{1,64}$/.test(id)) ? [...new Set(value)] : [];
  useHubStore.setState({ walkingVehicles });
}
export function supportsHubWalking(vehicle: string | null | undefined) {
  return Boolean(vehicle && useHubStore.getState().walkingVehicles.includes(vehicle));
}

export function receiveHubActors(message: Record<string, unknown>, room: number | null | undefined) {
  const { world_id: world, tick, actors } = message;
  if (!hubEnabled || typeof world !== "number" || !Number.isSafeInteger(world) || world < 0 || world !== room
    || typeof tick !== "number" || !Number.isSafeInteger(tick) || tick < 0 || !Array.isArray(actors) || actors.length > MAX_HUB_CHARACTERS) return;
  const previous = useHubStore.getState();
  if (previous.world === world && previous.tick > tick) return;
  const rows: Record<string, HubActor> = Object.create(null);
  const transitions: Record<string, HubVehicleTransition> = Object.create(null);
  for (const entry of actors) {
    if (!entry || !hubActorId(entry.id) || !Array.isArray(entry.feet) || entry.feet.length !== 3 ||
      !entry.feet.every(Number.isFinite) || !Number.isFinite(entry.yaw) || !Number.isFinite(entry.speed) ||
      typeof entry.grounded !== "boolean" || Object.hasOwn(rows, entry.id)) return;
    const transition = entry.transition === undefined ? undefined : decodeHubTransition(entry.transition, tick);
    if (entry.transition !== undefined && !transition) return;
    const taxi = decodeTaxiPickup(entry.taxi);
    rows[entry.id] = { id: entry.id, feet: [...entry.feet] as [number, number, number], yaw: entry.yaw,
      speed: entry.speed, grounded: entry.grounded, ...(transition ? { transition } : {}), ...(taxi ? { taxi } : {}) };
    if (transition) transitions[entry.id] = transition;
  }
  receiveHubTransitions(world, tick, transitions);
  const revision = message.curbside_revision;
  const curbsideRevision = Math.max(previous.world === world ? previous.curbsideRevision : 0,
    typeof revision === "number" && Number.isSafeInteger(revision) ? revision : 0);
  const frame = { world, tick, actors: rows, curbsideRevision };
  useHubStore.setState(previous.world === world ? frame : { ...empty, walkingVehicles: previous.walkingVehicles, ...frame });
  for (const id of Object.keys(transitions)) finishHubTransitionPreparation(id);
  const awaiting = useHubTransitionStore.getState().awaiting;
  if (awaiting && (awaiting.kind === "exit" ? Boolean(rows[awaiting.actorId]) : !rows[awaiting.actorId]))
    finishHubTransitionPreparation(awaiting.actorId);
}

export function receiveHubCharacters(message: Record<string, unknown>, room: number | null | undefined) {
  if (!hubEnabled) return;
  const decoded = decodeHubCharacters(message, room);
  if (!decoded) return; // Reject the entire table; preserve the last valid look.
  const previous = useHubStore.getState();
  const sameWorld = previous.world === decoded.world;
  if (sameWorld && decoded.revision <= previous.characterRevision) return;
  if (sameWorld) {
    for (const [id, choice] of Object.entries(decoded.characters)) {
      const current = previous.characters[id];
      if (current && JSON.stringify(current) === JSON.stringify(choice)) decoded.characters[id] = current;
    }
  }
  const next = { world: decoded.world, characterRevision: decoded.revision, characters: decoded.characters };
  // Identity can arrive before the first motion frame. Setting the shared
  // world here prevents that frame from resetting the accepted cosmetics.
  useHubStore.setState(sameWorld ? next : { ...empty, walkingVehicles: previous.walkingVehicles, ...next });
}

export function updateHubTarget(kind: "selected" | "nearby", target: HubTarget | null) {
  const previous = useHubStore.getState()[kind];
  if (previous?.id === target?.id && previous?.reachable === target?.reachable && previous?.label === target?.label && previous?.kind === target?.kind) return;
  useHubStore.setState({ [kind]: target });
}

// Keep client hints cheap. The server checks actual walkers, range and obstructions.
export function nearbyListenerIds(actors: HubState["actors"], player: string) {
  const self = actors[player];
  if (!self?.grounded || self.transition) return [];
  return Object.values(actors).filter(a => a.id !== player && a.grounded && !a.transition &&
    Math.abs(a.feet[1] - self.feet[1]) <= 1 && Math.hypot(a.feet[0] - self.feet[0], a.feet[2] - self.feet[2]) <= 2.5)
    .map(a => a.id).sort();
}

export function receiveNearbySpeech(message: Record<string, unknown>, room: number | null | undefined, player: string) {
  const hub = useHubStore.getState();
  const { id, speaker, name, intent, language } = message;
  if (!hubEnabled || room == null || hub.world !== room || message.world_id !== room || !hub.actors[player] ||
      !hubActorId(speaker) || !hub.actors[speaker] || !Number.isSafeInteger(id) || (id as number) <= hub.lastSpeechId ||
      typeof name !== "string" || !name || name.length > 160 || !isSocialIntent(intent) ||
      (language !== "en" && language !== "es" && language !== "ja")) return;
  const choice = hub.characters[speaker];
  const saved = CHARACTER_VOICES.find(v => v.id === message.voice)?.id;
  if (message.voice !== null && !saved) return;
  const voice = saved ?? (choice && equippedCharacterVoice(choice.id === ROOK_ID ? "male" : "female", choice.appearance?.personality));
  if (language !== "en" && (!voice || nativeLanguage(voice) !== language)) return;
  useHubStore.setState({ lastSpeechId: id as number, speech: { id: id as number, speaker, name, intent, language, voice, expiresAt: performance.now() + 4500 } });
}
