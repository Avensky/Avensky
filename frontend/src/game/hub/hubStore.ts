import { create } from "zustand";
import type { CharacterChoice } from "../characters/characterCatalog";
import { decodeHubCharacters, hubActorId, MAX_HUB_CHARACTERS } from "./hubCharacters";

export type HubActor = { id: string; feet: [number, number, number]; yaw: number; speed: number; grounded: boolean };
export type HubTarget = { id: string; label: string; kind: "vehicle" | "object" | "quest"; reachable: boolean };
type HubState = {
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
const empty: HubState = { world: null, tick: -1, actors: {}, characters: {}, characterRevision: -1, selected: null, nearby: null, pending: null, notice: null, noticeRevision: 0, walkingVehicles: ["brz"] };
export const useHubStore = create<HubState>(() => empty);
export const hubEnabled = import.meta.env?.MODE === "staging";

export function resetHub() {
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
  for (const entry of actors) {
    if (!entry || !hubActorId(entry.id) || !Array.isArray(entry.feet) || entry.feet.length !== 3 ||
      !entry.feet.every(Number.isFinite) || !Number.isFinite(entry.yaw) || !Number.isFinite(entry.speed) ||
      typeof entry.grounded !== "boolean") continue;
    rows[entry.id] = entry;
  }
  useHubStore.setState(previous.world === world ? { tick, actors: rows } : { ...empty, walkingVehicles: previous.walkingVehicles, world, tick, actors: rows });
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
