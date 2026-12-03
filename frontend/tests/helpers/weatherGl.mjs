import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  .find(path => path && existsSync(path));
export const webGL = { skip: chrome ? false : 'Chrome is required for WebGL checks' };

// Use the runner's Chrome without a driver, server or graphics device.
// The callback runs in the test page. Pass all its inputs as JSON.
export function checkWeatherGl(data, check) {
  const dir = mkdtempSync(join(tmpdir(), 'harbor-weather-'));
  try {
    const file = join(dir, 'weather.html');
    writeFileSync(file, `<!doctype html><body><canvas width="240" height="160"></canvas><script>
      window.onerror = message => document.body.textContent = message;
      const gl = document.querySelector('canvas').getContext('webgl2');
      if (!gl) throw Error('WebGL2 unavailable');
      gl.disable(gl.DITHER);
      function program(fragment, vertex = 'void main(){ gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.); }') {
        const result = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
          const shader = gl.createShader(type);
          gl.shaderSource(shader, '#version 300 es\\nprecision highp float;\\n' + source);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
          gl.attachShader(result, shader);
        }
        gl.linkProgram(result);
        if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result));
        gl.useProgram(result);
        return result;
      }
      function render(width = 240, height = 160) {
        gl.viewport(0, 0, width, height);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const pixels = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const error = gl.getError();
        if (error) throw Error('WebGL error ' + error);
        return pixels;
      }
      const report = (${check})({ gl, program, render }, ${JSON.stringify(data).replaceAll('<', '\\u003c')});
      document.body.textContent = 'weather=' + encodeURIComponent(JSON.stringify(report));
    </script>`);
    const result = spawnSync(chrome, ['--headless', '--disable-dev-shm-usage', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--no-first-run', '--user-data-dir=' + dir, '--dump-dom', pathToFileURL(file).href],
      { encoding: 'utf8', timeout: 45000 });
    assert.equal(result.status, 0, result.stderr?.slice(-500));
    const report = result.stdout.match(/<body>weather=([^<]+)/)?.[1];
    assert.ok(report, result.stdout.slice(-900));
    return JSON.parse(decodeURIComponent(report));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
