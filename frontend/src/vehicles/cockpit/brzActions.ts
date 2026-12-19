import type { Camera, Object3D, Vector3 } from "three";
import { create } from "zustand";
import { projectCockpitTarget } from "./cockpitProjection";

export type BrzAction = {
  id: string;
  label: string;
  description?: string;
  point: Vector3;
  radius: number;
  /** Full hit width in CSS pixels before clipping against adjacent controls. */
  minimum?: number;
  activate: () => void;
  activateHeld?: () => void;
  /** Timed physical action. Sample the required duration at initial contact. */
  holdMs?: () => number;
  enabled?: () => boolean;
  pressed?: () => boolean;
  turn?: (steps: number) => void;
};

type Control = {
  action: BrzAction;
  bind: (element: HTMLDivElement | null) => void;
  available: () => boolean;
};
export const useBrzActions = create<{ controls: readonly Control[] }>(() => ({ controls: [] }));

// Cut a padded hit area along the perpendicular bisector to every close
// neighbour. A tap lands on the closest actual switch, independent of DOM
// order. Leave the physical screen, wheel and HUD in charge of their inputs.
type Point = { x: number; y: number };
function clipCell(polygon: Point[], dx: number, dy: number) {
  const limit = (dx * dx + dy * dy) / 2;
  const result: Point[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const da = dx * a.x + dy * a.y - limit;
    const db = dx * b.x + dy * b.y - limit;
    if (da <= 0) result.push(a);
    if ((da <= 0) !== (db <= 0)) {
      const t = da / (da - db);
      result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return result;
}

export function bindBrzActions(actions: readonly BrzAction[]) {
  let dirty = true;
  const cells = actions.map(action => ({
    action, x: 0, y: 0, radius: 0, visible: false, element: null as HTMLDivElement | null,
    pressed: undefined as boolean | undefined,
  }));
  const controls: Control[] = cells.map(cell => ({
    action: cell.action,
    available: () => cell.visible && useBrzActions.getState().controls === controls && cell.action.enabled?.() !== false,
    bind(element) {
      cell.element = element;
      cell.pressed = undefined;
      if (element) element.hidden = true;
      dirty = true;
    },
  }));
  useBrzActions.setState({ controls });
  return {
    update(root: Object3D, camera: Camera, size: { width: number; height: number }, active: boolean) {
      if (useBrzActions.getState().controls !== controls) return;
      for (const cell of cells) {
        const { action, element } = cell;
        if (!element) continue;
        const rect = active && action.enabled?.() !== false
          ? projectCockpitTarget(root, camera, action.point, action.radius, size, action.minimum ?? 10) : undefined;
        const x = rect ? Math.round(rect.x + rect.width / 2) : 0;
        const y = rect ? Math.round(rect.y + rect.height / 2) : 0;
        const visible = !!rect?.visible && x >= 0 && y >= 0 && x < size.width && y < size.height;
        const radius = rect ? Math.max(18, Math.round(rect.width / 2)) : 0;
        if (visible !== cell.visible || x !== cell.x || y !== cell.y || cell.radius !== radius) dirty = true;
        cell.x = x; cell.y = y; cell.radius = radius; cell.visible = visible;
        const pressed = action.pressed?.();
        if (pressed !== undefined && cell.pressed !== pressed) {
          element.firstElementChild?.setAttribute("aria-pressed", String(pressed));
          cell.pressed = pressed;
        }
      }
      if (!dirty) return;
      dirty = false;
      for (const cell of cells) {
        const { element, visible, radius: r, x, y } = cell;
        if (!element) continue;
        element.hidden = !visible;
        if (!visible) continue;
        let polygon = [{x:-r,y:-r},{x:r,y:-r},{x:r,y:r},{x:-r,y:r}];
        for (const other of cells) {
          if (other === cell || !other.visible) continue;
          const dx = other.x - x, dy = other.y - y;
          if (Math.abs(dx) > r * 2 || Math.abs(dy) > r * 2) continue;
          polygon = clipCell(polygon, dx, dy);
        }
        element.style.transform = `translate3d(${x - r}px,${y - r}px,0)`;
        element.style.width = element.style.height = `${r * 2}px`;
        element.style.clipPath = `polygon(${polygon.map(p => `${p.x+r}px ${p.y+r}px`).join(",")})`;
      }
    },
    dispose() {
      if (useBrzActions.getState().controls === controls) useBrzActions.setState({ controls: [] });
    },
  };
}
