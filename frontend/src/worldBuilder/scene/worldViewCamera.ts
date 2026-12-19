import { create } from "zustand";
import type { V3 } from "../document/layoutDocument";
import type { PlanBounds } from "../document/mapDocument";

export const WORLD_CAMERA_EVENT = "avenlab:world-camera";
export type WorldCameraCommand = "in" | "out" | "left" | "right" | { type: "zoom-to"; zoom: number };
export type WorldViewStop = { id: "world" | "district" | "site" | "street"; label: string; zoom: number; value: number };
export type WorldViewSnapshot = {
  kind: "3d" | "plan";
  /** Eye-to-focus distance in 3D; SVG view width in Plan. Authored game metres, not GPS distance. */
  value: number;
  min: number;
  max: number;
  /** Logarithmic, 0 = widest view, 1 = closest view. */
  zoom: number;
  /** Eye Y minus focus Y, not height above terrain. Plan has no camera altitude. */
  height: number | null;
  /** Longest visible target-plane axis in 3D; longest viewBox axis in Plan. */
  span: number;
  eye: V3 | null;
  target: V3;
  stops: WorldViewStop[];
};

/** Transient presentation only. It never owns a document, scope, saved pose or collision interest. */
export const useWorldViewCamera = create<{ view: WorldViewSnapshot | null }>(() => ({ view: null }));

export function readWorldCameraCommand(value: unknown): WorldCameraCommand | null {
  if (value === "in" || value === "out" || value === "left" || value === "right") return value;
  if (value && typeof value === "object" && "type" in value && value.type === "zoom-to" &&
      "zoom" in value && typeof value.zoom === "number" && Number.isFinite(value.zoom))
    return { type: "zoom-to", zoom: Math.max(0, Math.min(1, value.zoom)) };
  return null;
}

export function sendWorldCameraCommand(value: WorldCameraCommand) {
  const command = readWorldCameraCommand(value);
  if (command && typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent(WORLD_CAMERA_EVENT, { detail: command }));
}

const validRange = (min: number, max: number) => Number.isFinite(min) && Number.isFinite(max) && min > 0 && max > min;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function worldZoomValue(zoom: number, min: number, max: number): number | null {
  if (!Number.isFinite(zoom) || !validRange(min, max)) return null;
  return Math.exp(Math.log(max) + clamp(zoom, 0, 1) * (Math.log(min) - Math.log(max)));
}

export function worldZoomFraction(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0 || !validRange(min, max)) return 0;
  return clamp((Math.log(max) - Math.log(value)) / (Math.log(max) - Math.log(min)), 0, 1);
}

export function worldCameraValue(command: unknown, current: number, min: number, max: number): number | null {
  const action = readWorldCameraCommand(command);
  if (!Number.isFinite(current) || current <= 0 || !validRange(min, max)) return null;
  if (action && typeof action === "object") return worldZoomValue(action.zoom, min, max);
  if (action === "in" || action === "out") return clamp(current * (action === "in" ? .85 : 1.15), min, max);
  return null;
}

/** View scales, not places or editing scopes. The available lens bounds determine every stop. */
export function worldViewStops(min: number, max: number): WorldViewStop[] {
  if (!validRange(min, max)) return [];
  return ([
    ["world", "Overview", 0], ["district", "Area", 1 / 3],
    ["site", "Site", 2 / 3], ["street", "Close", 1],
  ] as const).map(([id, label, zoom]) => ({ id, label, zoom, value: worldZoomValue(zoom, min, max)! }));
}

/** Dolly the eye along its current ray. The target, orientation and viewport-owned camera.zoom stay untouched. */
export function dollyWorldCamera(eye: V3, target: V3, command: unknown, min: number, max: number): V3 | null {
  if (![...eye, ...target].every(Number.isFinite)) return null;
  const offset = eye.map((n, i) => n - target[i]), distance = Math.hypot(...offset);
  const next = worldCameraValue(command, distance, min, max);
  if (next === null || distance < 1e-8) return null;
  return offset.map((n, i) => target[i] + n * next / distance) as V3;
}

/** Perspective target-plane coverage including the actual viewport lens, independent of physical residency. */
export function worldCameraViewSpan(camera: { fov: number; zoom: number; aspect: number }, distance: number): number {
  if (![camera.fov, camera.zoom, camera.aspect, distance].every(Number.isFinite) ||
      camera.fov <= 0 || camera.fov >= 180 || camera.zoom <= 0 || camera.aspect <= 0 || distance <= 0) return 0;
  return 2 * distance * Math.tan(camera.fov * Math.PI / 360) / camera.zoom * Math.max(1, camera.aspect);
}

