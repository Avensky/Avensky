import { crewedKayak } from "../social/kayakSeat";
import { canDrive } from "../../controls/inputRouting";
import { greetingChoice, greetingPeer, nextGreeting, type GreetingKind } from "./hubGreetings";
import { socket } from "../../net/rustSocket";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { benchAction } from "./hubBenches";
import { hubEnabled, supportsHubWalking, useHubStore, type HubActor } from "./hubStore";
import { canServiceHood, type HoodAction } from "./hoodService";
import { interactWithQuest } from "./hubQuestClient";
import { interactWithUri } from "./uriPrologueClient";
import { create } from "zustand";
import { followHubYaw, hubPositionJump, returnHubOrbit, steerHubMotion, wrapHubYaw } from "./hubMovement";
import { cancelHubTransitionPreparation, finishHubTransitionPreparation, hubTransitionLocked, prepareHubTransition, supportsHubTransition, useHubTransitionStore } from "./hubTransitionStore";

type Device = "keyboard" | "gamepad" | "touch";
const intent = new Map<Device, { device: Device; x: number; z: number; run: boolean }>();
const heldRun = new Set<Device>();
const heldClimb = new Set<Device>();
let jump = 0;
let lastMotion = 0;
let request = 0;
let cameraYaw = 0;
let cameraOrbit = 0;
let lastLook = -Infinity;
let cameraLooking = false;
let heading: { player: string; world: number; yaw: number; feet: readonly number[] } | undefined;
export const useHubPaceStore = create<{ runMode: boolean; held: boolean; greeting: GreetingKind }>(() => ({ runMode: false, held: false, greeting: "handshake" }));

function updateHeldRun() {
  const held = heldRun.size > 0;
  if (useHubPaceStore.getState().held !== held) useHubPaceStore.setState({ held });
}

export function hubMode(): "foot" | "vehicle" | null {
  if (!hubEnabled) return null;
  const connection = useNetworkStore.getState(), hub = useHubStore.getState();
  if (!connection.connected || hub.world === null || hub.world !== connection.room_id) return null;
  if (crewedKayak(connection.snapshot?.entities ?? [], connection.playerId)) return null;
  if (connection.playerId && hub.actors[connection.playerId]) return "foot";
  return supportsHubWalking(connection.getMe()?.vehicle_id) ? "vehicle" : null;
}

function seated() {
  const { playerId } = useNetworkStore.getState();
  const actor = useHubStore.getState().actors[playerId];
  return !!actor?.bench || actor?.taxi?.stage === "riding";
}

export function setHubMove(device: Device, x: number, z: number, run = false) {
  if (hubMode() !== "foot" || !canDrive() || hubTransitionLocked() || seated()) { releaseHubMove(device); return; }
  if (device === "keyboard" && run && !heldRun.has(device) && !x && !z) cycleGreeting();
  if (run) heldRun.add(device); else heldRun.delete(device);
  updateHeldRun();
  if (x || z) intent.set(device, { device, x, z, run });
  else intent.delete(device);
}
export function setHubClimb(device:Device,held:boolean) {
  if(held && hubMode()==="foot" && canDrive() && !hubTransitionLocked() && !seated())
    heldClimb.add(device);
  else heldClimb.delete(device);
}
export function releaseHubMove(device?: Device) {
  if (device) { intent.delete(device); heldRun.delete(device); heldClimb.delete(device); }
  else { intent.clear(); heldRun.clear(); heldClimb.clear(); }
  updateHeldRun();
}
export function resetHubControls() {
  releaseHubMove();
  jump = 0;
  lastMotion = 0;
  cameraYaw = 0;
  cameraOrbit = 0;
  cameraLooking = false;
  lastLook = -Infinity;
  heading = undefined;
  useHubPaceStore.setState({ runMode: false, held: false, greeting: "handshake" });
}
export function jumpInHub() {
  const player=useNetworkStore.getState().playerId;
  if (hubMode()==="foot" && canDrive() && !hubTransitionLocked() &&
      !seated() && !useHubStore.getState().actors[player]?.vaulting)
    jump=(jump+1)>>>0;
}
// While facing an available player, reuse the pace control without changing
// the walking speed the player returns to after the greeting.
function cycleGreeting() {
  const hub = useHubStore.getState(), player = useNetworkStore.getState().playerId;
  const peer = greetingPeer(hub, player);
  if (!peer || hub.actors[player].greeting || hub.actors[peer].greeting) return false;
  useHubPaceStore.setState(state => ({ greeting: nextGreeting(state.greeting) }));
  return true;
}
export function toggleHubRun() {
  if (hubMode() === "foot" && canDrive() && !hubTransitionLocked() && !seated() && !cycleGreeting()) useHubPaceStore.setState(state => ({ runMode: !state.runMode }));
}
export function setHubCameraYaw(yaw: number) { cameraYaw = wrapHubYaw(yaw); cameraOrbit = 0; }
export function setHubCameraLooking(value: boolean) { cameraLooking = value; }

