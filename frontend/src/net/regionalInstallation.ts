import { useSocialStore } from "../store/social/socialStore";
import { requestSocial, socialConnectionGeneration } from "./socialClient";

const pending = new Map<string, Promise<Record<string, unknown>>>();

/** The road camera and the 3D surface need the same receipt. Share only
 * overlapping reads on the same connection, career, room and revision.
 * Each consumer still validates its own target and cancels its own render. */
export function regionalInstallation(world: number, revision: string, overview = false) {
  const profile = useSocialStore.getState().view?.profile;
  const key = JSON.stringify([socialConnectionGeneration(), profile?.id, profile?.active_character_id, world, revision, overview]);
  const existing = pending.get(key);
  if (existing) return existing;
  const request = requestSocial("regional_installation_get", {
    world_id: world, ...(overview && { road_overview: true }),
  }).finally(() => { pending.delete(key); });
  pending.set(key, request);
  return request;
}
