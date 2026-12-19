// The recording and procedural fallback share the same pressure history.
// Trigger once across a gradual pedal lift, including a shift on a later tick.
export function createTurboResponse() {
  let pressure = 0, elapsed = 0, armedAt: number | undefined, nextRelease = 0;
  return {
    get pressure() { return pressure; },
    reset() {
      pressure = elapsed = nextRelease = 0;
      armedAt = undefined;
    },
    step(twin: boolean, rpm: number, load: number, shift: boolean, dt: number) {
      elapsed += dt;
      const target = load * Math.min(1, Math.max(0, (rpm - (twin ? 1100 : 1600)) / (twin ? 3500 : 4100)));
      let vent = 0;
      if (armedAt !== undefined && (load < .2 || shift)) {
        const held = elapsed - armedAt;
        armedAt = undefined;
        // Use pre-lift pressure. Very short taps must not play a full valve burst.
        if (pressure > .18 && held >= .12 && elapsed >= nextRelease) {
          vent = pressure ** 2;
          nextRelease = elapsed + .22;
          pressure *= shift ? .62 : .34;
        }
      } else if (armedAt === undefined && load > .55 && elapsed >= nextRelease) armedAt = elapsed;
      const lag = target > pressure ? (twin ? .16 : .36) : .21;
      pressure += (target - pressure) * (1 - Math.exp(-dt / lag));
      return vent;
    },
  };
}
