import { receiveGearProfile } from "../../net/garageGearSync.ts";
import { setGarageCopyContext } from "../../net/garageCopyContext.ts";
import type { CharacterVoiceId, VoicePace } from "../../game/dialogue/characterVoices";
import type { AlphaView, Progression, GameMode } from "../alpha/alphaStore";
import type { VehicleDriver } from "../../game/characters/driverRoster";
import type { CharacterChoice } from "../../game/characters/characterCatalog";
import { create } from "zustand";
import { formatCharacterName } from "../../game/characters/characterName.ts";
import type { SessionEndReason } from "../../net/stagingAccount";

export type EntryIssue = { kind: "other-tab" | SessionEndReason } | { kind: "server"; message: string };

export type SocialPerson = {
  title?: string | null;
  id: string;
  name: string;
  online: boolean;
  team?: "red" | "blue" | null;
};
export type SocialGroup = {
  id: string;
  name: string;
  owner_id: string;
  joined: boolean;
  members: SocialPerson[];
  invited: SocialPerson[];
};
export type SocialWorld = {
  staging_marina?: boolean;
  team_race?: boolean;
  regional_flight?: boolean;
  regional_work_fleet?: boolean;
  regional_garage_fleet?: boolean;
  physical_garage?: boolean;
  regional_ems_trial?: boolean;
  regional_baja_trial?: boolean;
  can_edit?: boolean;
  walkable?: boolean;
  mode_approved?: boolean;
  tire_thermals?: boolean;
  mode?: GameMode | null;
  team_size?: 1 | 3 | 5 | null;
  id: number;
  name: string;
  map: string;
  owner_id: string | null;
  listed: boolean;
  max_players: number;
  players: number;
  active: boolean;
  locked: boolean;
  invite_code: string | null;
  members: {
    player_id: string;
    level?: number | null;
    profile_id: string | null;
    name: string;
    team: "red" | "blue";
  }[];
};
export type WorldInvitation = {
  id: string;
  world_id: number;
  world_name: string;
  map: string;
  from: SocialPerson;
  locked: boolean;
  expires: number;
};
export type CharacterSlot = { id: string; name: string; style: string; level: number; voice_profile?: CharacterVoiceId | null; voice_pace?: VoicePace; appearance?: CharacterChoice | null };
export type PlayerProfile = {
  id: string; name: string; account_display_name?: string; progression?: Progression;
  daily_jobs?: import("../../game/hub/careerJobsModel").DailyJobs;
  active_character_id?: string | null; characters?: CharacterSlot[];
};

export type SocialView = {
  /** Optional authoritative checkpoint; older servers omit this field. */
  world_resume?: import("../../game/preview/worldGarageResume").WorldResumeCheckpoint | null;
  radio_ratings?: import("../radio/rotation").Ratings;
  relationships?: import("../../game/social/harborRelationships").HarborBook | null;
  regional_world_id?: number | null;
  garage_world_id?: number | null;
  main_world_id?: number | null;
  roster?: VehicleDriver[];
  full_garage?: boolean;
  permissions?: { game_master: boolean; edit_characters: boolean; edit_main_world: boolean };
  profile: PlayerProfile;
  alpha?: AlphaView;
  players: SocialPerson[];
  teammates: SocialPerson[];
  requests: { player: SocialPerson; incoming: boolean }[];
  groups: SocialGroup[];
  worlds: SocialWorld[];
  world_invites: WorldInvitation[];
  current_world_id: number | null;
  limits: {
    active_worlds: number;
    max_active_worlds: number;
    active_players: number;
    max_players: number;
  };
  maps: string[];
};

const person = (value: unknown) => {
  if (!value || typeof value !== "object") return false;
  const person = value as SocialPerson;
  return (
    typeof person.id === "string" &&
    typeof person.name === "string" &&
    typeof person.online === "boolean" &&
    (person.team == null || person.team === "red" || person.team === "blue")
  );
};

type Cosmetics = Pick<Progression, "character" | "character_presets" | "character_outfits" | "default_hero" | "hero_loadouts" | "cosmetics_revision">;

