import type { PanelPress } from "../../controls/physicalMenuPress";
import { FITTING_TURN_STEP, turnCharacter, turnGarage } from "./fittingControlsStore";

const RADIANS_PER_MS = Math.PI / 2000;
const TAP_MS = FITTING_TURN_STEP / RADIANS_PER_MS;

type Press = {
  source: string | number;
  button: HTMLButtonElement;
  start: number;
  applied: number;
  turn: (radians: number) => void;
};

/** Only the pressed button requests frames. The 3D preview consumes its usual yaw updates. */
export function bindFittingTurnPress(group: HTMLElement) {
  const events = new window.AbortController();
  const options = { signal: events.signal };
  let active: Press | undefined;
  let frame: number | undefined;

  function buttonAt(target: EventTarget | null) {
    const button = target instanceof window.Element ? target.closest<HTMLButtonElement>("button[data-rotation]") : null;
    return button && group.contains(button) && !button.disabled && !button.closest("[inert], [hidden]") ? button : null;
  }
  function turnBy(button: HTMLButtonElement, angle: number) {
    const turn = button.dataset.rotation === "character" ? turnCharacter : turnGarage;
    turn(button.dataset.direction === "left" ? -1 : 1, angle);
  }
  function cancel() {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    frame = undefined;
    const press = active;
    active = undefined;
    if (!press) return;
    delete press.button.dataset.pressing;
    if (typeof press.source === "number" && press.button.hasPointerCapture?.(press.source))
      press.button.releasePointerCapture(press.source);
  }
  function sample(now: number, released: boolean) {
    const press = active;
    if (!press) return;
    const elapsed = Math.max(0, now - press.start);
    if (elapsed < TAP_MS && !released) return;
    const angle = Math.max(FITTING_TURN_STEP, elapsed * RADIANS_PER_MS);
    const delta = angle - press.applied;
    if (delta > 0) {
      press.applied = angle;
      press.turn(delta);
    }
  }
  function stillActive() {
    return active && !document.hidden && active.button.isConnected && buttonAt(document.activeElement) === active.button;
  }
  function tick(now: number) {
    if (!stillActive()) { cancel(); return; }
    sample(now, false);
    if (active) frame = window.requestAnimationFrame(tick);
  }
  function begin(button: HTMLButtonElement, source: Press["source"]) {
    if (active) return false;
    button.focus({ preventScroll: true });
    active = { source, button, start: window.performance.now(), applied: 0, turn: angle => turnBy(button, angle) };
    button.dataset.pressing = "";
    frame = window.requestAnimationFrame(tick);
    return true;
  }
  function release(source: Press["source"], cancelled = false) {
    if (active?.source !== source) return false;
    if (!cancelled && stillActive()) sample(window.performance.now(), true);
    cancel();
    return true;
  }

  group.addEventListener("pointerdown", event => {
    const button = buttonAt(event.target);
    if (!button || event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault();
    if (begin(button, event.pointerId)) button.setPointerCapture?.(event.pointerId);
  }, options);
  group.addEventListener("pointerup", event => release(event.pointerId), options);
  group.addEventListener("pointercancel", event => release(event.pointerId, true), options);
  group.addEventListener("lostpointercapture", event => release(event.pointerId, true), options);
  function key(event: KeyboardEvent) {
    const button = buttonAt(event.target);
    if (!button || !["Enter", "NumpadEnter", "Space"].includes(event.code)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type === "keyup") release(event.code);
    else if (!event.repeat) begin(button, event.code);
  }
  group.addEventListener("keydown", key, options);
  group.addEventListener("keyup", key, options);
  group.addEventListener("click", event => {
    // Assistive technology and programmatic activation can send a click without a physical press.
    const button = buttonAt(event.target);
    if (button && !active && event.detail === 0 && !("pointerType" in event && event.pointerType))
      turnBy(button, FITTING_TURN_STEP);
  }, options);
  window.addEventListener("avenlab:panel-press", event => {
    if (event.defaultPrevented) return;
    const { pressed, cancelled } = (event as CustomEvent<PanelPress>).detail;
    const button = buttonAt(document.activeElement);
    if (pressed ? button && begin(button, "gamepad") : release("gamepad", cancelled)) event.preventDefault();
  }, options);
  group.addEventListener("focusout", event => { if (active?.button === event.target) cancel(); }, options);
  window.addEventListener("blur", cancel, options);
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancel(); }, options);
  return () => { events.abort(); cancel(); };
}
