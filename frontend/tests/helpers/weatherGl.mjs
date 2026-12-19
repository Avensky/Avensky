import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  .find(path => path && existsSync(path));
export const webGL = { skip: chrome ? false : 'Chrome is required for WebGL checks' };

/** Read the completed shader report without waiting for Chrome's command-line
 * DOM dump to exit. Keep main's 45s startup/render budget and bound cleanup too.
 * Encoded JSON reports can span stderr chunks and exceed the four sky counts. */
async function captureReport(args) {
  const detached = process.platform !== 'win32';
  const browser = spawn(chrome, args, { detached, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = new Promise(resolve => browser.once('close', resolve));
  let stdout = '', stderr = '', timer;
  const diagnostics = () => `status=${browser.exitCode}, signal=${browser.signalCode}\nstdout: ${stdout.slice(-500)}\nstderr: ${stderr.slice(-2000)}`;
  const stop = signal => {
    if (!browser.pid) return;
    try {
      if (detached) process.kill(-browser.pid, signal);
      else browser.kill(signal);
    } catch (error) { if (error.code !== 'ESRCH') throw error; }
  };
  try {
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, report) => {
        if (settled) return;
        settled = true;
        if (error) reject(error); else resolve(report);
      };
      const inspect = () => {
        const output = stdout + '\n' + stderr;
        const error = output.match(/AVENSKY_WEATHER_ERROR=([^\n]+)/);
        if (error) { finish(Error(`Chrome shader failed: ${error[1]}\n${diagnostics()}`)); return; }
        const report = output.match(/AVENSKY_WEATHER_RESULT=([^;\r\n]+);/);
        if (report) finish(null, report[1]);
      };
      browser.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-262144); inspect(); });
      browser.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-262144); inspect(); });
      browser.once('error', error => finish(Error(`Chrome startup failed: ${error.message}\n${diagnostics()}`)));
      browser.once('close', () => finish(Error(`Chrome exited before reporting weather pixels\n${diagnostics()}`)));
      timer = setTimeout(() => finish(Error(`Chrome weather capture timed out after 45000ms\n${diagnostics()}`)), 45000);
    });
  } finally {
    clearTimeout(timer);
    stop('SIGTERM');
    let force;
    try {
      await Promise.race([closed, new Promise(resolve => {
        force = setTimeout(() => {
          stop('SIGKILL');
          browser.stdout.destroy(); browser.stderr.destroy();
          resolve();
        }, 2000);
      })]);
    } finally { clearTimeout(force); browser.unref(); }
  }
}

// Use the runner's Chrome without a driver, server or graphics device.
// The callback runs in the test page. Pass all its inputs as JSON.
export async function checkWeatherGl(data, check) {
  const dir = mkdtempSync(join(tmpdir(), 'harbor-weather-'));
  try {
    const file = join(dir, 'weather.html');
    writeFileSync(file, `<!doctype html><body><canvas width="240" height="160"></canvas><script>
      window.onerror = message => {
        document.body.textContent = message;
        console.error('AVENSKY_WEATHER_ERROR=' + message);
      };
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
      Promise.resolve((${check})({ gl, program, render }, ${JSON.stringify(data).replaceAll('<', '\\u003c')})).then(report => {
        document.body.textContent = 'weather=' + encodeURIComponent(JSON.stringify(report));
        console.log('AVENSKY_WEATHER_RESULT=' + encodeURIComponent(JSON.stringify(report)) + ';');
      }, error => console.error('AVENSKY_WEATHER_ERROR=' + (error?.stack || error)));
    </script>`);
    const report = await captureReport(['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-logging=stderr', '--no-first-run', '--user-data-dir=' + dir, pathToFileURL(file).href]);
    return JSON.parse(decodeURIComponent(report));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