export function selectEquippedCharacter(state: { view: SocialView | null; cachedCosmetics: Cosmetics | null }) {
  return state.view ? equippedForProfile(state.view.profile) : state.cachedCosmetics?.character;
}

function equippedForProfile(profile: PlayerProfile) {
  if (!profile.characters) return profile.progression?.character;
  const slot = profile.characters.find(slot => slot.id === (profile.active_character_id ?? profile.id));
  return slot ? savedCharacterAppearance(profile, slot) : null;
}

export function canUseDeviceCharacter(state: Pick<ReturnType<typeof useSocialStore.getState>,
  "view" | "profileOwner" | "cachedCosmetics" | "stagingSignIn" | "registeredProfile">) {
  return !state.stagingSignIn && !state.registeredProfile && (!state.profileOwner || Boolean(state.view)) &&
    selectEquippedCharacter(state) === undefined;
}

/** Keep pending edits attached to the same career across a socket reconnect. */
export function selectCharacterSlot(state: { view: SocialView | null; profileOwner: string | null; cachedCharacterSlot: string | null }) {
  return state.view ? state.view.profile.active_character_id ?? null : state.profileOwner ? state.cachedCharacterSlot : null;
}

/** Older servers send the character name once a career is active. */
export function playerDisplayName(profile?: PlayerProfile | null): string | undefined {
  return profile?.account_display_name ?? (profile?.active_character_id ? undefined : profile?.name);
}

/** Use the player's saved slot name on all character surfaces, including older named careers. */
export function selectActiveCharacterName(state: { view: SocialView | null }): string | undefined {
  const profile = state.view?.profile;
  if (!profile?.active_character_id) return undefined;
  const name = profile.characters?.find(slot => slot.id === profile.active_character_id)?.name ?? profile.name;
  return formatCharacterName(name);
}

/** The active career's progression can already contain a newer wardrobe edit. */
export function savedCharacterAppearance(profile: PlayerProfile, slot: CharacterSlot): CharacterChoice | null {
  const active = slot.id === (profile.active_character_id ?? profile.id);
  return (active ? profile.progression?.character : null) ?? slot.appearance ?? null;
}

export function selectMainGarageCharacter(state: { view: SocialView | null; cachedCosmetics: Cosmetics | null; profileOwner: string | null }) {
  return state.view || state.profileOwner ? selectEquippedCharacter(state) ?? null : null;
}

function cosmeticsFrom({ character, character_presets, character_outfits, default_hero, hero_loadouts, cosmetics_revision }: Cosmetics): Cosmetics {
  return { character, character_presets, character_outfits, default_hero, hero_loadouts, cosmetics_revision };
}

function cacheProfileCosmetics(profile: PlayerProfile) {
  return profile.progression ? { ...cosmeticsFrom(profile.progression), character: equippedForProfile(profile) } : null;
}

function hasCosmeticsRevision(cosmetics: unknown): cosmetics is Cosmetics & { cosmetics_revision: number } {
  if (!cosmetics || typeof cosmetics !== "object") return false;
  const revision = (cosmetics as Cosmetics).cosmetics_revision;
  return typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0;
}

