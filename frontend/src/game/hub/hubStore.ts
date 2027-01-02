import { create } from "zustand";
import { CHARACTER_VOICES, equippedCharacterVoice, type CharacterVoiceId } from "../dialogue/characterVoices";
import { isSocialIntent, nativeLanguage, type SpeechLanguage, type SocialIntent } from "../dialogue/socialSpeech";
import { ROOK_ID } from "../characters/characterCatalog";
import type { CharacterChoice } from "../characters/characterCatalog";
import { decodeHubCharacters, hubActorId, MAX_HUB_CHARACTERS } from "./hubCharacters";
import { decodeHubTransition, finishHubTransitionPreparation, receiveHubTransitions, resetHubTransitions, useHubTransitionStore, type HubVehicleTransition } from "./hubTransitionStore";

import { decodeLongbed, type LongbedTrip } from "./longbed";
import { decodeTaxiPickup, type TaxiPickup } from "./taxiPickup";
import { greetingKinds, resolveGreetings, type Greeting, type PartnerContact } from "./hubGreetings";
import { benchById } from "./hubBenches";

export type HubParkour = {
  kind: "wall_run" | "wall_kick" | "ledge_leap"; side: 1 | -1;
  progress: number; distance?: number;
};

export type HubActor = { id: string; feet: [number, number, number]; yaw: number; speed: number; grounded: boolean;
  bench?: string;
  parkour?: HubParkour;
  greeting?: Greeting; partner?: PartnerContact;
  swimming?: boolean; climbing?: boolean; grip_seconds?: number;
  /** Read-only signed free-air Y velocity supplied by the human server. */
  vertical_speed?: number;
  vaulting?: boolean; vault_progress?: number;
  /** Collision-derived rail top and front-face distance. */
  vault_height?: number; vault_front?: number;
  /** Short server-owned post-catch window to hold Jump before gravity returns. */
  catch_seconds?: number;
  climb_contact?: { front: number; height?: number };
  climb_mode?: "ascending" | "hanging" | "cornering"; climb_shift?: number;
  health?: number; deaths?: number; dead?: boolean;
  summon?: boolean; delivery?: LongbedTrip;
  boarding?: number;
  blocking?: number;
  transition?: HubVehicleTransition; taxi?: TaxiPickup };
