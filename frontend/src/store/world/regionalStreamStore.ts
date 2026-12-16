import { create } from "zustand";
import { useNetworkStore } from "../session/networkStore";
import { useWorldStore } from "./worldStore";

/** The server issues a fresh epoch for each readiness session, even when a
 * rejoin installs the same source revision in the same room. */
export type RegionalStreamScope = {
  world_id: number;
  map_revision: string;
  source_hash: string;
  collision_index_digest: string;
  epoch: string;
};
export type RegionalServerState = RegionalStreamScope & {
  accepted_seq: number;
  ready: string[];
  required: string[];
  held: boolean;
};
export type RegionalLocalState = {
  scope: RegionalStreamScope;
  resident: string[];
  ready: string[];
  failed: string[];
  pending: number;
  retry: () => void;
};
type RegionalStreamState = {
  server: RegionalServerState | null;
  local: RegionalLocalState | null;
  reporting: boolean;
  error: string | null;
};
const empty: RegionalStreamState = { server: null, local: null, reporting: false, error: null };
export const useRegionalStreamStore = create<RegionalStreamState>(() => empty);

export function sameRegionalScope(a: RegionalStreamScope | null | undefined, b: RegionalStreamScope | null | undefined) {
  return Boolean(a && b && a.world_id === b.world_id && a.map_revision === b.map_revision &&
    a.source_hash === b.source_hash && a.collision_index_digest === b.collision_index_digest &&
    a.epoch === b.epoch);
}

export function currentRegionalScope(scope: RegionalStreamScope) {
  const map = useWorldStore.getState().map, net = useNetworkStore.getState();
  return net.connected && net.room_id === scope.world_id && map?.combat_world_id === scope.world_id &&
    map.map_revision === scope.map_revision && map.regional_manifest?.source_hash === scope.source_hash;
}

export function resetRegionalStream() { useRegionalStreamStore.setState(empty); }

export function publishRegionalLocal(local: RegionalLocalState) {
  if (currentRegionalScope(local.scope) && sameRegionalScope(local.scope, useRegionalStreamStore.getState().server))
    useRegionalStreamStore.setState({ local });
}

export function clearRegionalLocal(scope: RegionalStreamScope, retry: () => void) {
  const local = useRegionalStreamStore.getState().local;
  if (sameRegionalScope(scope, local?.scope) && local?.retry === retry)
    useRegionalStreamStore.setState({ local: null });
}

/** Admission and vehicle presentation alone cannot reveal a regional road.
 * Acknowledged support must still belong to the mounted renderer scope. */
export function regionalPresentationState(): "ready" | "loading" | "failed" {
  if (!useWorldStore.getState().map?.regional_manifest) return "ready";
  const { server, local } = useRegionalStreamStore.getState();
  if (!server || !local || !currentRegionalScope(server) || !sameRegionalScope(server, local.scope) || !server.required.length)
    return "loading";
  if (server.required.some(id => local.failed.includes(id))) return "failed";
  return server.required.every(id => local.ready.includes(id) && server.ready.includes(id)) ? "ready" : "loading";
}
