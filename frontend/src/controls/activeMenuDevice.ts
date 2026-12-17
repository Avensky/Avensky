import { createStore } from "zustand/vanilla";
import type { MenuInputDevice } from "./inputDevice";

export const activeMenuDevice = createStore<MenuInputDevice | null>(() => null);

export function reportMenuDevice(device: MenuInputDevice | null) {
  if (activeMenuDevice.getState() !== device) activeMenuDevice.setState(device, true);
}

export function listenForMenuInput() {
  let pendingTouch: number | null = null;
  let timer: number | undefined;
  function clearTouch() {
    window.clearTimeout(timer);
    pendingTouch = null;
  }
  function finishTouch() {
    clearTouch();
    reportMenuDevice("touch");
  }
  function pointer(event: PointerEvent) {
    const direct = event.pointerType === "touch" || event.pointerType === "pen";
    if (direct && pendingTouch !== null && !event.isPrimary) return;
    clearTouch();
    // A change of hints can reflow the button between touch-down and the browser's click.
    if (direct && (event.target as Element)?.closest?.("[data-preserve-touch-layout]") &&
        activeMenuDevice.getState() !== "touch") {
      pendingTouch = event.pointerId;
      return;
    }
    reportMenuDevice(direct ? "touch" : "keyboard");
  }
  function release(event: PointerEvent) {
    if (pendingTouch === null || pendingTouch !== event.pointerId) return;
    if (event.type === "pointercancel") finishTouch();
    // Controls such as sliders and a removed tile can finish without emitting a click.
    else timer = window.setTimeout(finishTouch, 400);
  }
  function click(event: MouseEvent) {
    if (pendingTouch === null || (!event.detail && !("pointerType" in event && event.pointerType))) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(finishTouch, 0);
  }
  function key(event: KeyboardEvent) {
    if (!event.repeat) { clearTouch(); reportMenuDevice("keyboard"); }
  }
  window.addEventListener("pointerdown", pointer, { capture: true, passive: true });
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);
  window.addEventListener("click", click, true);
  window.addEventListener("keydown", key, true);
  return () => {
    clearTouch();
    window.removeEventListener("pointerdown", pointer, true);
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", release, true);
    window.removeEventListener("click", click, true);
    window.removeEventListener("keydown", key, true);
  };
}
