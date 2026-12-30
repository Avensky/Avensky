import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { installHeldMouseTurn } from "../src/controls/heldMouseTurn.ts";

function scene(t, requestLock) {
  const { window } = new JSDOM("<canvas></canvas><button>Phone</button>", { pretendToBeVisual: true });
  const { document } = window;
  const canvas = document.querySelector("canvas"), menu = document.querySelector("button");
  const root = document.documentElement;
  const original = new Map();
  for (const [name, value] of Object.entries({ window, document, HTMLElement: window.HTMLElement,
    Element: window.Element, AbortController: window.AbortController })) {
    original.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  let dispose;
  t.after(() => {
    dispose?.();
    window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  let enabled = true, hidden = false, lock = null, now = 500;
  t.mock.method(performance, "now", () => now);
  Object.defineProperties(document, {
    pointerLockElement: { get: () => lock },
    hidden: { get: () => hidden },
    visibilityState: { get: () => hidden ? "hidden" : "visible" },
  });
  const setLock = owner => {
    lock = owner;
    document.dispatchEvent(new window.Event("pointerlockchange"));
  };
  document.exitPointerLock = () => setLock(null);
  if (requestLock) canvas.requestPointerLock = requestLock;
  const captured = new Set();
  canvas.setPointerCapture = id => captured.add(id);
  canvas.hasPointerCapture = id => captured.has(id);
  canvas.releasePointerCapture = id => captured.delete(id);
  const turns = [], taps = [];
  dispose = installHeldMouseTurn(canvas, {
    enabled: () => enabled,
    turn: (x, y) => turns.push([x, y]),
    tap: (x, y) => taps.push([x, y]),
  });
  const pointer = (type, x = 100, y = 80, options = {}, target = canvas) =>
    target.dispatchEvent(new window.PointerEvent(type, {
      pointerId: 7, pointerType: "mouse", isPrimary: true, clientX: x, clientY: y, button: 0,
      buttons: type === "pointerup" ? 0 : 1, bubbles: true, cancelable: true, ...options,
    }));
  const relative = (movementX, movementY, buttons = 1) =>
    canvas.dispatchEvent(new window.MouseEvent("mousemove", {
      movementX, movementY, clientX: 100, clientY: 80, buttons, bubbles: true,
    }));
  return {
    canvas, menu, window, document, turns, taps, pointer, relative, setLock,
    disable() { enabled = false; },
    hide() { hidden = true; document.dispatchEvent(new window.Event("visibilitychange")); },
    advance(ms) { now += ms; },
    cursor(steering) { assert.equal(root.dataset.mouseSteering, steering ? "true" : undefined); },
    cancel: () => dispose.cancel(),
    cleanup() { dispose(); dispose = undefined; },
  };
}

test("free mouse movement, controls, other buttons and touch never take steering", t => {
  const s = scene(t);
  s.pointer("pointermove", 20, 40, { buttons: 0 });
  s.pointer("pointerdown", 20, 40, {}, s.menu);
  s.pointer("pointerdown", 20, 40, { button: 2, buttons: 2 });
  s.pointer("pointerdown", 20, 40, { pointerType: "touch" });
  s.pointer("pointerdown", 20, 40, { isPrimary: false });
  s.disable();
  s.pointer("pointerdown");
  s.pointer("pointermove", 400);
  s.pointer("pointerup");
  s.cursor(false);
  assert.deepEqual(s.turns, []);
  assert.deepEqual(s.taps, []);
});

test("an unlocked fallback drag hides the pointer and turns only for the held mouse", t => {
  const s = scene(t);
  s.pointer("pointerdown");
  s.cursor(true);
  s.pointer("pointermove", 600, 80, { pointerId: 8, pointerType: "touch" });
  s.pointer("pointerup", 600, 80, { pointerId: 8, pointerType: "touch" });
  s.pointer("pointermove", 103);
  assert.deepEqual(s.turns, []);
  s.pointer("pointermove", 110, 78);
  s.pointer("pointermove", 106, 79);
  s.cursor(true);
  s.pointer("pointerup", 106, 79, {}, s.window);
  s.cursor(false);
  s.pointer("pointermove", 400);
  assert.deepEqual(s.turns, [[10, -2], [-4, 1]]);
  assert.deepEqual(s.taps, []);
});

test("a short click still targets the original point exactly once and a hold does not tap", t => {
  const s = scene(t);
  s.pointer("pointerdown");
  s.pointer("pointermove", 103);
  s.pointer("pointerup", 103);
  s.window.dispatchEvent(new s.window.MouseEvent("mouseup", { button: 0 }));
  s.pointer("pointerdown");
  s.advance(451);
  s.pointer("pointerup");
  assert.deepEqual(s.turns, []);
  assert.deepEqual(s.taps, [[100, 80]]);
  s.cursor(false);
});

test("pointer lock uses relative mouse deltas exactly once, including at the screen edge", t => {
  const s = scene(t, () => {});
  s.pointer("pointerdown", 1919);
  s.setLock(s.canvas);
  s.pointer("lostpointercapture");
  s.cursor(true);
  s.pointer("pointermove", 1, 80);
  s.relative(14, -2);
  s.relative(10, 3);
  s.window.dispatchEvent(new s.window.MouseEvent("mouseup", { button: 0 }));
  s.cursor(false);
  assert.equal(s.document.pointerLockElement, null);
  s.relative(17, 0);
  assert.deepEqual(s.turns, [[14, -2], [10, 3]]);
  assert.deepEqual(s.taps, []);
});

test("a refused lock remains steerable by dragging and cancels on loss of capture", async t => {
  const s = scene(t, () => Promise.reject(new Error("Pointer lock refused")));
  s.pointer("pointerdown");
  await Promise.resolve();
  assert.ok(s.canvas.hasPointerCapture(7));
  s.pointer("pointermove", 112, 81);
  s.pointer("lostpointercapture");
  s.cursor(false);
  s.pointer("pointermove", 170);
  assert.deepEqual(s.turns, [[12, 1]]);
  assert.deepEqual(s.taps, []);
});

for (const [reason, end] of Object.entries({
  "window blur": s => s.window.dispatchEvent(new s.window.Event("blur")),
  "page hide": s => s.window.dispatchEvent(new s.window.Event("pagehide")),
  "tab switch": s => s.hide(),
  "Escape": s => s.window.dispatchEvent(new s.window.KeyboardEvent("keydown", { key: "Escape" })),
  "lock loss": s => s.setLock(null),
  "pointer cancellation": s => s.pointer("pointercancel"),
  "missing button": s => s.relative(20, 0, 0),
  "menu opening": s => { s.disable(); s.relative(20, 0); },
  "mode change": s => s.cancel(),
  "scene cleanup": s => s.cleanup(),
})) {
  test(reason + " releases the cursor without steering or selecting an object", t => {
    const s = scene(t, () => {});
    s.pointer("pointerdown");
    s.setLock(s.canvas);
    s.cursor(true);
    end(s);
    s.cursor(false);
    assert.equal(s.document.pointerLockElement, null);
    s.relative(15, 0);
    s.pointer("pointermove", 315);
    s.pointer("pointerup", 315);
    assert.deepEqual(s.turns, []);
    assert.deepEqual(s.taps, []);
  });
}

test("a delayed lock grant after release and unmount gives the pointer back", async t => {
  const request = Promise.withResolvers();
  const s = scene(t, () => request.promise);
  s.pointer("pointerdown");
  s.pointer("pointerup");
  s.cleanup();
  s.setLock(s.canvas);
  request.resolve();
  await Promise.resolve();
  assert.equal(s.document.pointerLockElement, null);
  s.cursor(false);
  s.pointer("pointerdown");
  s.cursor(false);
  assert.deepEqual(s.taps, [[100, 80]]);
});

test("cancelling a drag never releases a different surface's lock", t => {
  const s = scene(t);
  s.pointer("pointerdown");
  s.setLock(s.menu);
  s.cancel();
  s.cursor(false);
  assert.equal(s.document.pointerLockElement, s.menu);
  assert.deepEqual(s.taps, []);
});
