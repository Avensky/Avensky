// Stable pure-math entry used by Node tools/tests; never imports React/renderers.
export * from "./mechanical/geometry.ts";

// Sample adjacent points, including over the ±180° seam. Keep sub-tick motion
// and discard overshoot at a volume stop so reversing works immediately.
export function dialMotion(last: number, next: number, remainder: number, degrees: number) {
  const travel = remainder + ((next - last + 540) % 360) - 180;
  const ticks = Math.trunc(travel / degrees);
  return { ticks, remainder: travel - ticks * degrees };
}
