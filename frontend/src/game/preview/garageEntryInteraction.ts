import { clampGarageElevation } from "./garageOrbitAngles.ts";
import { createGarageOrbitIdle } from "./garageOrbitIdle.ts";
import { isCharacterTap } from "../../../../packages/dialogue-catalog/poke.mjs";

export type EntryMotion = {
  yaw: number; pitch: number; dragging: boolean; lastInput?: number; dragStarted?: number; targetYaw?: number; targetPitch?: number;
  stickActive?: boolean; onFoot?: boolean;
  steer?: (angle: number, tilt: number) => void;
  cancelSteering?: () => void;
  idle?: ReturnType<typeof createGarageOrbitIdle>;
  invalidate?: () => void;
};

export type ActorInput = { hit: (clientX: number, clientY: number) => boolean; turn: (radians: number) => void; poke?: () => void };
const IDLE_MS = 18000;
const DRAG_RADIANS_PER_PIXEL = .004;
const STICK_RADIANS_PER_SECOND = 2;

/** Input lives with the room, so grabbing during GLB loading cancels the entrance offset too. */
export function installGarageEntryInteraction(motion: EntryMotion, interactivePreview: () => boolean, getActor?: () => ActorInput | undefined) {
  motion.idle = createGarageOrbitIdle(() => {
    if (motion.onFoot) return;
    motion.targetYaw = undefined;
    motion.targetPitch = undefined;
    // An on-demand room may have drawn its previous frame before the entire hold.
    motion.lastInput = performance.now();
    motion.invalidate?.();
  });
  let pointer: { id: number; x: number; y: number; startX: number; startY: number; started: number; maxTravel: number; cancelled: boolean; actor?: ActorInput } | null = null;
  let idleTimer = 0;
  let lastActivity = 0;
  let wakePointer: number | undefined;
  let swallowClickUntil = 0;
  const root = document.documentElement;
  const isLogin = () => !!document.querySelector("form.garage-credentials") && !interactivePreview();
  const checkIdle = () => {
    idleTimer = 0;
    if (!isLogin()) return;
    const remaining = lastActivity + IDLE_MS - performance.now();
    if (remaining > 0) idleTimer = window.setTimeout(checkIdle, remaining);
    else if (!pointer && !document.activeElement?.matches("input,textarea") && !document.querySelector(".text-keyboard")) {
      root.dataset.garageUiIdle = "true";
    }
  };
  const wake = () => {
    lastActivity = performance.now();
    if (root.dataset.garageUiIdle) delete root.dataset.garageUiIdle;
    if (!idleTimer && isLogin()) idleTimer = window.setTimeout(checkIdle, IDLE_MS);
  };
  const scope = new window.AbortController();
  const capture = { signal: scope.signal, capture: true };
  document.addEventListener("pointerdown", event => {
    const login = isLogin();
    if (login && root.dataset.garageUiIdle === "true") {
      wake();
      wakePointer = event.pointerId;
      swallowClickUntil = performance.now() + 600;
      event.preventDefault(); event.stopImmediatePropagation();
      return;
    }
    if (login) wake();
    if (pointer && event.pointerId !== pointer.id) pointer.cancelled = true;
    // A thumb on the walk pad is usually the primary pointer. The other
    // thumb can still turn the camera without releasing the stick.
    const secondThumb = motion.onFoot && event.pointerType === "touch";
    if (event.button !== 0 || (!event.isPrimary && !secondThumb) || pointer || interactivePreview()) return;
    const target = event.target as Element;
    if (login ? target.closest(".garage-entry-card,.garage-entry-header,.garage-notices,.text-keyboard-overlay")
        : !target.closest(".garage-orbit-surface")) return;
    // The walk surface handles the mouse directly, including drags over
    // the actor. A station, sign-in or character preview keeps its orbit.
    if (motion.steer && event.pointerType === "mouse") return;
    const actor = getActor?.();
    const hit = event.isPrimary && actor?.hit(event.clientX, event.clientY) ? actor : undefined;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, started: performance.now(), maxTravel: 0, cancelled: false, actor: hit };
    root.setPointerCapture(event.pointerId);
    event.preventDefault();
    if (hit && !motion.steer) return;
    motion.idle?.cancel();
    motion.dragging = true;
    motion.dragStarted = performance.now();
    motion.lastInput = motion.dragStarted;
    if (motion.steer) return;
    if (root.dataset.garageReady !== "true") {
      motion.yaw = motion.pitch = 0;
      motion.targetYaw = motion.targetPitch = 0;
    }
    motion.targetYaw ??= motion.yaw; motion.targetPitch ??= motion.pitch;
    motion.invalidate?.();
  }, capture);
  document.addEventListener("pointermove", event => {
    if (root.dataset.garageUiIdle === "true") wake();
    else if (idleTimer) lastActivity = performance.now();
    if (!pointer || pointer.id !== event.pointerId) return;
    if (motion.steer) {
      pointer.maxTravel = Math.max(pointer.maxTravel, Math.hypot(event.clientX-pointer.startX,event.clientY-pointer.startY));
      if (pointer.maxTravel <= 8) return;
      motion.steer((pointer.x - event.clientX) * DRAG_RADIANS_PER_PIXEL,
        (event.clientY - pointer.y) * DRAG_RADIANS_PER_PIXEL);
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      return;
    }
    if (pointer.actor) {
      pointer.maxTravel = Math.max(pointer.maxTravel, Math.hypot(event.clientX-pointer.startX,event.clientY-pointer.startY));
      if(pointer.maxTravel<=8)return; // Taps do not rotate the actor.
      if (!pointer.cancelled && pointer.actor === getActor?.()) pointer.actor.turn((event.clientX - pointer.x) * .008);
      pointer.x = event.clientX; pointer.y = event.clientY;
      return;
    }
    const yaw = (motion.targetYaw ?? motion.yaw) + (event.clientX - pointer.x) * DRAG_RADIANS_PER_PIXEL;
    const pitch = clampGarageElevation((motion.targetPitch ?? motion.pitch) + (event.clientY - pointer.y) * DRAG_RADIANS_PER_PIXEL);
    pointer.x = event.clientX; pointer.y = event.clientY;
    if (yaw === motion.targetYaw && pitch === motion.targetPitch) return;
    motion.targetYaw = yaw; motion.targetPitch = pitch;
    motion.invalidate?.();
  }, capture);
  const release = (event: PointerEvent) => {
    if (wakePointer !== undefined && wakePointer === event.pointerId) {
      wakePointer = undefined;
      swallowClickUntil = performance.now() + 600;
      event.preventDefault(); event.stopImmediatePropagation();
    }
    if (!pointer || pointer.id !== event.pointerId) return;
    if (motion.dragging && (motion.targetYaw || motion.targetPitch)) motion.idle?.arm();
    const press = pointer;
    pointer = null; motion.dragging = false;
    const now=performance.now();
    motion.lastInput = now;
    const travel=Math.max(press.maxTravel,Math.hypot(event.clientX-press.startX,event.clientY-press.startY));
    if (press.actor?.poke && press.actor===getActor?.() && !interactivePreview() && !document.hidden &&
        isCharacterTap({durationMs:now-press.started,maxTravelPx:travel,endHit:true,cancelled:press.cancelled||event.type!=="pointerup"}) &&
        press.actor.hit(event.clientX,event.clientY)) press.actor.poke();
    if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
    motion.invalidate?.();
    wake();
  };
  document.addEventListener("pointerup", release, capture);
  document.addEventListener("pointercancel", release, capture);
  root.addEventListener("lostpointercapture", event => {
    if (event.target === root && pointer?.id === event.pointerId) release(event);
  }, capture);
  document.addEventListener("click", event => {
    if (performance.now() < swallowClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, capture);
  document.addEventListener("keydown", event => {
    if (!isLogin()) return;
    if (root.dataset.garageUiIdle === "true") {
      event.preventDefault(); event.stopImmediatePropagation();
    }
    wake();
  }, capture);
  for (const event of ["focusin", "input", "wheel"]) document.addEventListener(event, wake, { signal: scope.signal });
  window.addEventListener("avensky:garage-ready", wake, { signal: scope.signal });
  window.addEventListener("avensky:portal-form", wake, { signal: scope.signal });
  window.addEventListener("avensky:garage-activity", wake, { signal: scope.signal });
  window.addEventListener("avenlab:panel-action", event => {
    if (root.dataset.garageUiIdle === "true" && isLogin()) event.stopImmediatePropagation();
    wake();
  }, { signal: scope.signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      pointer = null; motion.dragging = false; wakePointer = undefined;
      if (motion.targetYaw || motion.targetPitch) motion.idle?.arm();
    } else {
      motion.lastInput = performance.now();
      wake();
      if (motion.yaw || motion.pitch) motion.invalidate?.();
    }
  }, { signal: scope.signal });
  scope.signal.addEventListener("abort", () => {
    window.clearTimeout(idleTimer);
    motion.idle?.cancel();
    motion.idle = undefined;
  }, { once: true });
  return scope;
}

/** Integrate deflection so slowly letting go also keeps the chosen angle. */
export function moveGarageOrbitStick(motion: EntryMotion, x: number, y: number, elapsed: number) {
  const active = Boolean(x || y);
  if (motion.dragging || !active && !motion.stickActive) return;
  if (motion.steer) {
    motion.stickActive = active;
    if (active) motion.steer(x * STICK_RADIANS_PER_SECOND * elapsed, y * STICK_RADIANS_PER_SECOND * elapsed);
    return;
  }
  if (active) {
    if (!motion.stickActive) {
      motion.lastInput = performance.now();
      motion.idle?.cancel();
    }
    const yaw = (motion.targetYaw ?? motion.yaw) - x * STICK_RADIANS_PER_SECOND * elapsed;
    const pitch = clampGarageElevation((motion.targetPitch ?? motion.pitch) + y * STICK_RADIANS_PER_SECOND * elapsed);
    motion.stickActive = true;
    if (yaw === motion.targetYaw && pitch === motion.targetPitch) return;
    motion.targetYaw = yaw;
    motion.targetPitch = pitch;
    motion.invalidate?.();
  } else {
    motion.stickActive = false;
    if (motion.targetYaw || motion.targetPitch) motion.idle?.arm();
  }
}
