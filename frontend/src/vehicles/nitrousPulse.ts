// One short vent on the rising edge of actual boost. No retrigger on held input.
export function purgePulse(now: number, start: number) {
  const t = (now - start) / .36;
  return t >= 0 && t < 1 ? Math.min(1, t * 12) * (1 - t) ** 2 : 0;
}
