import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };

const { phaseSeconds, transitionSeconds, phases, front } = cycle;
export const weatherPeriod = phaseSeconds * phases.length;

/** Delay in seconds along the front's direction of travel, in world metres. */
export function frontDelay(x: number, z: number) {
  return (x * front.x + z * front.z) / front.speedMps;
}

function sample(local: number) {
  const t = ((local % weatherPeriod) + weatherPeriod) % weatherPeriod;
  const i = Math.floor(t / phaseSeconds);
  const a = phases[i], b = phases[(i + 1) % phases.length];
  const u = Math.max(0, 1 - ((i + 1) * phaseSeconds - t) / transitionSeconds);
  return { t, a, b, blend: u * u * (3 - 2 * u) };
}

function rainAt(local: number) {
  const { a, b, blend } = sample(local);
  return a.rain + (b.rain - a.rain) * blend;
}

/** Rain history at the road position, independent of the vehicle's previous route. */
export function roadWetness(seconds: number, x = 0, z = 0) {
  const t = seconds - frontDelay(x, z);
  return (rainAt(t) + rainAt(t - 10) + rainAt(t - 20)) / 3;
}

/** Mirrors weather.rs. Gusts travel with the front and vary along its width. */
export function weatherAt(seconds: number, x = 0, z = 0) {
  const local = seconds - frontDelay(x, z);
  const { t, a, b, blend } = sample(local);
  const longCycle = weatherPeriod * 5;
  const slow = ((local % longCycle) + longCycle) % longCycle * 2 * Math.PI / longCycle;
  const mix = (from: number, to: number) => from + (to - from) * blend;
  const storm = mix(Number(a.name === "storm"), Number(b.name === "storm"));
  const phase = t * 2 * Math.PI / weatherPeriod;
  const across = (z * front.x - x * front.z) * .003;
  const gust = .5 + .3 * Math.sin(phase * 31 + across) + .2 * Math.sin(phase * 17 - across);
  const angle = Math.atan2(front.z, front.x) + 1.18 * Math.sin(phase * 2 + across * .25)
    + .32 * Math.sin(phase * 7 + across) + .24 * storm * Math.sin(phase * 23 + across)
    + .55 * Math.sin(slow);
  const windMps = mix(a.windMps, b.windMps) * (1 + .55 * storm * gust);
  return {
    phase: a.name, storm, windMps,
    rain: mix(a.rain, b.rain),
    cloud: mix(a.cloud, b.cloud),
    fog: mix(a.fog, b.fog),
    windX: Math.cos(angle) * windMps, windZ: Math.sin(angle) * windMps,
    swell: mix(a.swell, b.swell),
  };
}
