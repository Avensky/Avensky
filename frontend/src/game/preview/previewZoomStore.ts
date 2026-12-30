import { create } from "zustand";

// 100% is the fitted view, including when the phone rotates or the catalog closes.
export const PREVIEW_ZOOM_LEVELS = [1, 1.15, 1.35, 1.6, 1.9, 2.2, 2.6, 3];
export const usePreviewZoom = create<{ level: number }>(() => ({ level: 0 }));

/** Listen on the 3D surface only. The surrounding editors keep native scrolling. */
export function connectVehicleZoom(surface: EventTarget) {
  const touches = new Map<number, PointerEvent>();
  let pinchStart = 0, startZoom = 1, scroll = 0, lastWheel = 0;
  const last = PREVIEW_ZOOM_LEVELS.length - 1;
  const wheel = (event: Event) => {
    const e = event as WheelEvent;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (e.timeStamp - lastWheel > 180 || e.deltaY * scroll < 0) scroll = 0;
    lastWheel = e.timeStamp;
    scroll += e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 100 : 1);
    if (Math.abs(scroll) < 48) return;
    const level = usePreviewZoom.getState().level - Math.sign(scroll);
    scroll = 0;
    if (level >= 0 && level <= last) usePreviewZoom.setState({ level });
  };
  const separation = () => {
    const [a, b] = touches.values();
    return Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
  };
  const down = (event: Event) => {
    const e = event as PointerEvent;
    if (e.pointerType !== "touch") return;
    touches.set(e.pointerId, e);
    if (touches.size === 2) {
      pinchStart = separation();
      startZoom = PREVIEW_ZOOM_LEVELS[usePreviewZoom.getState().level];
    }
    if (pinchStart) e.stopImmediatePropagation();
  };
  const move = (event: Event) => {
    const e = event as PointerEvent;
    if (!pinchStart || !touches.has(e.pointerId)) return;
    // Do not replay the first finger's displacement as a turntable/orbit drag
    // when the other finger lifts. Let the normal pointerup end both drags.
    e.stopImmediatePropagation();
    if (touches.size !== 2) return;
    touches.set(e.pointerId, e);
    const zoom = startZoom * separation() / pinchStart;
    let level = usePreviewZoom.getState().level;
    while (level < last && zoom > Math.sqrt(PREVIEW_ZOOM_LEVELS[level] * PREVIEW_ZOOM_LEVELS[level + 1])) level++;
    while (level > 0 && zoom < Math.sqrt(PREVIEW_ZOOM_LEVELS[level] * PREVIEW_ZOOM_LEVELS[level - 1])) level--;
    if (level !== usePreviewZoom.getState().level) usePreviewZoom.setState({ level });
  };
  const end = (event: Event) => {
    touches.delete((event as PointerEvent).pointerId);
    if (!touches.size) pinchStart = 0;
  };
  surface.addEventListener("wheel", wheel, { passive: false });
  surface.addEventListener("pointerdown", down, true);
  surface.addEventListener("pointermove", move, true);
  surface.addEventListener("pointerup", end, true);
  surface.addEventListener("pointercancel", end, true);
  surface.addEventListener("lostpointercapture", end, true);
  return () => {
    surface.removeEventListener("wheel", wheel);
    surface.removeEventListener("pointerdown", down, true);
    surface.removeEventListener("pointermove", move, true);
    surface.removeEventListener("pointerup", end, true);
    surface.removeEventListener("pointercancel", end, true);
    surface.removeEventListener("lostpointercapture", end, true);
  };
}
