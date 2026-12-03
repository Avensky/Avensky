// Render the actual curtain shader in the part of the sky just above the
// dashboard. This checks camera framing, not roof geometry or glass opacity.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { starterDriverCameraPreset } from '../src/utils/starterDriverCamera.ts';
import { auroraAt, auroraShader } from '../src/world/aurora.ts';
import { nightAt } from '../src/world/nightSky.ts';

const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const views = [16 / 9, 390 / 844].flatMap(aspect => {
  const fov = 75;
  const { offset, targetOffset } = starterDriverCameraPreset('FIRST_PERSON', 'frs', false, { aspect, fov });
  const pitch = Math.atan2(targetOffset[1] - offset[1], targetOffset[2] - offset[2]);
  // The chase camera follows 5.6 m behind the car and looks 5.8 m ahead.
  return [{ aspect, pitch }, { aspect, pitch: Math.atan2(1.05 - 2.25, 5.8 + 5.6) }];
});

test('Harbor curtains reach the low sky in cockpit and chase framing', {
  skip: chrome ? false : 'Chrome is required for the WebGL projection check',
}, () => {
  const dir = mkdtempSync(join(tmpdir(), 'harbor-sky-'));
  try {
    const { time, intensity } = auroraAt(480, -631, -8);
    const brightness = intensity * nightAt('foggy_day', 'harbor_loop', 480);
    const file = join(dir, 'sky.html');
    writeFileSync(file, `<!doctype html><body><canvas width="240" height="160"></canvas><script>
      const gl = document.querySelector('canvas').getContext('webgl2');
      const program = gl.createProgram();
      function compile(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      window.onerror = message => document.body.textContent = message;
      compile(gl.VERTEX_SHADER, "#version 300 es\\nvoid main(){ gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.); }");
      compile(gl.FRAGMENT_SHADER, \`#version 300 es
        precision highp float;
        uniform vec2 view;
        out vec4 result;
        ${auroraShader}
        void main() {
          vec2 ray = (gl_FragCoord.xy / vec2(240.,160.) * 2. - 1.) * vec2(view.x, 1.) * tan(radians(37.5));
          float c = cos(view.y), s = sin(view.y);
          vec3 dir = normalize(vec3(-c + ray.y * s, s + ray.y * c, -ray.x));
          vec3 light = auroraLight(dir, ${time}) * ${brightness};
          result = vec4(light, dir.y > .04 && dir.y < .22 ? 1. : 0.);
        }\`);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const counts = ${JSON.stringify(views)}.map(({aspect,pitch}) => {
        gl.uniform2f(gl.getUniformLocation(program, "view"), aspect, pitch);
        gl.drawArrays(gl.TRIANGLES,0,3);
        const pixels = new Uint8Array(240*160*4);
        gl.readPixels(0,0,240,160,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let bright = 0;
        for (let i=0;i<pixels.length;i+=4) if (pixels[i+3] && pixels[i+1] > 10) bright++;
        return bright;
      });
      document.body.textContent = "curtains=" + counts.join(",");
    </script>`);
    const result = spawnSync(chrome, ['--headless', '--disable-dev-shm-usage', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--no-first-run', '--user-data-dir=' + dir, '--dump-dom', pathToFileURL(file).href],
      { encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stderr?.slice(-500));
    const pixels = result.stdout.match(/curtains=([0-9,]+)/)?.[1].split(',').map(Number);
    assert.equal(pixels?.length, views.length, result.stdout.slice(-500));
    console.log('Green pixels between 2 and 13 degrees above the horizon', pixels);
    assert.ok(pixels.every(count => count > 50));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
