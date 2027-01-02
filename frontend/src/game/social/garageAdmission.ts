import { worldJoin } from "../../net/worldMembership";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import type { SocialWorld } from "../../store/social/socialStore";
import type { GarageDepartureTarget } from "../preview/garageDepartureTarget";
import { requestSocial, SocialCommandDenied, socialConnectionGeneration } from "../../net/socialClient";
import { useSocialStore, type SocialView } from "../../store/social/socialStore";

let sequence = 0;

/** Reject a late spawn on another socket, account or character. */
function garageSession(current: () => boolean, owner?: SocialView["profile"]) {
  const generation = socialConnectionGeneration();
  return () => {
    const profile = useSocialStore.getState().view?.profile;
    return current() && generation === socialConnectionGeneration() && !!owner &&
      owner.id === profile?.id && owner.active_character_id === profile.active_character_id;
  };
}

/** A ticket owns only the seat acquired for this boarding attempt. The server
 * compares it under its room-operation lock before releasing the car and slot. */
function garageAdmission(signal?: AbortSignal, admissionMs?: number) {
  const token = "garage-" + (++sequence).toString(36);
  const connection = socialConnectionGeneration();
  let world: number | undefined;
  let provisioned: boolean | undefined;
  let result: boolean | undefined;
  let acknowledged = false;
  let attempts = 0;
  let pending: Promise<void> | undefined;
  function settle() {
    if (pending || acknowledged || result === undefined || world === undefined ||
        provisioned === false || socialConnectionGeneration() !== connection) return pending;
    attempts++;
    pending = requestSocial("garage_departure_finish", { world_id: world, garage_departure: token, entered: result })
      .then(() => { acknowledged = true; })
      // Disconnect disposes all provisional seats. A late join reply may retry a
      // failed early release on this same socket; a newer ticket always wins.
      .catch(error => {
        if (!(error instanceof SocialCommandDenied) && attempts < 3 && socialConnectionGeneration() === connection)
          setTimeout(settle, attempts * 500);
      }).finally(() => { pending = undefined; });
    return pending;
  }
  function finish(entered: boolean) {
    signal?.removeEventListener("abort", cancel);
    result ??= entered;
    void settle();
  }
  function cancel() { finish(false); }
  signal?.addEventListener("abort", cancel, { once: true });
  return {
    get ticket() { return provisioned ? token : undefined; },
    async join(worldId: number) {
      signal?.throwIfAborted();
      world = worldId;
      try {
        const reply = await requestSocial(...worldJoin({ world_id: worldId, garage_departure: token }), admissionMs);
        provisioned = reply.garage_departure === token;
        return reply;
      } catch (error) {
        if (error instanceof SocialCommandDenied) provisioned = false;
        throw error;
      } finally {
        // A lost join ACK can still leave a real seat. A conditional release is
        // harmless if the server denied admission or has already accepted a retry.
        if (result !== undefined) void Promise.resolve(pending).then(settle);
      }
    },
    finish,
  };
}

export type GarageHandoff = {
  signal: AbortSignal;
  resume?: boolean;
  commit: (target: GarageDepartureTarget) => void;
};

type GarageSession = {
  current: () => boolean;
  signal: AbortSignal;
  timeout?: number;
  lease: ReturnType<typeof garageAdmission> | undefined;
  inRoom: (world: SocialWorld) => boolean;
  target: (world: SocialWorld, vehicle: string) => GarageDepartureTarget;
};

/** Hero and fleet requests differ on the wire. Keep the lifetime, socket,
 * identity, map check and provisional seat settlement identical. */
export async function withGarageAdmission(
  current: () => boolean, owner: SocialView["profile"] | undefined, regional: boolean,
  handoff: GarageHandoff | undefined, enter: (session: GarageSession) => Promise<boolean>,
  scoped = true,
) {
  const local = new AbortController();
  const signal = handoff?.signal ?? local.signal;
  const active = garageSession(() => !signal.aborted && current(), owner);
  if (!owner || !active()) return false;
  const timeout = regional ? 30_000 : undefined;
  const lease = scoped ? garageAdmission(signal, timeout) : undefined;
  let entered = false;
  try {
    entered = await enter({
      current: active, signal, timeout, lease,
      inRoom: world => useNetworkStore.getState().room_id === world.id &&
        useWorldStore.getState().map?.map_id === world.map,
      target: (world, vehicle) => ({
        worldId: world.id, map: world.map, vehicle,
        playerId: useNetworkStore.getState().playerId ?? "",
        ownerId: owner.id, careerId: owner.active_character_id,
      }),
    });
    return entered;
  } finally {
    lease?.finish(entered);
    local.abort();
  }
}