function walkingHeading(player: string, world: number, actor: HubActor, reset = false) {
  if (!heading || heading.player !== player || heading.world !== world || reset || hubPositionJump(heading.feet, actor.feet))
    heading = { player, world, yaw: actor.yaw, feet: actor.feet };
  else heading.feet = actor.feet;
  return heading;
}

function canTurn(actor: HubActor) {
  return !actor.dead && !actor.bench && !actor.transition && !actor.climbing && !actor.vaulting &&
    !actor.parkour && !actor.greeting && !actor.partner && actor.taxi?.stage !== "riding";
}

export function canSteerHubWalker(player: string) {
  const hub = useHubStore.getState(), actor = hub.actors[player];
  return !!actor && hub.pending == null && player === useNetworkStore.getState().playerId &&
    hubMode() === "foot" && canDrive() && canTurn(actor) && !hubTransitionLocked(player);
}

/** Mouse motion and forward input share the same retained heading between
 * network ticks. Only the authority moves the feet. Never predict remote poses
 * or override server-led climbing, greetings, boarding and relocation. */
export function hubSteeringYaw(actor: HubActor): number | undefined {
  if (!heading || heading.player !== actor.id || heading.world !== useHubStore.getState().world ||
    actor.id !== useNetworkStore.getState().playerId || !canTurn(actor) ||
    hubPositionJump(heading.feet, actor.feet) || hubTransitionLocked(actor.id)) return;
  return heading.yaw;
}

export function turnHubWalker(amount: number) {
  const player = useNetworkStore.getState().playerId;
  if (!Number.isFinite(amount) || !amount || !canSteerHubWalker(player)) return;
  const hub = useHubStore.getState();
  const facing = walkingHeading(player, hub.world!, hub.actors[player]);
  facing.yaw = wrapHubYaw(facing.yaw + amount);
  setHubCameraYaw(facing.yaw);
}

export function turnHubCamera(amount: number) {
  if (!Number.isFinite(amount) || !amount || !canDrive() || hubTransitionLocked()) return;
  cameraOrbit = Math.max(-Math.PI * .85, Math.min(Math.PI * .85, cameraOrbit + amount));
  lastLook = performance.now();
}
export function getHubCameraYaw() { return wrapHubYaw(cameraYaw + cameraOrbit); }
export function advanceHubCameraYaw(actorYaw: number, delta: number, now = performance.now(), steeringYaw?: number) {
  cameraYaw = steeringYaw ?? followHubYaw(cameraYaw, actorYaw, delta);
  if (!cameraLooking && now - lastLook > 180) cameraOrbit = returnHubOrbit(cameraOrbit, delta);
  return getHubCameraYaw();
}

export function hubMotion(x: number, z: number, yaw: number) {
  const magnitude = Math.max(1, Math.hypot(x, z));
  return { x: (Math.sin(yaw) * z - Math.cos(yaw) * x) / magnitude,
    z: (Math.cos(yaw) * z + Math.sin(yaw) * x) / magnitude };
}