/** Human-rate, server-owned data. Physics snapshots never write this store. */
export const useSocialStore = create<{
  available: boolean;
  accountsAvailable: boolean;
  stagingSignIn: boolean;
  bodyTattoosAvailable: boolean;
  registeredProfile: boolean;
  profileStatus: "idle" | "restoring" | "ready" | "error";
  entryIssue: EntryIssue | null;
  profileScope: "device" | "tab" | null;
  /** Editor key retained through a transport reconnect. Actions still require the current view. */
  profileOwner: string | null;
  cachedCosmetics: Cosmetics | null;
  cachedCharacterSlot: string | null;
  view: SocialView | null;
  message: string;
  recoveryMessage?:string;
  entryCode: string;
  reset: () => void;
  receive: (value: unknown) => void;
  acknowledgeCharacter: (profile: PlayerProfile, location?: SocialView["world_resume"]) => void;
  acknowledgeProgression: (owner: string, fallback: (progression: Progression) => Progression, cosmetics?: unknown) => void;
}>((set) => ({
  available: false,
  accountsAvailable: false,
  stagingSignIn: false,
  bodyTattoosAvailable: false,
  registeredProfile: false,
  profileStatus: "idle",
  entryIssue: null,
  profileScope: null,
  profileOwner: null,
  cachedCosmetics: null,
  cachedCharacterSlot: null,
  view: null,
  message:
    "Connect to the updated game server to use worlds and social groups.",
  entryCode: "",
  reset: () =>
    set({
      available: false,
      accountsAvailable: false,
      stagingSignIn: false,
      bodyTattoosAvailable: false,
      registeredProfile: false,
      profileStatus: "idle",
      entryIssue: null,
      profileScope: null,
      view: null,
      message: "Connecting to the game server…",
    }),
  acknowledgeCharacter: (profile, location) => set(state => {
    if (!state.view || state.view.profile.id !== profile.id || !profile.progression) return state;
    const current = state.view.profile.progression;
    if (hasCosmeticsRevision(current) && hasCosmeticsRevision(profile.progression)
      && profile.progression.cosmetics_revision < current.cosmetics_revision) return state;
    const same = (state.view.profile.active_character_id ?? null) === (profile.active_character_id ?? null);
    const world_resume = location !== undefined ? location : same ? state.view.world_resume : null;
    return { view: { ...state.view, profile, world_resume }, cachedCosmetics: cacheProfileCosmetics(profile), cachedCharacterSlot: profile.active_character_id ?? null };
  }),
  acknowledgeProgression: (owner, fallback, cosmetics) => set(state => {
    const view = state.view;
    const profile = view?.profile;
    if (!view || profile?.id !== owner || !profile.progression) return state;
    const current = profile.progression;
    if (hasCosmeticsRevision(cosmetics) && (current.cosmetics_revision ?? -1) >= cosmetics.cosmetics_revision) return state;
    const progression = hasCosmeticsRevision(cosmetics) ? { ...current, ...cosmeticsFrom(cosmetics) } : fallback(current);
    // A haircut receipt confirms both the appearance and the career balance.
    // Keep the wallet out of cached, device-local cosmetics.
    if (hasCosmeticsRevision(cosmetics) && "cash" in cosmetics && typeof cosmetics.cash === "number" &&
        Number.isSafeInteger(cosmetics.cash) && cosmetics.cash >= 0) progression.cash = cosmetics.cash;
    return { view: { ...view, profile: { ...profile, progression } }, cachedCosmetics: cosmeticsFrom(progression) };
  }),
  receive: (value) => {
    if (!value || typeof value !== "object") return;
    const view = value as SocialView;
    if (
      typeof view.profile?.id !== "string" ||
      typeof view.profile.name !== "string" ||
      (view.profile.account_display_name !== undefined && typeof view.profile.account_display_name !== "string") ||
      !view.limits ||
      !Number.isSafeInteger(view.limits.max_active_worlds)
    )
      return;
    if (
      view.alpha &&
      (!Array.isArray(view.alpha.roster) ||
        !Array.isArray(view.alpha.skins) ||
        view.alpha.roster.some(
          (member) =>
            !member ||
            typeof member.name !== "string" ||
            typeof member.hero !== "string",
        ))
    )
      return;
    for (const key of [
      "players",
      "teammates",
      "requests",
      "groups",
      "worlds",
      "world_invites",
      "maps",
    ] as const)
      if (!Array.isArray(view[key]) || view[key].length > 1024) return;
    if (
      !view.players.every(person) ||
      !view.teammates.every(person) ||
      !view.requests.every(
        (request) =>
          request &&
          person(request.player) &&
          typeof request.incoming === "boolean",
      )
    )
      return;
    if (
      !view.groups.every(
        (group) =>
          group &&
          typeof group.id === "string" &&
          typeof group.name === "string" &&
          typeof group.owner_id === "string" &&
          typeof group.joined === "boolean" &&
          Array.isArray(group.members) &&
          group.members.length <= 10 &&
          group.members.every(person) &&
          Array.isArray(group.invited) &&
          group.invited.every(person),
      )
    )
      return;
    if (
      !view.worlds.every(
        (world) =>
          world &&
          Number.isSafeInteger(world.id) &&
          typeof world.name === "string" &&
          typeof world.map === "string" &&
          typeof world.locked === "boolean" &&
          Number.isInteger(world.players) &&
          Number.isInteger(world.max_players) &&
          Array.isArray(world.members) &&
          world.members.length <= 10 &&
          world.members.every(
            (member) =>
              member &&
              typeof member.name === "string" &&
              (member.team === "red" || member.team === "blue"),
          ),
      )
    )
      return;
    if (
      !view.world_invites.every(
        (invite) =>
          invite &&
          typeof invite.id === "string" &&
          typeof invite.world_name === "string" &&
          Number.isSafeInteger(invite.world_id) &&
          person(invite.from),
      )
    )
      return;
    if (
      !view.maps.every(
        (map) => typeof map === "string" && /^[a-zA-Z0-9_-]+$/.test(map),
      )
    )
      return;
    set(state => {
      const incoming = view.profile.progression;
      const current = state.view?.profile.id === view.profile.id ? state.view.profile.progression : undefined;
      // A reliable reply can arrive before a replaceable snapshot that was captured earlier.
      // Preserve confirmed slot membership and cosmetics while consuming new world and career data.
      const currentProfile = state.view?.profile;
      let profile = view.profile;
      let world_resume = view.world_resume;
      if (currentProfile && hasCosmeticsRevision(incoming) && hasCosmeticsRevision(current)
        && incoming.cosmetics_revision <= current.cosmetics_revision) {
        const olderRoster = incoming.cosmetics_revision < current.cosmetics_revision;
        if (olderRoster && currentProfile.active_character_id !== profile.active_character_id) {
          profile = currentProfile;
          world_resume = state.view?.world_resume;
        } else {
          profile = { ...profile, characters: olderRoster ? currentProfile.characters : profile.characters,
            progression: { ...incoming, ...cosmeticsFrom(current),
              ...(olderRoster && current.cash !== undefined ? { cash: current.cash } : {}) } };
        }
      }
      // A receipt can beat an older social snapshot. Keep its inventory
      // and balance together, but never copy them between characters.
      if (current && profile.progression && currentProfile?.active_character_id === profile.active_character_id
          && (current.garage_revision ?? -1) > (profile.progression.garage_revision ?? -1)) {
        profile = { ...profile, progression: { ...profile.progression, garage_revision: current.garage_revision,
          garage_vehicles: current.garage_vehicles, garage_collection: current.garage_collection, garage_suspension: current.garage_suspension, cash: current.cash } };
      }
      const old = state.view?.relationships;
      const next = view.relationships;
      const career = profile.active_character_id;
      const relationships = old && old.career === career && (next?.career !== career || next.revision < old.revision)
        ? old : next?.career === career ? next : null;
      return { view: { ...view, profile, relationships, world_resume }, profileOwner: profile.id, profileStatus: "ready", entryIssue: null, message: "Connected",
        cachedCosmetics: cacheProfileCosmetics(profile), cachedCharacterSlot: profile.active_character_id ?? null };
    });
  },
}));

// Change the tuning namespace before React mounts the selected car. During a
// reconnect the same owner's last confirmed car stays in use.
useSocialStore.subscribe((state,previous)=>{
  const profile=state.view?.profile;
  if (profile && profile !== previous.view?.profile)
    setGarageCopyContext(profile.id,profile.active_character_id ?? null,profile.progression?.garage_collection?.active ?? {},
      profile.progression?.garage_collection?.fitted);
  else if (!profile && (!state.profileOwner || state.profileOwner !== previous.profileOwner))
    setGarageCopyContext(null,null,{});
  if (profile !== previous.view?.profile || state.registeredProfile !== previous.registeredProfile)
    receiveGearProfile(state.registeredProfile ? profile : undefined);
});
