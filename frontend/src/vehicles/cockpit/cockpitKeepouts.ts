import type { CockpitRect } from "./cockpitProjection";

// Presentation reservations have no input or legacy-HUD ownership. The native
// rig publishes geometry; utility layout consumes it in one direction only.
const owners = new Map<string, { token: object; rect?: CockpitRect }>();
const listeners = new Set<() => void>();
let rectangles: readonly CockpitRect[] = [];

function publish() {
  rectangles = [...owners.values()].flatMap(owner => owner.rect ? [owner.rect] : []);
  listeners.forEach(listener => listener());
}

export const readCockpitKeepouts = () => rectangles;
export function subscribeCockpitKeepouts(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** One reservation owner per prepared local part. Pixel rounding suppresses
 * subpixel projection noise; stale cleanup cannot remove a replacement rig. */
export function bindCockpitKeepout(key: string) {
  const token = {}, previous = owners.get(key);
  owners.set(key, { token });
  if (previous?.rect) publish();
  return {
    update(rect?: CockpitRect) {
      const owner = owners.get(key);
      if (owner?.token !== token) return;
      let next: CockpitRect | undefined;
      if (rect?.visible && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0) {
        const x = Math.round(rect.x), y = Math.round(rect.y);
        const width = Math.round(rect.x + rect.width) - x, height = Math.round(rect.y + rect.height) - y;
        if (width > 0 && height > 0) next = { x, y, width, height, visible: true };
      }
      if ((!next && !owner.rect) || (next && owner.rect && next.x === owner.rect.x && next.y === owner.rect.y &&
        next.width === owner.rect.width && next.height === owner.rect.height)) return;
      owner.rect = next;
      publish();
    },
    dispose() {
      const owner = owners.get(key);
      if (owner?.token !== token) return;
      owners.delete(key);
      if (owner.rect) publish();
    },
  };
}