/** Return true while on foot so the normal input clock never feeds the parked car. */
export function sendHubMotion(connection: WebSocket, now: number, forceNeutral: boolean,
  greeting?: { peer: string; kind: GreetingKind | "cancel" }) {
  if (hubMode() !== "foot") {
    heading = undefined;
    if (hubTransitionLocked()) {
      releaseHubMove();
      // Let the regular sender deliver a neutral vehicle packet. In particular,
      // touch pedals cannot keep feeding the car while exit assets prepare.
      useInputStore.getState().releaseControls();
    }
    return false;
  }
  if (seated()) {
    releaseHubMove();
    jump = 0;
    heading = undefined;
    return true;
  }
  if (!forceNeutral && !greeting && now - lastMotion < 49) return true;
  const hub = useHubStore.getState(), player = useNetworkStore.getState().playerId;
  const world = hub.world!, actor = hub.actors[player];
  const locked = hubTransitionLocked(player);
  const facing = walkingHeading(player, world, actor, locked || !canTurn(actor));
  const enabled = canDrive();
  const active = forceNeutral || !enabled || locked || actor.vaulting === true ||
    document.visibilityState === "hidden" ? undefined : [...intent.values()].at(-1);
  const onWall = actor.climbing === true || actor.parkour?.kind === "ledge_leap";
  // Mouse supplies the keyboard heading. A/D travel across that bearing,
  // while the touch and controller sticks retain their analog steering.
  const motion = !onWall && active?.device === "keyboard"
    ? { ...hubMotion(active.x, active.z, facing.yaw), yaw: facing.yaw }
    : steerHubMotion(onWall ? actor.yaw : facing.yaw, onWall ? 0 : active?.x ?? 0,
      active?.z ?? 0, lastMotion ? (now - lastMotion) / 1000 : .05);
  facing.yaw = motion.yaw;
  const climbing = Boolean(heldClimb.size && !locked && !forceNeutral &&
    actor.vaulting !== true && enabled);
  connection.send(JSON.stringify({ type: "hub_motion", world_id: world, ...motion,
    // Neutral phone packets can arrive after travel but before the new actor
    // snapshot. Leave the server's arrival heading intact during that window.
    yaw: enabled ? motion.yaw : undefined,
    greeting: !forceNeutral && !locked && !active && !climbing && document.visibilityState !== "hidden" ? greeting : undefined,
    run: Boolean(active && (active.run || useHubPaceStore.getState().runMode)),
    climb: climbing,
    climb_vertical: climbing ? active?.z ?? 0 : 0,
    climb_lateral: climbing ? active?.x ?? 0 : 0,
    jump: locked ? 0 : jump }));
  lastMotion = now;
  return true;
}

// Ask only on interaction, and confirm the same car is still selected before
// spending the live call ticket. A walker never sends a destination or pose.
async function helpFlipCar(world: number, target: string) {
  const id = ++request;
  releaseHubMove();
  useInputStore.getState().releaseControls();
  useHubStore.setState({ pending: id, notice: null });
  let notice = "";
  try {
    const { righting } = await requestSocial("roadside", { world, command: "right_status", target });
    const current = useHubStore.getState();
    const focus = current.selected ?? current.nearby;
    if (current.pending !== id || current.world !== world || hubMode() !== "foot" || !canDrive()
        || seated() || hubTransitionLocked() || focus?.id !== target || !focus.rollover) return;
    if (!righting || typeof righting !== "object" || !("ticket" in righting)
        || typeof righting.ticket !== "string" || !righting.ticket.trim()) {
      notice = "Stand still beside the car. The driver needs an open tow call.";
      return;
    }
    const result = await requestSocial("roadside", { world, command: "right", id: righting.ticket });
    notice = result.righted === true ? "Car upright. Damage remains." : "Could not confirm recovery.";
  } catch (error) {
    notice = error instanceof Error ? error.message : "Unable to reach roadside assistance.";
  } finally {
    const current = useHubStore.getState();
    if (current.pending === id && current.world === world) {
      useHubStore.setState({ pending: null, notice: notice || null, noticeRevision: current.noticeRevision + 1 });
    }
  }
}

