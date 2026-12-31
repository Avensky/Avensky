import { useWorldStore } from "../store/world/worldStore";
import {
  currentRegionalScope, resetRegionalStream, sameRegionalScope, useRegionalStreamStore,
  type RegionalServerState, type RegionalStreamScope,
} from "../store/world/regionalStreamStore";

export type RegionalReadyPayload = RegionalStreamScope & {
  type: "regional_ready";
  seq: number;
  ready: { id: string; source_hash: string }[];
  suspended?: true;
};
type RegionalReceipt = RegionalServerState & { request_epoch: string; seq: number; ok: boolean; message?: string };
let connection: WebSocket | null = null;
let sequence = 0;
let rendererOwner: symbol | null = null;
const retiredEpochs = new Set<string>();
type PendingRequest = {
  scope: RegionalStreamScope; seq: number; ids: string[];
  ready: { id: string; source_hash: string }[]; suspended: boolean; attempts: number;
  resolve: (state: RegionalServerState) => void; reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
};
let pending: PendingRequest | null = null;

export class RegionalReadyDenied extends Error {}

function rejectPending(message: string) {
  const request = pending;
  if (!request) return;
  pending = null;
  if (request.timer !== null) clearTimeout(request.timer);
  request.reject(new Error(message));
}

export function setRegionalConnection(socket: WebSocket | null) {
  connection = socket;
  resetRegionalConnection();
}

/** A room switch also cancels work, without replacing the shared socket. */
export function resetRegionalConnection() {
  rejectPending("The regional world changed.");
  sequence = 0;
  rendererOwner = null;
  retiredEpochs.clear();
  resetRegionalStream();
}

function decodeState(value: unknown): RegionalServerState | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<RegionalServerState>;
  const validIds = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.length <= 64 &&
    ids.every(id => typeof id === "string" && /^[A-Za-z0-9_-]{1,96}$/.test(id)) && new Set(ids).size === ids.length;
  if (!Number.isSafeInteger(item.world_id) || typeof item.map_revision !== "string" ||
      typeof item.source_hash !== "string" || !/^[a-f0-9]{64}$/.test(item.source_hash) ||
      typeof item.collision_index_digest !== "string" ||
      !/^[a-f0-9]{64}$/.test(item.collision_index_digest) ||
      typeof item.epoch !== "string" || !item.epoch || item.epoch.length > 128 ||
      !Number.isSafeInteger(item.accepted_seq) || item.accepted_seq! < 0 ||
      !validIds(item.ready) || !validIds(item.required) || typeof item.held !== "boolean") return null;
  const state = item as RegionalServerState;
  if (!currentRegionalScope(state)) return null;
  const sectors = new Set(useWorldStore.getState().map!.regional_manifest!.sectors.map(sector => sector.id));
  if ([...state.ready, ...state.required].some(id => !sectors.has(id))) return null;
  return { world_id: state.world_id, map_revision: state.map_revision, source_hash: state.source_hash,
    collision_index_digest: state.collision_index_digest, epoch: state.epoch,
    accepted_seq: state.accepted_seq, ready: [...state.ready], required: [...state.required], held: state.held };
}

function installState(state: RegionalServerState) {
  const previous = useRegionalStreamStore.getState().server;
  if (!sameRegionalScope(previous, state)) {
    if (retiredEpochs.has(state.epoch)) return;
    if (previous) {
      retiredEpochs.add(previous.epoch);
      if (retiredEpochs.size > 64) retiredEpochs.delete(retiredEpochs.values().next().value!);
    }
    rejectPending("The regional readiness session changed.");
    rendererOwner = null;
    sequence = state.accepted_seq;
    useRegionalStreamStore.setState({ server: state, local: null, reporting: false, error: null });
  } else if (state.accepted_seq >= previous!.accepted_seq) {
    sequence = Math.max(sequence, state.accepted_seq);
    useRegionalStreamStore.setState({ server: state });
  }
}

export function receiveRegionalState(value: unknown) {
  const state = decodeState(value);
  if (state && !retiredEpochs.has(state.epoch)) installState(state);
}

export function receiveRegionalReceipt(value: unknown) {
  const state = decodeState(value), request = pending;
  if (!state || !request || !sameRegionalScope(request.scope, state)) return;
  const receipt = value as RegionalReceipt;
  if (receipt.request_epoch !== request.scope.epoch || receipt.seq !== request.seq || typeof receipt.ok !== "boolean") return;
  // A receipt cannot silently acknowledge a different ready replacement.
  if (receipt.ok && (state.accepted_seq !== request.seq || state.ready.length !== request.ids.length ||
      request.ids.some(id => !state.ready.includes(id)))) return;
  pending = null;
  if (request.timer !== null) clearTimeout(request.timer);
  installState(state);
  const error = receipt.ok ? null : receipt.message || "The road is still in use. It will remain available.";
  useRegionalStreamStore.setState({ reporting: false, error });
  if (receipt.ok) request.resolve(state);
  else request.reject(new RegionalReadyDenied(error!));
}

