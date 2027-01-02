import { create } from "zustand";
import { useNetworkStore } from "../../store/session/networkStore";

export type HubVehicleTransition = {
  id: number;
  kind: "exit" | "enter";
  vehicle: "brz" | "camaro";
  side: 1 | -1;
  start_tick: number;
  duration_ticks: number;
  position: [number, number, number];
  rotation: [number, number, number, number];
  stance: [number, number, number];
  yaw: number;
};
type Preparation = { actorId: string; vehicle: "brz" | "camaro"; kind: "exit" | "enter" };
type State = {
  world: number | null;
  tick: number;
  receivedAt: number;
  transitions: Readonly<Record<string, HubVehicleTransition>>;
  boarding: Readonly<Record<string, number>>;
  preparing: Preparation | null;
  // Cars without articulated doors still have a cancellable round trip.
  awaiting: Preparation | { actorId: string; kind: "enter"; vehicle?: never } | null;
};
const initial: State = { world: null, tick: -1, receivedAt: 0, transitions: {}, boarding: {}, preparing: null, awaiting: null };
export const useHubTransitionStore = create<State>(() => initial);
const focus = new Map<string, [number, number, number]>();
let preparation: { ready: Set<"hero" | "vehicle">; finish: (ready: boolean, reason?: "cancelled" | "timeout") => void; timer: ReturnType<typeof setTimeout> } | undefined;

export function supportsHubTransition(vehicle: string | null | undefined): vehicle is "brz" | "camaro" {
  return vehicle === "brz" || vehicle === "camaro";
}

/** Never infer completion from a client clock: only a later authority frame
 * unlocks movement. Preparation is also an exclusive local input owner. */
export function hubTransitionLocked(actorId = useNetworkStore.getState().playerId) {
  const state = useHubTransitionStore.getState();
  return Boolean(actorId && (state.transitions[actorId] || state.boarding[actorId] || state.preparing?.actorId === actorId || state.awaiting?.actorId === actorId));
}
export function readHubTransitionFocus(id: string): readonly [number, number, number] | undefined {
  return focus.get(id);
}
export function setHubTransitionFocus(id: string, point?: readonly [number, number, number]) {
  if (!point) { focus.delete(id); return; }
  const target = focus.get(id) ?? [0, 0, 0];
  target[0] = point[0]; target[1] = point[1]; target[2] = point[2];
  focus.set(id, target);
}
export function hubTransitionSeconds(transition: HubVehicleTransition, now = performance.now()) {
  const state = useHubTransitionStore.getState();
  return Math.max(0, Math.min(transition.duration_ticks / 60,
    (state.tick - transition.start_tick) / 60 + Math.max(0, now - state.receivedAt) / 1000));
}
export function receiveHubTransitions(world: number, tick: number, transitions: Record<string, HubVehicleTransition>, boarding: Record<string, number> = {}) {
  const state = useHubTransitionStore.getState();
  if (state.world === world && tick < state.tick) return;
  for (const id of focus.keys()) if (!transitions[id]) focus.delete(id);
  // Preserve descriptor identity while only the motion clock advances.
  for (const [id, transition] of Object.entries(transitions)) {
    const previous = state.world === world ? state.transitions[id] : undefined;
    if (previous?.id === transition.id) transitions[id] = previous;
  }
  useHubTransitionStore.setState({ world, tick, receivedAt: performance.now(), transitions, boarding });
}
function cancelPreparation(reason: "cancelled" | "timeout") {
  const active = preparation;
  preparation = undefined;
  if (active) clearTimeout(active.timer);
  useHubTransitionStore.setState({ preparing: null });
  active?.finish(false, reason);
}
export function cancelHubTransitionPreparation() { cancelPreparation("cancelled"); }
export function prepareHubTransition(value: Preparation, finish: (ready: boolean, reason?: "cancelled" | "timeout") => void) {
  cancelHubTransitionPreparation();
  preparation = { ready: new Set(), finish, timer: setTimeout(() => cancelPreparation("timeout"), 15000) };
  useHubTransitionStore.setState({ preparing: value });
}
export function hubTransitionAssetReady(actorId: string, asset: "hero" | "vehicle") {
  if (!preparation || useHubTransitionStore.getState().preparing?.actorId !== actorId) return;
  preparation.ready.add(asset);
  if (preparation.ready.size !== 2) return;
  const active = preparation;
  preparation = undefined;
  clearTimeout(active.timer);
  // Keep the prepared components mounted until the first authoritative actor
  // frame arrives, so accepting the request cannot trigger a second cold load.
  useHubTransitionStore.setState(state => ({ awaiting: state.preparing, preparing: null }));
  active.finish(true);
}
export function hubTransitionAssetPending(actorId: string, asset: "hero" | "vehicle") {
  if (useHubTransitionStore.getState().preparing?.actorId === actorId) preparation?.ready.delete(asset);
}
export function finishHubTransitionPreparation(actorId?: string) {
  const state = useHubTransitionStore.getState();
  if (actorId && state.preparing?.actorId !== actorId && state.awaiting?.actorId !== actorId) return;
  if (preparation) clearTimeout(preparation.timer);
  preparation = undefined;
  useHubTransitionStore.setState({ preparing: null, awaiting: null });
}
export function resetHubTransitions() {
  cancelHubTransitionPreparation();
  focus.clear();
  useHubTransitionStore.setState(initial);
}

const vector = (value: unknown, size: number): value is number[] => Array.isArray(value)
  && value.length === size && value.every(item => typeof item === "number" && Number.isFinite(item) && Math.abs(item) < 1e7);
/** Additive bounded public choreography only; no client pose grants authority. */
export function decodeHubTransition(value: unknown, tick: number): HubVehicleTransition | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Record<string, unknown>;
  if (!Number.isSafeInteger(v.id) || (v.id as number) < 1 || (v.kind !== "exit" && v.kind !== "enter")
    || !supportsHubTransition(v.vehicle as string) || (v.side !== 1 && v.side !== -1)
    || !Number.isSafeInteger(v.start_tick) || (v.start_tick as number) < 0 || (v.start_tick as number) > tick
    || !Number.isSafeInteger(v.duration_ticks) || (v.duration_ticks as number) < 1 || (v.duration_ticks as number) > 480
    || !vector(v.position, 3) || !vector(v.rotation, 4) || !vector(v.stance, 3)
    || typeof v.yaw !== "number" || !Number.isFinite(v.yaw)) return;
  const norm = Math.hypot(...v.rotation);
  if (Math.abs(norm - 1) > .01) return;
  return { id: v.id as number, kind: v.kind, vehicle: v.vehicle as "brz" | "camaro", side: v.side,
    start_tick: v.start_tick as number, duration_ticks: v.duration_ticks as number,
    position: [...v.position] as [number, number, number], rotation: [...v.rotation] as [number, number, number, number],
    stance: [...v.stance] as [number, number, number], yaw: v.yaw };
}