/** The interaction button and F/Y must point at the same nearby attempt.
 * Explicit selections, a bench and the player's own reachable door win. */
export function nearbyBoarding(hub: ReturnType<typeof useHubStore.getState>, player: string) {
  const self = hub.actors[player], target = hub.selected ?? hub.nearby;
  if (!self?.grounded || self.dead || self.bench || self.transition || self.boarding || self.taxi ||
      (target?.reachable && (target.kind === "quest" || target.id === player || target.rollover))) return;
  let nearest = Infinity, token: number | undefined;
  for (const actor of Object.values(hub.actors)) {
    if (!actor.boarding || actor.id === player || (hub.selected && hub.selected.id !== actor.id)) continue;
    const door = actor.transition?.stance ?? actor.feet;
    const distance = Math.hypot(self.feet[0] - door[0], self.feet[2] - door[2]);
    if (distance <= 1.8 && Math.abs(self.feet[1] - door[1]) <= 1 && distance < nearest) {
      nearest = distance;
      token = actor.boarding;
    }
  }
  return token;
}

function sendInteraction(connection: WebSocket, world: number | null, id: number, target: string | null | undefined) {
  connection.send(JSON.stringify({ type: "hub_interact", world_id: world, request: id, target }));
}

/** Never unlock locally after a request has left the browser. An interrupt
 * during the round trip follows this preparation only, on this connection. */
export function cancelBoarding() {
  const state = useHubTransitionStore.getState();
  if (state.preparing) { cancelHubTransitionPreparation(); return true; }
  const player = useNetworkStore.getState().playerId;
  const connection = socket, world = useHubStore.getState().world;
  if (!connection || connection.readyState !== WebSocket.OPEN || world === null || !player) return false;
  const cancel = (token: number) => {
    if (socket !== connection || connection.readyState !== WebSocket.OPEN || useHubStore.getState().world !== world) return;
    // Cancellation must not invalidate the timeout of the original interaction.
    sendInteraction(connection, world, 0, "cancel-entry:" + token);
  };
  if (state.boarding[player]) { cancel(state.boarding[player]); return true; }
  const waiting = state.awaiting;
  if (waiting?.kind !== "enter" || waiting.actorId !== player) return false;
  if (!queuedCancel.has(waiting)) {
    queuedCancel.add(waiting);
    const stop = useHubTransitionStore.subscribe(next => {
      if (next.awaiting !== waiting || next.boarding[player]) {
        stop();
        if (next.awaiting === waiting && next.boarding[player]) cancel(next.boarding[player]);
      }
    });
  }
  return true;
}
const queuedCancel = new WeakSet<object>();

export function interactInHub() { performInteraction(); }
export function serviceHood(action: HoodAction) { performInteraction(action); }