function sendAttempt(request: PendingRequest) {
  if (pending !== request) return;
  if (!connection || connection.readyState !== WebSocket.OPEN || !currentRegionalScope(request.scope) ||
      !sameRegionalScope(request.scope, useRegionalStreamStore.getState().server)) {
    rejectPending("The regional world is no longer connected.");
    useRegionalStreamStore.setState({ reporting: false });
    return;
  }
  request.seq = ++sequence;
  request.attempts++;
  const failed = () => {
    if (pending !== request) return;
    if (request.attempts < 3) {
      request.timer = setTimeout(() => sendAttempt(request), 250 * 2 ** (request.attempts - 1));
      return;
    }
    rejectPending("Road preparation was not acknowledged. Try again.");
    useRegionalStreamStore.setState({ reporting: false, error: "Road preparation was not acknowledged. Try again." });
  };
  request.timer = setTimeout(failed, 8000);
  try {
    const payload: RegionalReadyPayload = {
      type: "regional_ready",
      ...request.scope,
      seq: request.seq,
      ready: request.ready,
      ...(request.suspended ? { suspended: true } : {}),
    };
    // Keep the accepted collision-index identity in every retry, rather than
    // letting an adapter reconstruct it from a local collision snapshot.
    connection.send(JSON.stringify(payload));
  } catch {
    clearTimeout(request.timer);
    failed();
  }
}

/** A replacement renderer cannot be suspended by an older component cleanup. */
export function claimRegionalRenderer(scope: RegionalStreamScope) {
  const owner = Symbol("regional renderer");
  const server = useRegionalStreamStore.getState().server;
  if (currentRegionalScope(scope) && sameRegionalScope(scope, server)) {
    rendererOwner = owner;
    // A real React remount has no committed geometry yet, even if the room and
    // source are unchanged. Withdraw the preceding renderer's advertised set.
    // StrictMode replay reuses the same pending suspension without resending.
    if (server!.ready.length || (pending && !pending.suspended)) requestSuspension(scope);
  }
  return owner;
}

function requestSuspension(scope: RegionalStreamScope) {
  if (pending?.suspended && sameRegionalScope(pending.scope, scope)) return;
  rejectPending("The regional renderer was suspended.");
  void reportRegionalReady(scope, [], true).catch(() => { /* The bounded owner publishes recovery status. */ });
}

export function suspendRegionalRenderer(scope: RegionalStreamScope, owner: symbol) {
  if (rendererOwner !== owner || !currentRegionalScope(scope) ||
      !sameRegionalScope(scope, useRegionalStreamStore.getState().server)) return;
  rendererOwner = null;
  // Suspension supersedes a still-pending normal update. WebSocket order and
  // the newer sequence keep its late receipt from restoring removed content.
  requestSuspension(scope);
}

/** One bounded request owner. Geometry stays mounted until this exact
 * replacement receives an acknowledgement; timeout never grants disposal. */
export function reportRegionalReady(scope: RegionalStreamScope, ids: readonly string[], suspended = false): Promise<RegionalServerState> {
  const socket = connection, state = useRegionalStreamStore.getState().server;
  if (!socket || socket.readyState !== WebSocket.OPEN || !currentRegionalScope(scope) || !sameRegionalScope(scope, state))
    return Promise.reject(new Error("The regional world is no longer connected."));
  if (pending) return Promise.reject(new Error("A road readiness update is already pending."));
  const sectors = useWorldStore.getState().map!.regional_manifest!.sectors;
  const ready = [...new Set(ids)].sort().map(id => {
    const sector = sectors.find(sector => sector.id === id);
    return sector ? { id, source_hash: sector.source_hash } : null;
  });
  if (ready.length > 64 || ready.some(item => item === null)) return Promise.reject(new Error("Unknown regional sector."));
  useRegionalStreamStore.setState({ reporting: true, error: null });
  return new Promise((resolve, reject) => {
    const request: PendingRequest = { scope, seq: 0, ids: ready.map(item => item!.id),
      ready: ready as { id: string; source_hash: string }[], suspended, attempts: 0, resolve, reject, timer: null };
    pending = request;
    sendAttempt(request);
  });
}
