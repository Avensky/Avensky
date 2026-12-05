// The transport stays on the air even while a long caller has the floor.
// Only run the fade clock during transitions. Read the current volume on every step.
export function broadcastMix(apply: (gain: number) => void, hold: (paused: boolean) => void) {
  let gain = 1;
  let generation = 0;
  let fade: ReturnType<typeof setInterval> | undefined;
  let release: ReturnType<typeof setTimeout> | undefined;
  function ramp(target: number, duration: number) {
    clearInterval(fade);
    const from = gain;
    if (from === target) return;
    const start = performance.now();
    fade = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / duration);
      gain = from + (target - from) * t * (2 - t);
      apply(gain);
      if (t === 1) {
        clearInterval(fade);
        if (!target) hold(true);
      }
    }, 20);
  }
  return {
    begin(long: boolean) {
      const token = ++generation;
      clearTimeout(release);
      if (!long) hold(false);
      ramp(long ? 0 : 0.58, 300);
      return () => {
        if (token !== generation) return;
        // Consecutive turns share a single uninterrupted break.
        release = setTimeout(() => {
          if (token !== generation) return;
          hold(false);
          ramp(1, 1250);
        }, 300);
      };
    },
    reset() {
      ++generation;
      clearTimeout(release);
      clearInterval(fade);
      gain = 1;
      apply(gain);
    },
  };
}
