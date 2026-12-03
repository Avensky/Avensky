import { observeHudLayout, setHudStyle } from "./hud/observeHudLayout";

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom" | "width" | "height">;

/** Keep the center anchor and clear actual hit areas, including transparent levers. */
export function bottomCenterControlPlacement(width: number, height: number, control: { width: number; height: number }, bottom: number, occupied: Box[]) {
  const left = (width - control.width) / 2, right = left + control.width, gap = 8;
  let top = height - bottom - control.height;
  // Lift only this control, never the instrumentation or physical controls.
  for (const box of occupied.filter(box => box.width > 0 && box.height > 0).sort((a, b) => b.top - a.top)) {
    if (box.right + gap <= left || box.left - gap >= right || box.bottom + gap <= top || box.top - gap >= top + control.height) continue;
    top = box.top - gap - control.height;
  }
  return { left, bottom: Math.max(bottom, height - top - control.height) };
}

/** Map expansion is deliberately absent from this dock's layout dependencies. */
export function layoutWorldComms(element: HTMLElement) {
  const selector = ".center-combat-dock,.mechanical-shifter,.mechanical-handbrake,.driving-pedals,.wheel-hud,.wheel-ignition-station,.console-foot-controls > .hud-group,.console-foot-controls > .ignition-hud,.turret-aim-module,.turret-actions,.drive-actions-slot,.drive-actions-fallback,.hub-actions,.hub-move-stick,.hub-foot-help";
  const targets = () => [...document.querySelectorAll(selector)];
  let safeBottom = 12;
  const baseline = () => {
    element.style.removeProperty("bottom");
    safeBottom = Number.parseFloat(window.getComputedStyle(element).bottom) || 12;
  };
  const measure = () => {
    const box = element.getBoundingClientRect();
    const placement = bottomCenterControlPlacement(window.innerWidth, window.innerHeight,
      { width: box.width || 104, height: box.height || 44 }, safeBottom, targets().map(node => node.getBoundingClientRect()));
    const changed = element.style.bottom !== `${placement.bottom}px`;
    setHudStyle(element, "bottom", `${placement.bottom}px`);
    const hub = document.querySelector<HTMLElement>(".hub-controls");
    const clearance = `${placement.bottom + (box.height || 44) + 8}px`;
    if (hub) setHudStyle(hub, "--hub-comms-clearance", clearance);
    setHudStyle(document.documentElement, "--world-comms-clearance", clearance);
    // Position changes do not trigger ResizeObserver. The utility column yields
    // to this reserved control, never the other way around.
    if (changed) window.dispatchEvent(new Event("avensky:comms-layout"));
  };
  baseline(); measure();
  window.addEventListener("resize", baseline);
  const stop = observeHudLayout(element, () => [element, ...targets()], measure, document.body);
  return () => {
    stop(); window.removeEventListener("resize", baseline);
    document.querySelector<HTMLElement>(".hub-controls")?.style.removeProperty("--hub-comms-clearance");
    document.documentElement.style.removeProperty("--world-comms-clearance");
  };
}