export function worldViewSnapshot(kind: "3d" | "plan", value: number, min: number, max: number,
  target: V3, eye: V3 | null, span: number): WorldViewSnapshot | null {
  if (!validRange(min, max) || ![value, span, ...target, ...(eye ?? [])].every(Number.isFinite) || value <= 0 || span <= 0) return null;
  return { kind, value, min, max, zoom: worldZoomFraction(value, min, max),
    height: eye ? eye[1] - target[1] : null, span, target: [...target], eye: eye ? [...eye] : null,
    stops: worldViewStops(min, max) };
}

function equalView(a: WorldViewSnapshot | null, b: WorldViewSnapshot | null) {
  if (!a || !b) return a === b;
  const near = (x: number, y: number) => Math.abs(x - y) <= 1e-7 * Math.max(1, Math.abs(x), Math.abs(y));
  return a.kind === b.kind && a.min === b.min && a.max === b.max &&
    near(a.value, b.value) && near(a.span, b.span) && a.target.every((n, i) => near(n, b.target[i])) &&
    (a.eye === null ? b.eye === null : b.eye !== null && a.eye.every((n, i) => near(n, b.eye![i])));
}

let activeViewOwner: symbol | null = null;
/** Change-driven publication: at most 10 Hz while moving, exact final state on end.
 * A single trailing timeout exists only after a real changed sample; idle views schedule no work. */
export function createWorldViewPublisher(read: () => WorldViewSnapshot | null, interval = 100) {
  const owner = Symbol("world-view"); activeViewOwner = owner;
  let timer: ReturnType<typeof setTimeout> | undefined, lastAt = -Infinity, previous: WorldViewSnapshot | null = null;
  let disposed = false;
  const flush = () => {
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (disposed || activeViewOwner !== owner) return;
    const next = read();
    if (!next || equalView(previous, next)) return;
    previous = next; lastAt = Date.now();
    useWorldViewCamera.setState({ view: next });
  };
  return {
    change(settled = false) {
      if (disposed || activeViewOwner !== owner || equalView(previous, read())) return;
      const remaining = Math.max(0, interval - (Date.now() - lastAt));
      if (settled || !remaining) flush();
      else if (timer === undefined) timer = setTimeout(flush, remaining);
    },
    dispose() {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      if (activeViewOwner === owner) { activeViewOwner = null; useWorldViewCamera.setState({ view: null }); }
    },
  };
}

export function zoomPlanView(view: PlanBounds, width: number, min: number, max: number): PlanBounds {
  if (!Number.isFinite(width) || !validRange(min, max) || ![view.x, view.z, view.width, view.depth].every(Number.isFinite) ||
      view.width <= 0 || view.depth <= 0) return view;
  const next = clamp(width, min, max), ratio = next / view.width;
  return { x: view.x + view.width * (1 - ratio) / 2, z: view.z + view.depth * (1 - ratio) / 2,
    width: next, depth: view.depth * ratio };
}

export type PlanTouchPoint = { x: number; y: number };
export type PlanPinch = { view: PlanBounds; points: [PlanTouchPoint, PlanTouchPoint]; rect: { left: number; top: number; width: number; height: number } };
/** Match SVG xMidYMid/meet letterboxing, anchoring the same world point beneath the moving finger midpoint. */
export function pinchPlanView(start: PlanPinch, points: [PlanTouchPoint, PlanTouchPoint], min: number, max: number): PlanBounds {
  const { view, rect } = start;
  const distance = (p: [PlanTouchPoint, PlanTouchPoint]) => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const before = distance(start.points), after = distance(points);
  if (before < 2 || after < 2 || rect.width <= 0 || rect.height <= 0) return view;
  const next = zoomPlanView(view, view.width * before / after, min, max);
  const oldScale = Math.min(rect.width / view.width, rect.height / view.depth);
  const newScale = Math.min(rect.width / next.width, rect.height / next.depth);
  if (!Number.isFinite(oldScale + newScale) || oldScale <= 0 || newScale <= 0) return view;
  const middle = (p: [PlanTouchPoint, PlanTouchPoint], axis: "x" | "y") => (p[0][axis] + p[1][axis]) / 2;
  const local = (p: [PlanTouchPoint, PlanTouchPoint], axis: "x" | "y", scale: number, bounds: PlanBounds) =>
    (middle(p, axis) - (axis === "x" ? rect.left : rect.top) -
      ((axis === "x" ? rect.width : rect.height) - (axis === "x" ? bounds.width : bounds.depth) * scale) / 2) / scale;
  const x = view.x + local(start.points, "x", oldScale, view) - local(points, "x", newScale, next);
  const z = view.z + local(start.points, "y", oldScale, view) - local(points, "y", newScale, next);
  return Number.isFinite(x + z) ? { ...next, x, z } : view;
}
