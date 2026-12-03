import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };

const { phaseSeconds, transitionSeconds, phases, front, cyclone } = cycle;
export const weatherPeriod = phaseSeconds * phases.length;

export const weatherSchedule = weatherPeriod * cyclone.cycles;

export function smooth(a: number, b: number, v: number) {
  const f = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return f * f * (3 - 2 * f);
}

/** World-space track. Clients can seek directly to either side of the eye. */
export function cycloneTrack(seconds: number) {
  const elapsed = ((seconds % weatherSchedule) + weatherSchedule) % weatherSchedule - cyclone.passSeconds;
  const { beforeSeconds, afterSeconds, fadeSeconds, x, z, vx, vz } = cyclone;
  const life = smooth(-beforeSeconds, fadeSeconds - beforeSeconds, elapsed)
    * (1 - smooth(afterSeconds - fadeSeconds, afterSeconds, elapsed));
  return { x: x + vx * elapsed, z: z + vz * elapsed, life, elapsed };
}

function cycloneAt(seconds: number, x: number, z: number) {
  const track = cycloneTrack(seconds);
  if (!track.life) return;
  const dx = x - track.x, dz = z - track.z;
  const radius = Math.hypot(dx, dz);
  if (radius >= cyclone.outerRadius) return;
  const influence = track.life * (1 - smooth(cyclone.outerWallRadius, cyclone.outerRadius, radius));
  const wall = smooth(cyclone.eyeRadius, cyclone.wallRadius, radius);
  return { dx, dz, radius, wall, influence };
}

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

function rainAt(seconds: number, delay: number, x: number, z: number) {
  const { a, b, blend } = sample(seconds - delay);
  const rain = a.rain + (b.rain - a.rain) * blend;
  const cell = cycloneAt(seconds, x, z);
  return cell ? rain + (cell.wall - rain) * cell.influence : rain;
}

/** Rain history at the road position, independent of the vehicle's previous route. */
export function roadWetness(seconds: number, x = 0, z = 0) {
  const delay = frontDelay(x, z);
  return (rainAt(seconds, delay, x, z) + rainAt(seconds - 10, delay, x, z)
    + rainAt(seconds - 20, delay, x, z)) / 3;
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
  const weather = {
    phase: a.name, storm, windMps,
    rain: mix(a.rain, b.rain),
    cloud: mix(a.cloud, b.cloud),
    fog: mix(a.fog, b.fog),
    windX: Math.cos(angle) * windMps, windZ: Math.sin(angle) * windMps,
    swell: mix(a.swell, b.swell),
  };
  const cell = cycloneAt(seconds, x, z);
  if (!cell) return weather;

  // Interpolate vectors, so the two walls push in opposite directions.
  // Keep a little residual swell under the quiet, dry opening.
  const { dx, dz, radius, wall, influence } = cell;
  const turn = cyclone.wallWindMps * wall / Math.max(1, radius);
  const apply = (base: number, target: number) => base + influence * (target - base);
  const windX = apply(weather.windX, (1 - wall) * cyclone.eyeWindMps - dz * turn);
  const windZ = apply(weather.windZ, dx * turn);
  return {
    phase: weather.phase, storm: apply(storm, wall),
    rain: apply(weather.rain, wall), cloud: apply(weather.cloud, .1 + .9 * wall),
    fog: apply(weather.fog, .04 + .68 * wall),
    windX, windZ, windMps: Math.hypot(windX, windZ),
    swell: apply(weather.swell, cyclone.eyeSwell + (cyclone.wallSwell - cyclone.eyeSwell) * wall),
  };
}
