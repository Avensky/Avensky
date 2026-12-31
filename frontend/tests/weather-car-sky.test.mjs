// Render the actual curtain shader in the part of the sky just above the
// dashboard. This checks camera framing, not roof geometry or glass opacity.
import assert from 'node:assert/strict';
import { checkWeatherGl, webGL } from './helpers/weatherGl.mjs';
import test from 'node:test';
import { starterDriverCameraPreset } from '../src/utils/starterDriverCamera.ts';
import { auroraAt, auroraShader } from '../src/world/aurora.ts';
import { nightAt } from '../src/world/nightSky.ts';

const views = [16 / 9, 390 / 844].flatMap(aspect => {
  const fov = 75;
  const { offset, targetOffset } = starterDriverCameraPreset('FIRST_PERSON', 'frs', false, { aspect, fov });
  const pitch = Math.atan2(targetOffset[1] - offset[1], targetOffset[2] - offset[2]);
  // The chase camera follows 5.6 m behind the car and looks 5.8 m ahead.
  return [{ aspect, pitch }, { aspect, pitch: Math.atan2(1.05 - 2.25, 5.8 + 5.6) }];
});

test('Harbor curtains reach the low sky in cockpit and chase framing', webGL, async () => {
  const { time, intensity } = auroraAt(480, -631, -8);
  const brightness = intensity * nightAt('foggy_day', 'harbor_loop', 480);
  const fragment = `uniform vec2 view;
    out vec4 result;
    ${auroraShader}
    void main() {
      vec2 ray = (gl_FragCoord.xy / vec2(240.,160.) * 2. - 1.) * vec2(view.x, 1.) * tan(radians(37.5));
      float c = cos(view.y), s = sin(view.y);
      vec3 dir = normalize(vec3(-c + ray.y * s, s + ray.y * c, -ray.x));
      vec3 light = auroraLight(dir, ${time}) * ${brightness};
      result = vec4(light, dir.y > .04 && dir.y < .22 ? 1. : 0.);
    }`;
  const pixels = await checkWeatherGl({ views, fragment }, ({ gl, program, render }, { views, fragment }) => {
    const shader = program(fragment);
    return views.map(({ aspect, pitch }) => {
      gl.uniform2f(gl.getUniformLocation(shader, 'view'), aspect, pitch);
      const rgba = render();
      let bright = 0;
      for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] && rgba[i + 1] > 10) bright++;
      return bright;
    });
  });
  assert.equal(pixels.length, views.length);
  console.log('Green pixels between 2 and 13 degrees above the horizon', pixels);
  assert.ok(pixels.every(count => count > 50));
});
