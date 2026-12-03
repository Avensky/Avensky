import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };

// Compile the same profile into the sky and water shaders. Sampling at a world
// position lets distant clouds and waves change before the front reaches the camera.
const { phases, phaseSeconds, transitionSeconds, front } = cycle;
const gl = (value: number) => value.toFixed(6);
export const weatherField = `
  const vec2 frontAxis = vec2(${gl(front.x)}, ${gl(front.z)});
  const float frontSpeed = ${gl(front.speedMps)};
  const float cycleLength = ${gl(phaseSeconds * phases.length)};
  vec3 conditionsAt(vec2 p, float seconds) {
    float t = mod(seconds - dot(p, frontAxis) / frontSpeed, cycleLength);
    const vec3 states[4] = vec3[4](
      ${phases.map(w => `vec3(${gl(w.rain)}, ${gl(w.cloud)}, ${gl(w.swell)})`).join(",\n")}
    );
    int i = min(3, int(t / ${gl(phaseSeconds)}));
    float end = float(i + 1) * ${gl(phaseSeconds)};
    return mix(states[i], states[(i + 1) % 4], smoothstep(end - ${gl(transitionSeconds)}, end, t));
  }
`;
