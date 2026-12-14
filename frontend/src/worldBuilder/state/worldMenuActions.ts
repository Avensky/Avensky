import { useEffect, useLayoutEffect, useRef, type RefObject, type KeyboardEvent } from "react";
import { isTypingTarget, type MenuAction } from "../../controls/inputRouting";

const focusable = 'a[href],[role="button"]:not([aria-disabled="true"]),[role="tab"]:not([aria-disabled="true"]),button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)';
export function visibleWorldControls(root: HTMLElement) {
  const area = root.querySelector<HTMLElement>('[role="dialog"]') ?? root.querySelector<HTMLElement>('[data-world-input-owner]') ?? root;
  return [...area.querySelectorAll<HTMLElement>(focusable)].filter(el => el.getClientRects().length > 0 && !el.closest('[inert]'));
}

/** Follow the displayed rows/columns, including a phone orientation change.
 * A layout-free DOM (or the edge of a group) retains sequential wraparound. */
export function worldFocusTarget(controls: HTMLElement[], active: HTMLElement | undefined, action: MenuAction) {
  if (!controls.length) return undefined;
  const index = active ? controls.indexOf(active) : -1;
  if (index < 0 || !active) return controls[0];
  const horizontal = action === "left" || action === "right";
  const direction = action === "up" || action === "left" ? -1 : 1;
  const from = active.getBoundingClientRect();
  if (from.width > 0 && from.height > 0) {
    const x = from.left + from.width / 2, y = from.top + from.height / 2;
    const candidates = controls.filter(control => control !== active).map(control => {
      const bounds = control.getBoundingClientRect(), dx = bounds.left + bounds.width / 2 - x, dy = bounds.top + bounds.height / 2 - y;
      const distance = (horizontal ? dx : dy) * direction;
      const cross = Math.abs(horizontal ? dy : dx);
      const aligned = horizontal ? bounds.top < from.bottom && bounds.bottom > from.top : bounds.left < from.right && bounds.right > from.left;
      return { control, distance, score: distance + cross * 2 + (aligned ? 0 : 1000) };
    }).filter(candidate => candidate.distance > 1);
    candidates.sort((a, b) => a.score - b.score);
    if (candidates.length) return candidates[0].control;
  }
  return controls[(index + direction + controls.length) % controls.length];
}

/** One input owner for the active layer. Shared GameButton owns Enter/Space. */
export function useWorldMenuActions(root: RefObject<HTMLElement | null>, route: (action: MenuAction) => void) {
  const current = useRef(route);
  useLayoutEffect(() => { current.current = route; }, [route]);
  useEffect(() => {
    const listener = (event: Event) => current.current((event as CustomEvent<MenuAction>).detail);
    window.addEventListener("avenlab:panel-action", listener);
    return () => window.removeEventListener("avenlab:panel-action", listener);
  }, []);
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || (isTypingTarget(event.target) && event.code !== "Escape")) return;
    if (event.key === "Tab" && root.current) {
      const controls = visibleWorldControls(root.current), first = controls[0], last = controls.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      return;
    }
    const actions: Record<string, MenuAction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Escape: "back", KeyQ: "previous_tab", KeyE: "next_tab" };
    const action = actions[event.code];
    if (action && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); event.stopPropagation(); current.current(action);
    }
  };
}

export function moveWorldFocus(root: HTMLElement | null, action: MenuAction) {
  if (!root) return;
  const controls = visibleWorldControls(root), index = controls.indexOf(document.activeElement as HTMLElement);
  const active = controls[index];
  if (active?.tagName === "SELECT" && ["left", "right", "activate"].includes(action)) {
    const select = active as HTMLSelectElement, direction = action === "left" ? -1 : 1;
    const options = [...select.options].filter(option => !option.disabled);
    if (!options.length) return;
    const current = options.findIndex(option => option.value === select.value);
    select.value = options[(current + direction + options.length) % options.length].value;
    select.dispatchEvent(new Event("change", { bubbles: true })); return;
  }
  if (active?.tagName === "INPUT" && (active as HTMLInputElement).type === "number" && ["left", "right"].includes(action)) {
    const input = active as HTMLInputElement, step = Number(input.step) || 1, direction = action === "left" ? -1 : 1;
    const value = Math.max(input.min ? Number(input.min) : -Infinity, Math.min(input.max ? Number(input.max) : Infinity, (Number(input.value) || 0) + direction * step));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true })); return;
  }
  if (action === "activate") { (controls[index] ?? controls[0])?.click(); return; }
  if (!["up", "down", "left", "right"].includes(action)) return;
  const next = worldFocusTarget(controls, active, action);
  next?.focus({ preventScroll: true }); next?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
