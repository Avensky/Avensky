import assert from 'node:assert/strict';
import test from 'node:test';
import cycle from '../../avenlab-server/src/assets/weather-cycle.json' with { type: 'json' };
import { cloudNoise } from '../src/world/cloudNoise.ts';
import { skyFragment } from '../src/world/skyShader.ts';
import { worldSun } from '../src/world/sunlight.ts';
import { skySunTransmission } from '../src/world/skySunTransmission.ts';
import { weatherAt, weatherSchedule } from '../src/world/weather.ts';
import { weatherField } from '../src/world/weatherShader.ts';
import { checkWeatherGl, webGL } from './helpers/weatherGl.mjs';

test('sky, sea and pavement shader samples agree with the weather at the vehicle', webGL, async () => {
  const points = [[-631, -8, 615], [-461, -8, 615], [0, 0, -10], [0, 0, weatherSchedule], [0, 0, 55]];
  for (const r of cycle.regions) {
    const fade = r.halfSeconds - r.fadeSeconds / 2;
    for (const age of [-fade, 0, fade]) {
      const x = r.x + r.vx * age, z = r.z + r.vz * age, time = r.peakSeconds + age;
      // Full influence, the feathered boundary and dry side of each moving cell.
      points.push([x, z, time], [x + .75 * r.radiusX, z, time], [x, z - 1.1 * r.radiusZ, time]);
      if (r.satellite) points.push([x + r.radiusX * r.satellite.x, z + r.radiusZ * r.satellite.z, time]);
    }
    points.push([r.x, r.z, r.peakSeconds - weatherSchedule], [r.x, r.z, r.peakSeconds + weatherSchedule]);
  }
  // Read two rows of bytes for 16-bit precision without a floating-point framebuffer.
  const fragment = `
    ${weatherField}
    uniform vec3 points[${points.length}];
    out vec4 result;
    void main() {
      vec3 point = points[int(gl_FragCoord.x)];
      vec3 field = conditionsAt(point.xy, point.z) - vec3(0., 0., 1.);
      vec3 bits = floor(field * 65535. + .5);
      vec3 row = gl_FragCoord.y < 1. ? floor(bits / 256.) : mod(bits, 256.);
      result = vec4(row / 255., 1.);
    }`;
  const samples = await checkWeatherGl({ fragment, points }, ({ gl, program, render }, { fragment, points }) => {
    const shader = program(fragment);
    gl.uniform3fv(gl.getUniformLocation(shader, 'points[0]'), points.flat());
    const bytes = render(points.length, 2);
    return points.map((_, i) => [0, 1, 2].map(c =>
      (bytes[4 * i + c] * 256 + bytes[4 * (i + points.length) + c]) / 65535 + Number(c === 2)));
  });
  points.forEach(([x, z, time], i) => {
    const weather = weatherAt(time, x, z);
    ['rain', 'cloud', 'swell'].forEach((key, c) => {
      assert.ok(Math.abs(weather[key] - samples[i][c]) < .0001, `${key} at ${x}, ${z}, ${time}s`);
    });
  });
});

