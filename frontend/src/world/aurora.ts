import { smooth, weatherAt, weatherSchedule } from "./weather.ts";

/** The curtains share a world direction and clock. Only local cloud cover can
 * hide them from a second observer. Time is a phase in radians for the shader. */
export function auroraAt(seconds: number, x: number, z: number) {
  const t = ((seconds % weatherSchedule) + weatherSchedule) % weatherSchedule;
  const time = t * (2 * Math.PI / weatherSchedule);
  const { rain, cloud, fog } = weatherAt(seconds, x, z);
  // Two bright intervals per schedule. The first clear night and the
  // Harbor overlook at 480 seconds both fall near an activity peak.
  const activity = .5 + .5 * Math.cos(2 * time + .6);
  const cover = smooth(0, .5, Math.max(rain, cloud, fog));
  return { intensity: smooth(.24, .96, activity) * (1 - cover), time };
}

// Shared by the sky and reflected sea rays. Integer harmonics and wrapped
// noise cells keep the curtains seamless at the azimuth and clock boundaries.
export const auroraShader = `
  float auroraNoise(float angle, float cells) {
    float p = angle * (.159154943 * cells);
    vec2 n = fract(mod(floor(p) + vec2(0., 1.), cells) * .1031);
    n *= n + 33.33;
    n = fract(n * n * 2.);
    float u = fract(p);
    return mix(n.x, n.y, u * u * (3. - 2. * u));
  }
  vec3 auroraLight(vec3 direction, float time) {
    float h = direction.y;
    if (h <= .008 || h >= .98) return vec3(0.);
    float az = atan(direction.z, -direction.x);
    float a = az + h * (.15 * sin(az + .74) - .17);
    float bend = sin(3. * a + 5. * time + .6);
    float fold = sin(7. * a + 1.8 * bend - 8. * time - .8);
    float ripple = sin(19. * a + 2.6 * fold + 7. * time);
    float base = .19 + .083 * bend + .049 * fold + .022 * ripple;
    base += .005 * sin(43. * a + 3. * ripple - 11. * time);
    float u = a + .037 * fold + .013 * ripple - time;
    float stream = auroraNoise(u, 128.);
    float rays = auroraNoise(u + .012 * bend, 768.);
    float veil = .5 + .5 * sin(5. * a + 2. * bend - 6. * time + 1.2);
    float power = (.1 + .9 * veil) * (.08 + .66 * stream + .69 * rays);
    float y = h - base;
    float glow = exp2(-abs(y) * 18.);
    float curtain = smoothstep(-.016, .013, y) * exp2(-max(y, 0.) * (9. + 9. * (1. - stream)));
    vec3 bottom = mix(vec3(.016, .36, .27), vec3(.097, .68, .25), .5 + .5 * fold);
    vec3 violet = vec3(.29, .057, .58);
    vec3 color = mix(bottom, violet, smoothstep(.035, .245, y));
    vec3 aurora = power * (color * curtain + vec3(.005, .055, .039) * glow);
    float upper = h - .278 + .115 * sin(4. * a + 4. * time + .64 * fold - .9) + .082 * bend;
    float fringe = smoothstep(-.022, .026, upper) * exp2(-max(upper, 0.) * 10.);
    vec3 distant = mix(vec3(.015, .23, .19), violet * .6, smoothstep(.02, .21, upper));
    aurora += distant * (.24 + rays) * (1. - veil * .85) * fringe;
    aurora += vec3(.003, .019, .027) * exp2(-abs(upper) * 7.);
    return aurora * smoothstep(.008, .072, h) * (1. - smoothstep(.74, .98, h));
  }
`;
