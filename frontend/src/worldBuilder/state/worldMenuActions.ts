import { useEffect, useLayoutEffect, useRef, type RefObject, type KeyboardEvent } from "react";
import { isTypingTarget, type MenuAction } from "../../controls/inputRouting";

const focusable = '[role="button"]:not([aria-disabled="true"]),[role="tab"]:not([aria-disabled="true"]),button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)';
export function visibleWorldControls(root: HTMLElement) {
  const area = root.querySelector<HTMLElement>('[role="dialog"]') ?? root;
  return [...area.querySelectorAll<HTMLElement>(focusable)].filter(el => el.getClientRects().length > 0 && !el.closest('[inert]'));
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
  const direction = action === "up" || action === "left" ? -1 : 1;
  const next = controls[(index + direction + controls.length) % controls.length];
  next?.focus({ preventScroll: true }); next?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
