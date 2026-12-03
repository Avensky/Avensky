import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };

const { phaseSeconds, transitionSeconds, phases } = cycle;
export const weatherPeriod = phaseSeconds * phases.length;

/** Sample the server's simulation clock. No wall time, random seed or client timers. */
export function weatherAt(seconds: number) {
  const t = ((seconds % weatherPeriod) + weatherPeriod) % weatherPeriod;
  const i = Math.floor(t / phaseSeconds);
  const a = phases[i], b = phases[(i + 1) % phases.length];
  const u = Math.max(0, 1 - ((i + 1) * phaseSeconds - t) / transitionSeconds);
  const blend = u * u * (3 - 2 * u);
  const mix = (from: number, to: number) => from + (to - from) * blend;
  return {
    phase: a.name,
    rain: mix(a.rain, b.rain),
    cloud: mix(a.cloud, b.cloud),
    fog: mix(a.fog, b.fog),
    windMps: mix(a.windMps, b.windMps),
    swell: mix(a.swell, b.swell),
  };
}
