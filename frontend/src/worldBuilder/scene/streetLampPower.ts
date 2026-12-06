/** Outdoor fixtures turn on at dusk or under a dense weather front. */
export function streetLampPower(night: number, cloud: number, fog: number) {
  const darkness = Math.max(night, (cloud - .7) / .25, (fog - .38) / .36);
  return Math.max(0, Math.min(1, darkness));
}