test('lightning stays local and the clearing sky shows a bow opposite the sun', webGL, async () => {
  const tile = cloudNoise();
  const input = { sky: skyFragment.replace('#include <colorspace_fragment>', ''),
    noise: Buffer.from(tile.image.data).toString('base64'), size: tile.image.width,
    sun: worldSun({ map_id: 'mini_san_diego' }, 0).direction };
  tile.dispose();
  const results = await checkWeatherGl(input, ({ gl, program, render }, { sky, noise, size, sun }) => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE,
      Uint8Array.from(atob(noise), c => c.charCodeAt(0)));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return ['', '#define FAST_SKY'].map(mode => {
      const shader = program(`${mode}
        #define varying in
        #define texture2D texture
        #define gl_FragColor pixel
        uniform vec3 cameraPosition;
        out vec4 pixel;
        ${sky}`, `
        uniform bool lookEast;
        out vec3 direction;
        void main() {
          vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
          gl_Position = vec4(p, 0., 1.);
          direction = vec3(lookEast ? 1. : -1., p.y * .7 + .4, p.x * 1.5);
        }`);
      const u = name => gl.getUniformLocation(shader, name);
      gl.uniform3f(u('cameraPosition'), -631, 23, -8);
      gl.uniform3f(u('horizon'), .23, .29, .32);
      gl.uniform3f(u('sceneHorizon'), .26, .32, .38);
      gl.uniform3f(u('zenith'), .09, .1, .14);
      gl.uniform3fv(u('sunDirection'), sun);
      gl.uniform1f(u('seconds'), 120);
      gl.uniform1f(u('horizonBand'), .055);
      gl.uniform1f(u('localCloud'), 1);
      const before = render();
      gl.uniform3f(u('strike'), -1100, -8, .75);
      const peak = render();
      let lit = 0, outside = 0;
      for (let i = 2; i < peak.length; i += 4) {
        if (peak[i] - before[i] <= 5) continue;
        lit++;
        const column = (i >> 2) % 240;
        if (column < 24 || column >= 216) outside++;
      }
      gl.uniform3f(u('strike'), 0, 0, 0);
      gl.uniform1f(u('seconds'), 215);
      gl.uniform1i(u('lookEast'), 1);
      const clear = render();
      gl.uniform1f(u('afterShower'), 1);
      const bow = render();
      // The band covers a small part of the sky. Red lies above blue at the apex.
      const top = [0,0,0];
      let colored = 0;
      for (let i=0; i<bow.length; i+=4) {
        for (let c=0; c<3; c++) {
          if (bow[i+c] - clear[i+c] > 22) {
            top[c] = Math.floor(i/960);
            colored++;
          }
        }
      }
      return { lit, outside, colored, top, horizon: [...peak.slice(0, 3)] };
    });
  });
  console.log('Lit sky pixels on detailed and fast graphics', results);
  for (const { lit, outside, colored, top, horizon } of results) {
    assert.ok(lit > 400 && lit < 240 * 160 / 2);
    assert.equal(outside, 0);
    assert.ok(colored > 500 && colored < 9000);
    assert.ok(top[0] > top[1] && top[1] > top[2]);
    assert.deepEqual(horizon, [66, 82, 97], 'horizon matches the lit sea fog');
  }
});

test('flare cloud transmission agrees with the production sky layers along the sun ray', webGL, async () => {
  const tile = cloudNoise();
  const samples = [0, 80, 120, 215, 300, 600, 900, 1200, 1800].map((seconds, i) => {
    const eye = { x: i % 2 ? -631 : 150, y: i % 3 ? 23 : 120, z: -8 };
    const sun = worldSun({ map_id: 'mini_san_diego' }, seconds).direction;
    const haze = i % 2 ? .4 : 0, horizonBand = .065;
    return { seconds: seconds % weatherSchedule, eye, sun, haze, horizonBand,
      expected: skySunTransmission(tile.image, seconds, eye, sun, haze, horizonBand) };
  });
  const sky = skyFragment.replace('#include <colorspace_fragment>', '').replace('vec3 result =',
    'gl_FragColor = vec4(vec3(clamp((1.-cover)*(1.-shelf*.88)*(1.-veil*.57*(1.-front.y))*visibility,0.,1.)),1.); return; vec3 result =');
  const input = { sky, samples, size: tile.image.width, noise: Buffer.from(tile.image.data).toString('base64') };
  tile.dispose();
  const results = await checkWeatherGl(input, ({ gl, program, render }, { sky, samples, size, noise }) => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE,
      Uint8Array.from(atob(noise), c => c.charCodeAt(0)));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const shader = program(`
      #define varying in
      #define texture2D texture
      #define gl_FragColor pixel
      uniform vec3 cameraPosition;
      out vec4 pixel;
      ${sky}`, `
      uniform vec3 sunDirection;
      out vec3 direction;
      void main() {
        gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.);
        direction = sunDirection;
      }`);
    const u = name => gl.getUniformLocation(shader, name);
    return samples.map(({ seconds, eye, sun, haze, horizonBand }) => {
      gl.uniform3f(u('cameraPosition'), eye.x, eye.y, eye.z);
      gl.uniform3fv(u('sunDirection'), sun);
      gl.uniform1f(u('seconds'), seconds);
      gl.uniform1f(u('haze'), haze);
      gl.uniform1f(u('horizonBand'), horizonBand);
      return render(1, 1)[0] / 255;
    });
  });
  results.forEach((actual, i) => assert(Math.abs(actual - samples[i].expected) < .006,
    `sun ray at ${samples[i].seconds}s: GPU ${actual}, CPU ${samples[i].expected}`));
  assert(results.some(value => value < .05), 'a cloud bank fully suppresses the flare');
  assert(results.some(value => value > .6), 'clear gaps transmit the sunlight');
});
