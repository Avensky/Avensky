import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };

// Compile the same profile into the sky and water shaders. Sampling at a world
// position lets distant clouds and waves change before the front reaches the camera.
const { phases, phaseSeconds, transitionSeconds, front, cyclone: c } = cycle;
const gl = (value: number) => value.toFixed(6);
export const weatherField = `
  const vec2 frontAxis = vec2(${gl(front.x)}, ${gl(front.z)});
  const float frontSpeed = ${gl(front.speedMps)};
  const float cycleLength = ${gl(phaseSeconds * phases.length)};
  vec3 cycloneTrack(float seconds) {
    float elapsed = mod(seconds, cycleLength * ${gl(c.cycles)}) - ${gl(c.passSeconds)};
    float life = smoothstep(${gl(-c.beforeSeconds)}, ${gl(c.fadeSeconds - c.beforeSeconds)}, elapsed)
      * (1. - smoothstep(${gl(c.afterSeconds - c.fadeSeconds)}, ${gl(c.afterSeconds)}, elapsed));
    vec2 center = vec2(${gl(c.x)}, ${gl(c.z)}) + elapsed * vec2(${gl(c.vx)}, ${gl(c.vz)});
    return vec3(center, life);
  }
  vec2 cycloneBands(float r) {
    return vec2(smoothstep(${gl(c.eyeRadius)}, ${gl(c.wallRadius)}, r),
      1. - smoothstep(${gl(c.outerWallRadius)}, ${gl(c.outerRadius)}, r));
  }
  vec3 conditionsAt(vec2 p, float seconds) {
    float t = mod(seconds - dot(p, frontAxis) / frontSpeed, cycleLength);
    const vec3 states[4] = vec3[4](
      ${phases.map(w => `vec3(${gl(w.rain)}, ${gl(w.cloud)}, ${gl(w.swell)})`).join(",\n")}
    );
    int i = min(3, int(t / ${gl(phaseSeconds)}));
    float end = float(i + 1) * ${gl(phaseSeconds)};
    vec3 base = mix(states[i], states[(i + 1) % 4], smoothstep(end - ${gl(transitionSeconds)}, end, t));
    vec3 track = cycloneTrack(seconds);
    if (track.z <= 0.) return base;
    vec2 bands = cycloneBands(distance(p, track.xy));
    vec3 target = mix(vec3(0., .1, ${gl(c.eyeSwell)}), vec3(1., 1., ${gl(c.wallSwell)}), bands.x);
    return mix(base, target, track.z * bands.y);
  }
`;
