import { create } from "zustand";
import { Vector3, type Camera, type Object3D } from "three";

export type CockpitTarget = "wheel" | "lights" | "wipers" | "cruise" | "instruments" | "console" | "racingGauges";
export type CockpitRect = { x: number; y: number; width: number; height: number; visible: boolean };
type Readiness = { player: string | null; active: boolean; wheel: boolean; instruments: boolean; stalks: boolean; console: boolean; consoleReadout: boolean };
const empty: Readiness = { player: null, active: false, wheel: false, instruments: false, stalks: false, console: false, consoleReadout: false };
export const useDriverCockpit = create<Readiness>(() => empty);
const elements = new Map<CockpitTarget, HTMLElement>();
const rects = new Map<CockpitTarget, CockpitRect>();
const obstacles = new Map<string, { token: object; rect: CockpitRect }>();
let owner: object | undefined;

const intersects = (a: CockpitRect, b: CockpitRect) => a.visible && b.visible && a.x < b.x + b.width &&
  a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** Physical HUD controls own their space before projected cockpit targets.
 * Cache layout on mount/resize; projection never reads DOM geometry per frame. */
export function bindCockpitBlocker(key: string, element: HTMLElement, descendants?: string) {
  const token = {};
  obstacles.set(key, { token, rect: { x: 0, y: 0, width: 0, height: 0, visible: false } });
  let frame: number | null = null;
  const measure = () => {
    frame = null;
    if (obstacles.get(key)?.token !== token) return;
    const bounds = [element, ...(descendants ? element.querySelectorAll(descendants) : [])]
      .map(node => node.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
    const left = Math.min(...bounds.map(rect => rect.left)), top = Math.min(...bounds.map(rect => rect.top));
    const right = Math.max(...bounds.map(rect => rect.right ?? rect.left + rect.width)), bottom = Math.max(...bounds.map(rect => rect.bottom ?? rect.top + rect.height));
    obstacles.set(key, { token, rect: { x: left, y: top, width: right - left, height: bottom - top,
      visible: element.isConnected && bounds.length > 0 } });
  };
  const schedule = () => { if (frame === null) frame = window.requestAnimationFrame(measure); };
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
  measure(); observer?.observe(element);
  if (descendants) element.querySelectorAll(descendants).forEach(node => observer?.observe(node));
  window.addEventListener("resize", schedule);
  window.visualViewport?.addEventListener("resize", schedule);
  return () => {
    if (frame !== null) window.cancelAnimationFrame(frame);
    observer?.disconnect();
    window.removeEventListener("resize", schedule);
    window.visualViewport?.removeEventListener("resize", schedule);
    if (obstacles.get(key)?.token === token) obstacles.delete(key);
  };
}

function apply(element: HTMLElement, rect?: CockpitRect) {
  element.hidden = !rect?.visible;
  if (!rect?.visible) return;
  element.style.transform = `translate3d(${rect.x}px,${rect.y}px,0)`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
}

/** DOM hit areas follow the rendered model, without updating React at frame rate. */
export function bindCockpitTarget(target: CockpitTarget, element: HTMLDivElement | null) {
  if (element) { elements.set(target, element); apply(element, rects.get(target)); }
  else elements.delete(target);
}

export function bindDriverCockpit(player: string) {
  const token = {};
  owner = token;
  return {
    update(active: boolean, projections: Partial<Record<CockpitTarget, CockpitRect>>, instruments: boolean) {
      if (owner !== token) return;
      for (const target of ["wheel", "lights", "wipers", "cruise", "instruments", "console", "racingGauges"] as const) {
        const rect = projections[target];
        if (rect) rects.set(target, { ...rect, visible: active && rect.visible });
        else rects.delete(target);
        const element = elements.get(target);
        if (element) apply(element, rects.get(target));
      }
      const previous = useDriverCockpit.getState();
      const next = { player, active, wheel: active && Boolean(projections.wheel?.visible),
        instruments: active && instruments && Boolean(projections.instruments?.visible),
        console: active && Boolean(projections.console?.visible),
        consoleReadout: active && Boolean(projections.console?.visible && projections.console.height >= 96),
        stalks: active && ["lights", "wipers", "cruise"].every(key => projections[key as CockpitTarget]?.visible) };
      if (Object.keys(next).some(key => next[key as keyof Readiness] !== previous[key as keyof Readiness]))
        useDriverCockpit.setState(next);
    },
    dispose() {
      if (owner !== token) return;
      owner = undefined;
      rects.clear();
      elements.forEach(element => apply(element));
      useDriverCockpit.setState(empty);
    },
  };
}

/** The small factory head unit gets three 44px touch targets. Expand around its
 * projected center only while the face is visible and the row clears other
 * controls. A larger face also gets the live readout above the tab row. */
export function projectCockpitPanel(root: Object3D, camera: Camera, corners: readonly Vector3[],
  viewport: { width: number; height: number }, blocked: readonly CockpitRect[] = []): CockpitRect {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, inFront = corners.length === 4;
  for (const point of corners) {
    projected.copy(point).applyMatrix4(root.matrixWorld).project(camera);
    inFront &&= projected.z > -1 && projected.z < 1;
    const x = (projected.x + 1) * viewport.width / 2, y = (1 - projected.y) * viewport.height / 2;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const sourceWidth = right - left, sourceHeight = bottom - top;
  const width = Math.max(144, sourceWidth), height = sourceHeight >= 96 ? sourceHeight : 44;
  const centerX = (left + right - width) / 2, centerY = (top + bottom - height) / 2;
  let x = centerX, y = centerY;
  const occupied = [...blocked, ...[...obstacles.values()].map(value => value.rect)].filter(rect => rect.visible);
  const fits = (px: number, py: number) => px >= 0 && py >= 0 && px + width <= viewport.width && py + height <= viewport.height &&
    !occupied.some(rect => px < rect.x + rect.width && px + width > rect.x && py < rect.y + rect.height && py + height > rect.y);
  if (!fits(x, y)) {
    // A 44px stalk may just touch the radio row on a short phone. Keep the
    // target on its actual fascia while allowing at most 16px of clearance.
    const xs = [centerX, ...occupied.flatMap(rect => [rect.x - width - 2, rect.x + rect.width + 2])];
    const ys = [centerY, ...occupied.flatMap(rect => [rect.y - height - 2, rect.y + rect.height + 2])];
    let distance = Infinity;
    for (const px of xs) for (const py of ys) {
      const travel = Math.hypot(px - centerX, py - centerY);
      if (travel <= 16 && travel < distance && fits(px, py)) { x = px; y = py; distance = travel; }
    }
  }
  return { x, y, width, height,
    visible: inFront && Number.isFinite(width) && Number.isFinite(height) && sourceWidth >= 48 && sourceHeight >= 16 &&
      width <= viewport.width * .5 && height <= viewport.height * .5 && left >= 0 && top >= 0 &&
      right <= viewport.width && bottom <= viewport.height && fits(x, y) };
}

const projected = new Vector3(), edge = new Vector3();
/** A model-space target must be in front of the eye and visibly on screen.
 * Oversized or offscreen wheel bounds use the existing accessible HUD fallback. */
export function projectCockpitTarget(root: Object3D, camera: Camera, point: Vector3, radius: number,
  viewport: { width: number; height: number }, minimum = 44): CockpitRect {
  projected.copy(point).applyMatrix4(root.matrixWorld).project(camera);
  edge.copy(point).add(new Vector3(radius, 0, 0)).applyMatrix4(root.matrixWorld).project(camera);
  const size = Math.max(minimum, Math.abs(edge.x - projected.x) * viewport.width);
  const x = (projected.x + 1) * viewport.width / 2 - size / 2;
  const y = (1 - projected.y) * viewport.height / 2 - size / 2;
  const rect = { x, y, width: size, height: size,
    visible: projected.z > -1 && projected.z < 1 && Number.isFinite(size) &&
      size < viewport.width * .8 && x + size > 0 && x < viewport.width &&
      y + size > 0 && y < viewport.height && projected.y > -1.15 && projected.y < 1 };
  if ([...obstacles.values()].some(value => intersects(rect, value.rect))) rect.visible = false;
  return rect;
}