export type HubTarget = { id: string; label: string; kind: "vehicle" | "object" | "quest"; reachable: boolean; rollover?: boolean };
type NearbyLine = { id: number; speaker: string; name: string; intent: SocialIntent; language: SpeechLanguage; voice?: CharacterVoiceId; expiresAt: number };
type HubState = {
  speech: NearbyLine | null;
  lastSpeechId: number;
  world: number | null;
  tick: number;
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
const empty: HubState = { speech: null, lastSpeechId: 0, world: null, tick: -1, actors: {}, characters: {}, characterRevision: -1, selected: null, nearby: null, pending: null, notice: null, noticeRevision: 0, walkingVehicles: ["brz"] };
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
  const boarding: Record<string, number> = Object.create(null);
  const occupied = new Set<string>();
  for (const entry of actors) {
    if (!entry || !hubActorId(entry.id) || !Array.isArray(entry.feet) || entry.feet.length !== 3 ||
      !entry.feet.every(Number.isFinite) || !Number.isFinite(entry.yaw) || !Number.isFinite(entry.speed) ||
      typeof entry.grounded !== "boolean" ||
      (entry.swimming !== undefined && typeof entry.swimming !== "boolean") ||
      (entry.swimming === true && entry.grounded) ||
      (entry.climbing !== undefined && typeof entry.climbing !== "boolean") ||
      (entry.climbing === true && (entry.swimming===true || entry.grounded)) ||
      (entry.vaulting !== undefined && typeof entry.vaulting !== "boolean") ||
      (entry.vertical_speed !== undefined && (!Number.isFinite(entry.vertical_speed) ||
        entry.vertical_speed < -24.01 || entry.vertical_speed > 5.16 ||
        ((entry.grounded || entry.swimming===true || entry.climbing===true ||
          entry.vaulting===true || entry.dead===true) && entry.vertical_speed !== 0))) ||
      (entry.vaulting === true && (entry.grounded || entry.swimming || entry.climbing || entry.dead)) ||
      (entry.parkour !== undefined && (!entry.parkour || typeof entry.parkour !== "object" ||
        Array.isArray(entry.parkour) || entry.grounded || entry.climbing || entry.swimming || entry.dead ||
        entry.vaulting || entry.transition !== undefined || entry.taxi?.stage === "riding" ||
        !["wall_run","wall_kick","ledge_leap"].includes(entry.parkour.kind) ||
        ![1,-1].includes(entry.parkour.side) || !Number.isFinite(entry.parkour.progress) ||
        entry.parkour.progress < 0 || entry.parkour.progress > 1 ||
        (entry.parkour.kind === "wall_run"
          ? !Number.isFinite(entry.parkour.distance) || entry.parkour.distance < .289 || entry.parkour.distance > .541
          : entry.parkour.distance !== undefined))) ||
      (entry.vault_progress !== undefined && (!Number.isFinite(entry.vault_progress) ||
        entry.vault_progress<0 || entry.vault_progress>1 ||
        (entry.vaulting!==true && entry.vault_progress!==0))) ||
      ((entry.vault_height === undefined) !== (entry.vault_front === undefined)) ||
      (entry.vault_height !== undefined && (!Number.isFinite(entry.vault_height) ||
        (entry.vaulting === true
          ? entry.vault_height < .475 || entry.vault_height > 1.185
          : entry.vault_height !== 0))) ||
      (entry.vault_front !== undefined && (!Number.isFinite(entry.vault_front) ||
        (entry.vaulting === true
          ? entry.vault_front < .335 || entry.vault_front > .835
          : entry.vault_front !== 0))) ||
      (entry.climb_mode !== undefined && entry.climb_mode !== null &&
        (entry.climbing !== true || typeof entry.climb_mode !== "string" ||
          !["ascending","hanging","cornering"].includes(entry.climb_mode))) ||
      (entry.climb_contact !== undefined && (
        !entry.climb_contact || typeof entry.climb_contact !== "object" || Array.isArray(entry.climb_contact) ||
        entry.dead === true || (entry.climb_mode !== "ascending" && entry.climb_mode !== "hanging") ||
        !Number.isFinite(entry.climb_contact.front) || entry.climb_contact.front < 0 || entry.climb_contact.front > .851 ||
        (entry.climb_contact.height !== undefined && (entry.climb_mode !== "hanging" ||
          !Number.isFinite(entry.climb_contact.height) ||
          entry.climb_contact.height < .249 || entry.climb_contact.height > 1.551)))) ||
      (entry.climb_shift !== undefined && (!Number.isFinite(entry.climb_shift) ||
        Math.abs(entry.climb_shift)>1.5)) ||
      (entry.dead !== undefined && typeof entry.dead !== "boolean") ||
      (entry.health !== undefined && (!Number.isSafeInteger(entry.health) || entry.health<0 || entry.health>100)) ||
      (entry.deaths !== undefined && (!Number.isSafeInteger(entry.deaths) || entry.deaths<0)) ||
      (entry.grip_seconds !== undefined && (!Number.isFinite(entry.grip_seconds) ||
        entry.grip_seconds<0 || entry.grip_seconds>17.001)) ||
      (entry.catch_seconds !== undefined && (!Number.isFinite(entry.catch_seconds) ||
        entry.catch_seconds<0 || entry.catch_seconds>0.6 ||
        (entry.catch_seconds>0 && entry.climbing!==true))) ||
      (entry.dead === true && entry.health !== 0) || Object.hasOwn(rows, entry.id)) return;
    const transition = entry.transition === undefined ? undefined : decodeHubTransition(entry.transition, tick);
    if (entry.transition !== undefined && !transition) return;
    if (entry.boarding !== undefined) {
      if (!Number.isSafeInteger(entry.boarding) || entry.boarding < 1 || entry.dead || entry.bench ||
          !entry.grounded || (transition && (transition.kind !== "enter" || transition.id !== entry.boarding))) return;
      boarding[entry.id] = entry.boarding;
    }
    if (entry.blocking !== undefined && (!Number.isSafeInteger(entry.blocking) || entry.blocking < 1)) return;
    const taxi = decodeTaxiPickup(entry.taxi);
    const delivery = decodeLongbed(entry.delivery);
    const greeting = entry.greeting;
    if (entry.bench !== undefined) {
      const seat = typeof entry.bench === "string" && benchById(entry.bench);
      if (!seat || occupied.has(entry.bench) || !entry.grounded || entry.speed !== 0 ||
          entry.dead || transition || entry.taxi || greeting || entry.vaulting || entry.parkour ||
          Math.hypot(entry.feet[0] - seat.feet[0], entry.feet[2] - seat.feet[2]) > .01 ||
          Math.abs(entry.feet[1] - seat.feet[1]) > .121) return;
      occupied.add(entry.bench);
    }
    if (greeting !== undefined && (!greeting || typeof greeting !== "object" || Array.isArray(greeting) ||
      !hubActorId(greeting.peer) || !greetingKinds.includes(greeting.kind) ||
      (greeting.progress !== undefined && (!Number.isFinite(greeting.progress) ||
        greeting.progress < 0 || greeting.progress > 1)))) return;
    rows[entry.id] = { id: entry.id, feet: [...entry.feet] as [number, number, number], yaw: entry.yaw,
      ...(entry.bench ? { bench: entry.bench } : {}),
      ...(greeting ? { greeting: { peer: greeting.peer, kind: greeting.kind, progress: greeting.progress } } : {}),
      speed: entry.speed, grounded: entry.grounded, swimming: entry.swimming === true,
      parkour: entry.parkour && { kind: entry.parkour.kind, side: entry.parkour.side,
        progress: entry.parkour.progress, distance: entry.parkour.distance },
      // Missing legacy fields leave the fall clip in its original safe pose.
      vertical_speed: typeof entry.vertical_speed === "number" ? entry.vertical_speed : undefined,
      climbing: entry.climbing === true, dead: entry.dead === true,
      vaulting: entry.vaulting === true,
      vault_progress: typeof entry.vault_progress === "number" ? entry.vault_progress : 0,
      // Snapshot compatibility for an older server while a vault is active.
      vault_height: entry.vaulting === true ? (typeof entry.vault_height === "number" ? entry.vault_height : .86) : 0,
      vault_front: entry.vaulting === true ? (typeof entry.vault_front === "number" ? entry.vault_front : .56) : 0,
      climb_contact: entry.climb_contact && { front: entry.climb_contact.front, height: entry.climb_contact.height },
      climb_mode: entry.climb_mode === "hanging" ? "hanging" :
        entry.climb_mode === "ascending" ? "ascending" :
        entry.climb_mode === "cornering" ? "cornering" : undefined,
      climb_shift: typeof entry.climb_shift === "number" ? entry.climb_shift : 0,
      health: typeof entry.health === "number" ? entry.health : 100,
      grip_seconds: typeof entry.grip_seconds === "number" ? entry.grip_seconds : 17,
      catch_seconds: typeof entry.catch_seconds === "number" ? entry.catch_seconds : 0,
      deaths: typeof entry.deaths === "number" ? entry.deaths : 0,
      ...(delivery ? {delivery} : entry.summon === true && !entry.delivery ? {summon:true} : {}),
      ...(entry.boarding ? { boarding: entry.boarding } : {}),
      ...(entry.blocking ? { blocking: entry.blocking } : {}),
      ...(transition ? { transition } : {}), ...(taxi ? { taxi } : {}) };
    if (transition) transitions[entry.id] = transition;
  }
  if (!resolveGreetings(rows)) return;
  receiveHubTransitions(world, tick, transitions, boarding);
  useHubStore.setState(previous.world === world ? { tick, actors: rows } : { ...empty, walkingVehicles: previous.walkingVehicles, world, tick, actors: rows });
  for (const id of Object.keys(transitions)) finishHubTransitionPreparation(id);
  const awaiting = useHubTransitionStore.getState().awaiting;
  if (awaiting && (awaiting.kind === "exit" ? Boolean(rows[awaiting.actorId]) : !rows[awaiting.actorId] || boarding[awaiting.actorId]))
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
  if (previous?.id === target?.id && previous?.reachable === target?.reachable && previous?.label === target?.label && previous?.kind === target?.kind && previous?.rollover === target?.rollover) return;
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