function performInteraction(hood?: HoodAction) {
  const mode = hubMode();
  const hub = useHubStore.getState();
  if (!mode || !canDrive() || hub.pending !== null || hubTransitionLocked() || !socket || socket.readyState !== WebSocket.OPEN) return;
  const network = useNetworkStore.getState(), player = network.playerId;
  const actor = hub.actors[player];
  if (actor?.vaulting || actor?.taxi?.stage === "riding" || (hood && actor?.bench)) return;
  const block = !hood && mode === "foot" ? nearbyBoarding(hub, player) : undefined;
  if (block && actor?.blocking === block) return;
  const peer = !hood && !block && mode === "foot" && greetingPeer(hub, player);
  if (peer) {
    const pace = useHubPaceStore.getState();
    const kind = greetingChoice(hub.actors[player], hub.actors[peer], pace.greeting);
    sendHubMotion(socket, performance.now(), false, { peer, kind });
    return;
  }
  const bench = !hood && !block && mode === "foot" ? benchAction(hub, player, useWorldStore.getState().map) : undefined;
  const target = bench || block ? null : hub.selected ?? hub.nearby;
  const car = network.getMe();
  if (hood) {
    const age = performance.now() - (network.snapshot?.received_at_ms ?? -Infinity);
    if (mode !== "foot" || !canServiceHood(hub.actors[player], car) || !(age >= 0 && age < 500)) {
      useHubStore.setState(state => ({ notice: "Wait beside the front of your parked car and try again.", noticeRevision: state.noticeRevision + 1 }));
      return;
    }
  } else if (mode === "foot" && target?.kind === "quest") {
    releaseHubMove();
    useInputStore.getState().releaseControls();
    useHubStore.setState({ selected: target });
    if (!interactWithUri(target.id)) interactWithQuest(target.id);
    return;
  }
  if (!hood && mode === "foot" && target?.kind === "vehicle" && target.id !== player && target.rollover && hub.world !== null) {
    void helpFlipCar(hub.world, target.id);
    return;
  }
  if (!hood && !bench && !block && mode === "foot" && (target?.id !== player || !target.reachable)) {
    useHubStore.setState(state => ({ notice: "Select your parked car and stand beside its door.", noticeRevision: state.noticeRevision + 1 }));
    return;
  }
  if (mode === "vehicle" && car && Math.abs(car.speed) > .25) {
    useHubStore.setState(state => ({ notice: "Stop and let your car settle before opening its door.", noticeRevision: state.noticeRevision + 1 }));
    return;
  }
  const id = ++request;
  resetHubControls();
  useInputStore.getState().releaseControls();
  useHubStore.setState({ pending: id, notice: null });
  const send = () => {
    if (useHubStore.getState().pending !== id || useHubStore.getState().world !== hub.world || !canDrive()
      || !socket || socket.readyState !== WebSocket.OPEN) {
      finishHubTransitionPreparation(player);
      if (useHubStore.getState().pending === id) useHubStore.setState({ pending: null });
      return;
    }
    resetHubControls();
    sendInteraction(socket, hub.world, id, block ? "block-entry:" + block : hood ?? bench ?? (mode === "foot" ? target?.id : null));
    window.setTimeout(() => {
      if (request !== id) return; // A rejected attempt must never clear a later retry.
      const current = useHubStore.getState();
      if (current.world !== hub.world || (current.pending !== id && useHubTransitionStore.getState().awaiting?.actorId !== player)) return;
      finishHubTransitionPreparation(player);
      useHubStore.setState(state => ({ pending: null, notice: "Waiting for the world. Try again once your connection has caught up.", noticeRevision: state.noticeRevision + 1 }));
    }, 3000);
  };
  const model = car?.vehicle_id;
  if (!hood && !bench && !block && supportsHubTransition(model)) {
    prepareHubTransition({ actorId: player, vehicle: model, kind: mode === "foot" ? "enter" : "exit" }, (ready, reason) => {
      if (ready) { send(); return; }
      resetHubControls();
      if (useHubStore.getState().pending === id) useHubStore.setState(state => ({ pending: null,
        notice: reason === "timeout" ? "Your character or car could not finish loading. Please try again." : null,
        noticeRevision: state.noticeRevision + 1 }));
    });
  } else {
    if (mode === "foot" && !hood && !bench && !block && target?.id === player)
      useHubTransitionStore.setState({ awaiting: { actorId: player, kind: "enter" } });
    send();
  }
}

export function receiveHubResult(message: Record<string, unknown>) {
  const state = useHubStore.getState();
  if (!hubEnabled || state.world === null || state.world !== message.world_id || state.pending !== message.request) return;
  resetHubControls();
  if (typeof message.message === "string" || message.walking === false) finishHubTransitionPreparation();
  useInputStore.getState().releaseControls();
  useHubStore.setState({ pending: null, selected: null, nearby: null,
    notice: typeof message.message === "string" ? message.message : null, noticeRevision: state.noticeRevision + 1 });
}
