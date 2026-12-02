import { observeHudLayout, setHudStyle } from "./hud/observeHudLayout";

const layouts = ".hud-top-left,.hud-utilities,.ctf-match-hud,.touch-pause-button";
const physicalControls = ".wheel-hud,.driving-pedals,.mechanical-shifter,.mechanical-handbrake,.ignition-hud,.hud-assists,.center-combat-dock";

/** Layout-only observations: physics packets never measure or move the rail. */
export function layoutDrivingEssentials(rail: HTMLElement) {
  const stack = rail.closest<HTMLElement>(".hub-driving-stack");
  if (!stack) return;
  let safe = { left: 12, right: 12, top: 8, bottom: 12 };
  const resetBaseline = () => {
    for (const property of ["left", "right", "top", "width"]) stack.style.removeProperty(property);
    const css = window.getComputedStyle(stack);
    safe = { left: Number.parseFloat(css.left) || 12, right: Number.parseFloat(css.right) || 12,
      top: Number.parseFloat(css.top) || 8, bottom: Number.parseFloat(css.marginBottom) || 12 };
  };
  const readTargets = () => [rail, ...stack.querySelectorAll(".hub-quest-readout"), ...document.querySelectorAll(`${layouts},${physicalControls}`)];
  const measure = () => {
    const width = window.innerWidth, height = window.innerHeight;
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
    const detailsWidth = portrait && utilities.length
      ? Math.max(104, Math.min(railWidth, ...utilities.map(box => box.left - left - gap))) : railWidth;
    setHudStyle(stack, "--driving-details-width", `${detailsWidth}px`);
    const contentTop = top + rail.getBoundingClientRect().height + gap;
    let bottom = height - safe.bottom;
    for (const box of boxes(physicalControls)) {
      if (box.top > contentTop && box.right > left && box.left < left + detailsWidth) bottom = Math.min(bottom, box.top - gap);
    }
    const detailsHeight = Math.max(88, bottom - contentTop);
    setHudStyle(stack, "--driving-details-height", `${detailsHeight}px`);
    for (const details of stack.querySelectorAll<HTMLElement>(".hub-quest-readout")) {
      details.dataset.scrollLimited = String(details.scrollHeight > detailsHeight + 1);
    }
  };
  resetBaseline();
  measure();
  window.addEventListener("resize", resetBaseline);
  const stop = observeHudLayout(stack, readTargets, measure, document.body);
  return () => { stop(); window.removeEventListener("resize", resetBaseline); };
}
