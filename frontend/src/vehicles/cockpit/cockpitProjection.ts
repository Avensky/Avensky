import { create } from "zustand";
import { Vector3, Vector4, type Camera, type Matrix4, type Object3D } from "three";

export type CockpitTarget = "wheel" | "lights" | "wipers" | "cruise" | "instruments" | "console" | "tuneDial" | "volumeDial" | "racingGauges";
export type CockpitRect = { x: number; y: number; width: number; height: number; visible: boolean;
  /** Exact projected native face, mapped from the element's local rectangle. */
  transform?: string;
  /** Clip interaction without changing the physical center or gesture bounds. */
  clipPath?: string };
export type CockpitCapabilities = { wheel: boolean; instruments: boolean; stalks: boolean; console: boolean };
const targetNames = ["wheel", "lights", "wipers", "cruise", "instruments", "console", "tuneDial", "volumeDial", "racingGauges"] as const;
type TargetVisibility = Record<CockpitTarget, boolean>;
const noTargets: TargetVisibility = { wheel: false, lights: false, wipers: false, cruise: false,
  instruments: false, console: false, tuneDial: false, volumeDial: false, racingGauges: false };
const noCapabilities: CockpitCapabilities = { wheel: false, instruments: false, stalks: false, console: false };
type Readiness = CockpitCapabilities & { player: string | null; active: boolean;
  /** Native screen is large enough for independent invisible tab targets. */
  consoleReadout: boolean; targets: TargetVisibility };
const empty: Readiness = { player: null, active: false, ...noCapabilities, consoleReadout: false, targets: noTargets };
export const useDriverCockpit = create<Readiness>(() => empty);
const elements = new Map<CockpitTarget, HTMLElement>();
const rects = new Map<CockpitTarget, CockpitRect>();
const obstacles = new Map<string, { token: object; rects: CockpitRect[] }>();
let owner: object | undefined;
// A fresh HUD layout can cover a stationary instrument without a camera move.
let blockerRevision = 0;
export const cockpitBlockerRevision = () => blockerRevision;

const intersects = (a: CockpitRect, b: CockpitRect) => a.visible && b.visible && a.x < b.x + b.width &&
  a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** Physical HUD controls own their space before projected cockpit targets.
 * Cache layout on mount/resize; projection never reads DOM geometry per frame. */
