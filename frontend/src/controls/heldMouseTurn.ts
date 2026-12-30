// Use the same horizontal sensitivity inside and outside the garage.
export const MOUSE_TURN_RADIANS = .004;

type MouseLook = {
  enabled(): boolean;
  turn(dx: number, dy: number): void;
  tap?(x: number, y: number): void;
};

type Press = {
  id: number; x: number; y: number; started: number;
  lastX: number; lastY: number; dx: number; dy: number; moved: boolean; locked: boolean;
};

// A late pointer lock grant must never hide the cursor after release or
// interfere with another surface taking control.
const active = new WeakMap<Document, Press>();

export function installHeldMouseTurn(surface: HTMLElement, options: MouseLook) {
  const doc = surface.ownerDocument;
  const win = doc.defaultView!;
  const scope = new win.AbortController();
  const listen = { signal: scope.signal, capture: true };
  let press: Press | undefined;

  function cancel() {
    const old = press;
    if (!old) return;
    press = undefined;
    if (active.get(doc) === old) {
      active.delete(doc);
      delete doc.documentElement.dataset.mouseSteering;
      if (doc.pointerLockElement === surface) doc.exitPointerLock?.();
    }
    if (surface.hasPointerCapture?.(old.id)) surface.releasePointerCapture(old.id);
  }
  function lockChanged() {
    if (doc.pointerLockElement === surface) {
      if (press) press.locked = true;
      else if (!active.has(doc)) doc.exitPointerLock?.();
    } else if (press?.locked || doc.pointerLockElement) cancel();
  }
  function capture(p: Press) {
    if (press !== p || doc.pointerLockElement) return;
    // Denied/unsupported lock still gives bounded drag on the play surface.
    try { surface.setPointerCapture?.(p.id); } catch { /* Window listeners handle release. */ }
  }
  function down(e: PointerEvent) {
    if (e.pointerType !== "mouse" || e.button !== 0 || e.isPrimary === false ||
        e.defaultPrevented || doc.hidden || doc.pointerLockElement || active.has(doc) || !options.enabled()) return;
    const p: Press = { id: e.pointerId, x: e.clientX, y: e.clientY, started: performance.now(),
      lastX: e.clientX, lastY: e.clientY, dx: 0, dy: 0, moved: false, locked: false };
    active.set(doc, p);
    press = p;
    doc.documentElement.dataset.mouseSteering = "true";
    if (!surface.requestPointerLock) return capture(p);
    try {
      const request = surface.requestPointerLock();
      request?.then(lockChanged, () => capture(p));
    } catch { capture(p); }
  }
  function move(e: MouseEvent, dx: number, dy: number) {
    const p = press;
    if (!p) return;
    if (!(e.buttons & 1) || !options.enabled() || doc.hidden) return cancel();
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    // Disambiguate a click without losing any travel on an actual drag.
    if (!p.moved) {
      p.dx += dx;
      p.dy += dy;
      if (Math.hypot(p.dx, p.dy) <= 3) return;
      p.moved = true;
      dx = p.dx;
      dy = p.dy;
    }
    if (dx || dy) options.turn(dx, dy);
  }
  function up(e: MouseEvent) {
    const p = press;
    if (!p || e.button !== 0 || ("pointerId" in e && p.id !== e.pointerId)) return;
    const tap = !p.moved && performance.now() - p.started <= 450 && !doc.hidden && options.enabled();
    cancel();
    if (tap) options.tap?.(p.x, p.y);
  }
  surface.addEventListener("pointerdown", down, listen);
  // Locked browsers report relative motion on mousemove. Don't also
  // apply a pointermove from the same event.
  win.addEventListener("mousemove", e => {
    if (press && doc.pointerLockElement === surface) move(e, e.movementX, e.movementY);
  }, listen);
  win.addEventListener("pointermove", e => {
    const p = press;
    if (!p || p.id !== e.pointerId || doc.pointerLockElement) return;
    const dx = e.clientX - p.lastX, dy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    move(e, dx, dy);
  }, listen);
  win.addEventListener("pointerup", up, listen);
  win.addEventListener("mouseup", up, listen);
  win.addEventListener("pointercancel", e => { if (press?.id === e.pointerId) cancel(); }, listen);
  surface.addEventListener("lostpointercapture", e => {
    if (press?.id === e.pointerId && doc.pointerLockElement !== surface) cancel();
  }, listen);
  doc.addEventListener("pointerlockchange", lockChanged, listen);
  doc.addEventListener("pointerlockerror", () => { if (press) capture(press); }, listen);
  win.addEventListener("blur", cancel, listen);
  win.addEventListener("pagehide", cancel, listen);
  win.addEventListener("keydown", e => { if (e.key === "Escape") cancel(); }, listen);
  doc.addEventListener("visibilitychange", () => { if (doc.hidden) cancel(); }, listen);
  return Object.assign(() => { cancel(); scope.abort(); }, { cancel });
}
