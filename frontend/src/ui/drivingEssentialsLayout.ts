import { observeHudLayout, setHudStyle } from "./hud/observeHudLayout";

const layouts = ".hud-top-left,.hud-utilities,.ctf-match-hud,.touch-pause-button";

/** Layout-only observations: physics packets never measure or move the rail. */
export function layoutDrivingEssentials(rail: HTMLElement) {
  const stack = rail.closest<HTMLElement>(".hub-driving-stack");
  if (!stack) return;
  let safe = { left: 12, right: 12, top: 8 };
  const resetBaseline = () => {
    for (const property of ["left", "right", "top", "width"]) stack.style.removeProperty(property);
    const css = window.getComputedStyle(stack);
    safe = { left: Number.parseFloat(css.left) || 12, right: Number.parseFloat(css.right) || 12,
      top: Number.parseFloat(css.top) || 8 };
  };
  const readTargets = () => [rail, ...document.querySelectorAll(layouts)];
  const measure = () => {
    const width = window.innerWidth;
    const portrait = width <= 600;
    const boxes = (selector: string) => [...document.querySelectorAll(selector)].map(node => node.getBoundingClientRect()).filter(box => box.width > 0 && box.height > 0);
    const instruments = boxes(".hud-top-left"), utilities = boxes(".hud-utilities");
    const gap = 10;
    let left = safe.left, top = safe.top, railWidth = Math.min(336, width - safe.left - safe.right);
    if (portrait) {
      railWidth = width - safe.left - safe.right;
      for (const box of instruments) top = Math.max(top, box.bottom + gap);
    } else {
      const laneLeft = Math.max(safe.left, ...instruments.map(box => box.right + gap));
      const laneRight = Math.min(width - safe.right, ...utilities.map(box => box.left - gap));
      if (laneRight - laneLeft >= 250) {
        railWidth = Math.min(336, laneRight - laneLeft);
        left = Math.max(laneLeft, Math.min((width - railWidth) / 2, laneRight - railWidth));
      } else {
        left = safe.left;
        for (const box of instruments) top = Math.max(top, box.bottom + gap);
      }
    }
    for (const box of boxes(".ctf-match-hud,.touch-pause-button")) {
      if (box.right > left && box.left < left + railWidth) top = Math.max(top, box.bottom + gap);
    }
    setHudStyle(stack, "left", `${left}px`);
    setHudStyle(stack, "right", "auto");
    setHudStyle(stack, "top", `${top}px`);
    setHudStyle(stack, "width", `${railWidth}px`);
  };
  resetBaseline();
  measure();
  window.addEventListener("resize", resetBaseline);
  const stop = observeHudLayout(stack, readTargets, measure, document.body);
  return () => { stop(); window.removeEventListener("resize", resetBaseline); };
}
