import {
  snapshotEntity,
  type NetworkState,
  type PhysicsEntitySnapshot,
  type PhysicsSnapshot,
} from "../session/networkStore";

type DashboardReceipt = {
  published: PhysicsSnapshot;
  entity: PhysicsEntitySnapshot;
  tick: number;
  receivedMs: number;
};

let pending: DashboardReceipt | undefined;

export function clearPendingDashboardReceipt() {
  pending = undefined;
}

/** Called only for an accepted packet still awaiting world publication. Keep
 * just the local body and its actual transport receipt for the HUD sampler. */
export function rememberPendingDashboardReceipt(
  state: NetworkState,
  snapshot: PhysicsSnapshot,
  receivedMs: number,
) {
  const published = state.snapshot;
  const entity = snapshotEntity(snapshot, state.playerId);
  pending = published && entity ? { published, entity, tick: snapshot.tick, receivedMs } : undefined;
}

export function readPendingDashboardReceipt(state: NetworkState, now: number, maxAge: number) {
  const packet = pending;
  const published = state.snapshot;
  if (
    !packet || !published || !state.connected || packet.published !== published ||
    packet.tick <= published.tick || packet.receivedMs < (published.received_at_ms ?? -Infinity) ||
    !Number.isFinite(packet.receivedMs) || now < packet.receivedMs || now - packet.receivedMs > maxAge
  ) return;
  const current = snapshotEntity(published, state.playerId);
  const next = packet.entity;
  if (
    !current || current.id !== next.id || !current.vehicle_id || current.vehicle_id !== next.vehicle_id ||
    current.room_id !== state.room_id || next.room_id !== state.room_id ||
    !current.driver || !next.driver || current.health?.defeated === true || next.health?.defeated === true
  ) return;
  return packet;
}