export function bindCockpitBlocker(key: string, element: HTMLElement, descendants?: string) {
  const token = {};
  obstacles.set(key, { token, rects: [] });
  let frame: number | null = null;
  const measure = () => {
    frame = null;
    if (obstacles.get(key)?.token !== token) return;
    // A layout ancestor can span the empty space between separate controls.
    // Only the supplied physical regions block input, never their union box.
    const bounds = (descendants ? [...element.querySelectorAll(descendants)] : [element])
      .map(node => node.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
    blockerRevision++;
    obstacles.set(key, { token, rects: bounds.map(rect => ({ x: rect.left, y: rect.top,
      width: rect.width, height: rect.height, visible: element.isConnected })) });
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
    if (obstacles.get(key)?.token === token) { obstacles.delete(key); blockerRevision++; }
  };
}

function apply(element: HTMLElement, rect?: CockpitRect) {
  element.hidden = !rect?.visible;
  if (!rect?.visible) return;
  element.style.transform = rect.transform ?? `translate3d(${rect.x}px,${rect.y}px,0)`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${rect.height}px`;
  element.style.clipPath = rect.clipPath ?? "";
}

/** DOM hit areas follow the rendered model, without updating React at frame rate. */
export function bindCockpitTarget(target: CockpitTarget, element: HTMLDivElement | null) {
  if (element) { elements.set(target, element); apply(element, rects.get(target)); }
  else elements.delete(target);
}

// Enable the separate rating controls only when both painted targets fit.
export function detailedConsole(rect?: CockpitRect) {
  return Boolean(rect?.visible && rect.width * .21 >= 44 && rect.height * .29 >= 44);
}

/** Replacement ownership belongs to the prepared local rig, never its projected
 * screen bounds. Looking away, bumps and resize can hide a hit target without
 * remounting a legacy wheel, cluster or map on the next frame. */
export function bindDriverCockpit(player: string, capabilities: CockpitCapabilities) {
  const token = {};
  const owned = { ...capabilities };
  owner = token;
  return {
    update(active: boolean, projections: Partial<Record<CockpitTarget, CockpitRect>>) {
      if (owner !== token) return;
      const previous = useDriverCockpit.getState();
      const visibility = { ...noTargets };
      for (const target of targetNames) {
        const rect = projections[target];
        visibility[target] = active && Boolean(rect?.visible);
        if (rect) rects.set(target, { ...rect, visible: visibility[target] });
        else rects.delete(target);
        const element = elements.get(target);
        if (element) apply(element, rects.get(target));
      }
      const targets = targetNames.every(target => visibility[target] === previous.targets[target])
        ? previous.targets : visibility;
      const next: Readiness = { player, active, wheel: active && owned.wheel,
        instruments: active && owned.instruments, stalks: active && owned.stalks,
        console: active && owned.console,
        consoleReadout: active && owned.console && detailedConsole(projections.console), targets };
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

/** Map a unit square to the four projected screen corners. CSS and the native
 * surface therefore share the same perspective, including an angled console. */
function panelTransform(points: readonly { x: number; y: number }[], width: number, height: number) {
  const [p0, p1, p2, p3] = points;
  const dx1 = p1.x - p3.x, dx2 = p2.x - p3.x, dx3 = p0.x - p1.x - p2.x + p3.x;
  const dy1 = p1.y - p3.y, dy2 = p2.y - p3.y, dy3 = p0.y - p1.y - p2.y + p3.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  let g = 0, h = 0;
  if (Math.abs(dx3) + Math.abs(dy3) > 1e-8) {
    if (Math.abs(determinant) < 1e-8) return undefined;
    g = (dx3 * dy2 - dx2 * dy3) / determinant;
    h = (dx1 * dy3 - dx3 * dy1) / determinant;
  }
  const a = p1.x - p0.x + g * p1.x, b = p2.x - p0.x + h * p2.x;
  const d = p1.y - p0.y + g * p1.y, e = p2.y - p0.y + h * p2.y;
  const matrix = [a / width, d / width, 0, g / width,
    b / height, e / height, 0, h / height, 0, 0, 1, 0, p0.x, p0.y, 0, 1];
  return matrix.every(Number.isFinite) ? `matrix3d(${matrix.join(",")})` : undefined;
}

/** Native screen hit areas stay on their measured face. They never enlarge or
 * move off the fascia to make a floating panel fit. A tiny face remains one
 * deliberate screen-tap; its existing expanded page provides full controls. */
export function projectCockpitPanel(root: Object3D, camera: Camera, corners: readonly Vector3[],
  viewport: { width: number; height: number }, blocked: readonly CockpitRect[] = [], focused = false): CockpitRect {
  return projectPanel(root.matrixWorld, camera, corners, viewport, blocked, false, undefined, focused);
}

/** Decorative glass shares a single model-to-clip matrix for a whole pose.
 * Only the cluster needs a valid scale measurement while hidden. */
export function projectInstrumentGlass(clipFromModel: Matrix4, corners: readonly Vector3[],
  viewport: { width: number; height: number }, face: keyof typeof instrumentGlassSize) {
  return projectPanel(clipFromModel, null, corners, viewport, noBlockers, face !== "cluster", instrumentGlassSize[face], face === "radio");
}

// Only decorative layers use a stable local box. Input regions, blockers and
// compact artwork thresholds always use the actual projected dimensions.
export const instrumentGlassSize = {
  cluster: { width: 512, height: 256 },
  radio: { width: 512, height: 240 },
  pod: { width: 96, height: 96 },
} as const;

const noBlockers: readonly CockpitRect[] = [];
const hiddenPanel: CockpitRect = { x: 0, y: 0, width: 0, height: 0, visible: false };
// Scratch only. The returned rectangle and CSS transform retain no points.
// Check the outboard top corner first when turning away from the center stack.
const panelPoints = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const cornerOrder = [1, 0, 3, 2];

function projectPanel(matrix: Matrix4, camera: Camera | null, corners: readonly Vector3[],
  viewport: { width: number; height: number }, blocked: readonly CockpitRect[], visibleOnly: boolean,
  local?: { width: number; height: number }, focused = false): CockpitRect {
  if (corners.length !== 4) return { ...hiddenPanel };
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, inFront = true;
  for (const i of cornerOrder) {
    const point = panelPoints[i].copy(corners[i]).applyMatrix4(matrix);
    if (camera) point.project(camera);
    inFront &&= point.z > -1 && point.z < 1;
    point.x = (point.x + 1) * viewport.width / 2;
    point.y = (1 - point.y) * viewport.height / 2;
    const { x, y } = point;
    if (visibleOnly && (!inFront || x < 0 || x > viewport.width || y < 0 || y > viewport.height)) return hiddenPanel;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const width = right - left, height = bottom - top;
  const rect: CockpitRect = { x: left, y: top, width, height,
    visible: inFront && width >= 8 && height >= 8 && Number.isFinite(width) && Number.isFinite(height) &&
      width <= viewport.width && height <= viewport.height &&
      left >= 0 && top >= 0 && right <= viewport.width && bottom <= viewport.height };
  if (rect.visible && blocked.some(blocker => intersects(rect, blocker))) rect.visible = false;
  // A zoomed face can extend behind the foreground pedal dock. Keep the
  // uncovered surface interactive and let the higher dock own its own pixels.
  if (rect.visible && !focused) {
    for (const group of obstacles.values()) {
      if (group.rects.some(blocker => intersects(rect, blocker))) { rect.visible = false; break; }
    }
  }
  if (visibleOnly && !rect.visible) return hiddenPanel;
  if (inFront && width >= 8 && height >= 8) rect.transform = panelTransform(panelPoints, local?.width ?? width, local?.height ?? height);
  rect.visible &&= Boolean(rect.transform);
  return rect;
}

/** A physical view reservation has no minimum size or UI-blocker filtering.
 * Clip the measured perimeter-ordered quad to the camera frustum before converting
 * to pixels, so a partly offscreen mirror reserves only its visible extent. */
export function projectCockpitKeepout(object: Object3D, camera: Camera, corners: readonly Vector3[],
  viewport: { width: number; height: number }): CockpitRect {
  const hidden: CockpitRect = { x: 0, y: 0, width: 0, height: 0, visible: false };
  if (corners.length !== 4 || !(viewport.width > 0 && viewport.height > 0)) return hidden;
  let points = corners.map(point => new Vector4(point.x, point.y, point.z, 1)
    .applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix));
  if (points.some(point => !point.toArray().every(Number.isFinite))) return hidden;
  for (const axis of ["x", "y", "z"] as const) for (const side of [-1, 1]) {
    const clipped: Vector4[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const da = a.w + a[axis] * side, db = b.w + b[axis] * side;
      if (da >= 0) clipped.push(a);
      if ((da >= 0) !== (db >= 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
    }
    points = clipped;
  }
  if (points.length < 3 || points.some(point => point.w <= 0)) return hidden;
  const pixels = points.map(point => ({ x: (point.x / point.w + 1) * viewport.width / 2,
    y: (1 - point.y / point.w) * viewport.height / 2 }));
  const x = Math.max(0, Math.min(...pixels.map(point => point.x))), y = Math.max(0, Math.min(...pixels.map(point => point.y)));
  const width = Math.min(viewport.width, Math.max(...pixels.map(point => point.x))) - x;
  const height = Math.min(viewport.height, Math.max(...pixels.map(point => point.y))) - y;
  return { x, y, width, height, visible: width > 0 && height > 0 };
}

const projected = new Vector3(), edge = new Vector3();
/** A model-space target must be in front of the eye and visibly on screen.
 * Oversized or offscreen bounds hide the hit region, not the native cockpit. */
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
  if ([...obstacles.values()].some(value => value.rects.some(blocker => intersects(rect, blocker)))) rect.visible = false;
  return rect;
}

type Point2 = { x: number; y: number };

function clipPolygon(points: Point2[], axis: "x" | "y", boundary: number, greater: boolean) {
  const output: Point2[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const insideA = greater ? a[axis] >= boundary : a[axis] <= boundary;
    const insideB = greater ? b[axis] >= boundary : b[axis] <= boundary;
    if (insideA) output.push(a);
    if (insideA !== insideB) {
      const fraction = (boundary - a[axis]) / (b[axis] - a[axis]);
      output.push({ x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction });
    }
  }
  return output;
}

/** Keep the visible physical wheel usable even when its lower rim is outside
 * the viewport or under another control. Clip its hit shape, not its element:
 * TouchStick still measures the full wheel and therefore its real center.
 * The inscribed polygon never grows beyond the projected rim. */
export function projectCockpitWheel(root: Object3D, camera: Camera, point: Vector3, radius: number,
  viewport: { width: number; height: number }): CockpitRect {
  projected.copy(point).applyMatrix4(root.matrixWorld).project(camera);
  edge.copy(point).add(new Vector3(radius, 0, 0)).applyMatrix4(root.matrixWorld).project(camera);
  const size = Math.abs(edge.x - projected.x) * viewport.width;
  const x = (projected.x + 1) * viewport.width / 2 - size / 2;
  const y = (1 - projected.y) * viewport.height / 2 - size / 2;
  const rect: CockpitRect = { x, y, width: size, height: size, visible: false };
  // Portrait can show most of the wheel while its projected diameter exceeds
  // the narrow viewport. The visible clipped rim, not a width heuristic,
  // determines usability; points crossing the eye/near plane still fail closed.
  if (!(projected.z > -1 && projected.z < 1 && edge.z > -1 && edge.z < 1 &&
    Number.isFinite(size) && size > 0 && Number.isFinite(x) && Number.isFinite(y))) return rect;
  const left = Math.max(x, 0), top = Math.max(y, 0);
  const right = Math.min(x + size, viewport.width), bottom = Math.min(y + size, viewport.height);
  if (right <= left || bottom <= top) return rect;
  let regions: CockpitRect[] = [{ x: left, y: top, width: right - left, height: bottom - top, visible: true }];
  for (const { rects } of obstacles.values()) for (const blocker of rects) {
    regions = regions.flatMap(region => {
      if (!intersects(region, blocker)) return [region];
      const l = Math.max(region.x, blocker.x), t = Math.max(region.y, blocker.y);
      const r = Math.min(region.x + region.width, blocker.x + blocker.width);
      const b = Math.min(region.y + region.height, blocker.y + blocker.height);
      // Disjoint leftovers also handle overlapping blockers without winding
      // holes accidentally exposing their shared intersection again.
      return [
        { x: region.x, y: region.y, width: region.width, height: t - region.y, visible: true },
        { x: region.x, y: b, width: region.width, height: region.y + region.height - b, visible: true },
        { x: region.x, y: t, width: l - region.x, height: b - t, visible: true },
        { x: r, y: t, width: region.x + region.width - r, height: b - t, visible: true },
      ].filter(part => part.width > 0 && part.height > 0);
    });
  }
  const circle = Array.from({ length: 64 }, (_, i) => {
    const angle = i * Math.PI / 32;
    return { x: x + size / 2 * (1 + Math.cos(angle)), y: y + size / 2 * (1 + Math.sin(angle)) };
  });
  const paths = regions.flatMap(region => {
    let polygon = clipPolygon(circle, "x", region.x, true);
    polygon = clipPolygon(polygon, "x", region.x + region.width, false);
    polygon = clipPolygon(polygon, "y", region.y, true);
    polygon = clipPolygon(polygon, "y", region.y + region.height, false);
    if (polygon.length < 3) return [];
    const area = Math.abs(polygon.reduce((sum, p, i) => {
      const next = polygon[(i + 1) % polygon.length];
      return sum + p.x * next.y - p.y * next.x;
    }, 0)) / 2;
    if (area < 1) return [];
    return [`M${polygon.map(p => `${p.x - x} ${p.y - y}`).join("L")}Z`];
  });
  rect.visible = paths.length > 0;
  if (rect.visible) rect.clipPath = `path("${paths.join(" ")}")`;
  return rect;
}
