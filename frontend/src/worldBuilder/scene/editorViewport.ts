import { PerspectiveCamera, Vector3 } from "three";
import type { LayoutScopeBounds, V3, WorldLayout } from "../document/layoutDocument.ts";

export type EditorViewportRect = { x: number; y: number; width: number; height: number };
export type EditorProjectionFraming = { x: number; y: number };
export function editorFrameSubjects(doc: WorldLayout | null, tight: boolean, objectId: string | null, spawnId: string | null) {
  const objects = doc?.objects ?? [], spawns = doc?.spawns ?? [];
  if (!tight || (!objectId && !spawnId)) return {objects, spawns};
  return {objects:objects.filter(item => item.id === objectId), spawns:spawns.filter(item => item.id === spawnId)};
}

const right = (rect: EditorViewportRect) => rect.x + rect.width;
const bottom = (rect: EditorViewportRect) => rect.y + rect.height;
const overlaps = (a: EditorViewportRect, b: EditorViewportRect) =>
  a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;

/** Chrome has a small, bounded set of rectangles. Searching their edges finds
 * the largest clear stage for either a side inspector or a bottom sheet. This
 * runs only after layout changes, never in the render loop. */
export function uncoveredEditorViewport(bounds: EditorViewportRect, blockers: readonly EditorViewportRect[], gap = 8): EditorViewportRect {
  const occupied = blockers.filter(rect => rect.width > 0 && rect.height > 0).map(rect => {
    const x = Math.max(bounds.x, rect.x - gap), y = Math.max(bounds.y, rect.y - gap);
    return { x, y, width: Math.max(0, Math.min(right(bounds), right(rect) + gap) - x),
      height: Math.max(0, Math.min(bottom(bounds), bottom(rect) + gap) - y) };
  }).filter(rect => rect.width > 0 && rect.height > 0);
  const xs = [...new Set([bounds.x, right(bounds), ...occupied.flatMap(rect => [rect.x, right(rect)])])].sort((a, b) => a - b);
  const ys = [...new Set([bounds.y, bottom(bounds), ...occupied.flatMap(rect => [rect.y, bottom(rect)])])].sort((a, b) => a - b);
  let best: EditorViewportRect = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, width: 1, height: 1 };
  for (let l = 0; l < xs.length - 1; l++) for (let r = l + 1; r < xs.length; r++) {
    for (let t = 0; t < ys.length - 1; t++) for (let b = t + 1; b < ys.length; b++) {
      const candidate = { x: xs[l], y: ys[t], width: xs[r] - xs[l], height: ys[b] - ys[t] };
      if (candidate.width * candidate.height > best.width * best.height && !occupied.some(rect => overlaps(candidate, rect))) best = candidate;
    }
  }
  return best;
}

/** Measure the initial authored frame in a square, unshifted 42-degree lens.
 * The result stays fixed while users orbit, pan or dolly; recomputing it from
 * their current pose during a resize would silently undo their camera input. */
export function editorProjectionFraming(bounds: LayoutScopeBounds, position: V3, target: V3, fov = 42): EditorProjectionFraming {
  const camera = new PerspectiveCamera(fov, 1, .01, 1e7);
  camera.position.fromArray(position); camera.lookAt(new Vector3(...target)); camera.updateMatrixWorld();
  let x = .01, y = .01;
  for (const px of [bounds.min[0], bounds.max[0]]) for (const py of [bounds.min[1], bounds.max[1]]) for (const pz of [bounds.min[2], bounds.max[2]]) {
    const point = new Vector3(px, py, pz).project(camera);
    if (Number.isFinite(point.x) && Number.isFinite(point.y)) {
      x = Math.max(x, Math.abs(point.x)); y = Math.max(y, Math.abs(point.y));
    }
  }
  return { x, y };
}

/** Lens-only changes keep the orbit target, user distance and bookmark pose.
 * Both visible axes are fitted; a tall phone does not use its covered height
 * as the available editing surface. */
export function applyEditorViewport(camera: PerspectiveCamera, width: number, height: number,
  viewport: EditorViewportRect, framing: EditorProjectionFraming, preserveLens = false) {
  if (width <= 0 || height <= 0) return;
  const centerX = viewport.x + viewport.width / 2, centerY = viewport.y + viewport.height / 2;
  camera.zoom = preserveLens ? 1 : Math.max(.01, Math.min(8,
    viewport.width / (height * framing.x), viewport.height / (height * framing.y)) * .88);
  camera.setViewOffset(width, height, width / 2 - centerX, height / 2 - centerY, width, height);
}
