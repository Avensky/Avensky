import assert from 'node:assert/strict';
import { sendOrbitSwipe } from './touch-orbit.mjs';

export function validateProcessLayout(entries, multiprocess) {
  const browser = entries.filter(entry => entry.type === 'browser');
  assert.equal(browser.length, 1, 'Chromium must identify its browser process');
  const browserId = browser[0].id;
  assert(Number.isSafeInteger(browserId) && browserId > 0, 'Expected a native browser PID');
  const renderers = entries.filter(entry => entry.type === 'renderer');
  assert(renderers.length > 0, 'Chromium must identify an active renderer');
  const separateRenderer = renderers.some(entry => entry.id !== browserId);
  const separateGpu = entries.some(entry => entry.type.toLowerCase() === 'gpu' && entry.id !== browserId);
  assert.equal(separateRenderer, multiprocess, 'Observed renderer process layout must match the requested arm');
  return { mode: multiprocess ? 'standard-multiprocess' : 'single-process', separateRenderer, separateGpu,
    entries: entries.map(({ type, id }) => ({ type, pid: id })) };
}

export async function readInputEnvironment(page, multiprocess) {
  const session = await page.context().browser().newBrowserCDPSession();
  try {
    const [commandLine, { processInfo }] = await Promise.all([
      session.send('Browser.getBrowserCommandLine'), session.send('SystemInfo.getProcessInfo'),
    ]);
    const syntheticPointerActionsEnabled = commandLine.arguments.some(arg => arg.startsWith('--enable-features=') &&
      arg.slice('--enable-features='.length).split(',').includes('SyntheticPointerActions'));
    const processes = validateProcessLayout(processInfo, multiprocess);
    const canvas = await page.evaluate(() => {
      const element = document.querySelector('canvas');
      const gl = element.getContext('webgl2');
      const bounds = element.getBoundingClientRect();
      return { bufferWidth: gl.drawingBufferWidth, bufferHeight: gl.drawingBufferHeight,
        cssWidth: bounds.width, cssHeight: bounds.height, left: bounds.left, top: bounds.top,
        viewportWidth: innerWidth, viewportHeight: innerHeight, touchAction: getComputedStyle(element).touchAction };
    });
    return { processes, canvas, syntheticPointerActionsEnabled,
      driverTracing: commandLine.arguments.includes('--enable-gpu-service-tracing') };
  } finally { await session.detach(); }
}

// This is the final reference on the same tab. Navigation destroys the game's
// render loop before we measure a minimal 2D canvas on the same local origin.
export async function measureEmptyCanvas(page, point, dx, canvas) {
  const url = new URL('/audit-input-control', page.url()).href;
  await page.route(url, route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><canvas style="position:fixed"></canvas>' }), { times: 1 });
  await page.goto(url, { waitUntil: 'load' });
  const label = 'touch-empty-canvas';
  await page.evaluate(({ label, canvas, point, dx }) => {
    if (window.audit) throw Error('Game fixture still mounted on the control page');
    const element = document.querySelector('canvas');
    Object.assign(element.style, { left: canvas.left + 'px', top: canvas.top + 'px',
      width: canvas.cssWidth + 'px', height: canvas.cssHeight + 'px', touchAction: canvas.touchAction });
    element.width = canvas.bufferWidth;
    element.height = canvas.bufferHeight;
    for (const offset of [0, dx / 2, dx]) {
      if (document.elementFromPoint(point.x + offset, point.y) !== element) throw Error('Control pointer path misses canvas');
    }
    const ctx = element.getContext('2d');
    ctx.fillRect(0, 0, element.width, element.height);
    const events = [], frames = [];
    function onPointer(event) {
      const mark = 'orbit:' + label + ':' + event.type + ':' + events.length;
      const at = performance.mark(mark).startTime;
      events.push({ type: event.type, at, stamp: event.timeStamp, mark, pointerId: event.pointerId,
        pointerType: event.pointerType, trusted: event.isTrusted, canvas: event.target === element,
        x: event.clientX, y: event.clientY });
      if (event.type === 'pointermove' && frames.length === 0) requestAnimationFrame(() => {
        if (frames.length) return;
        const frameMark = 'orbit:' + label + ':frame:1';
        frames.push({ at: performance.mark(frameMark).startTime, mark: frameMark });
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, 16, 16);
      });
    }
    for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      window.addEventListener(name, onPointer, { capture: true, passive: true });
    }
    window.inputReference = { label, start: performance.mark('orbit:' + label + ':begin').startTime, events, frames };
  }, { label, canvas, point, dx });
  const wait = count => page.evaluate(n => new Promise(resolve => {
    function tick() { if (--n === 0) resolve(); else requestAnimationFrame(tick); }
    requestAnimationFrame(tick);
  }), count);
  const session = await page.context().newCDPSession(page);
  let commandRoundTripMs;
  try {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await wait(3);
    commandRoundTripMs = await sendOrbitSwipe(session, point, dx, wait, true);
  } finally { await session.detach(); }
  const capture = await page.evaluate(() => window.inputReference);
  capture.commandRoundTripMs = commandRoundTripMs;
  const [down, move, up] = capture.events;
  const complete = capture.events.length === 3 && down.type === 'pointerdown' && move.type === 'pointermove' &&
    up.type === 'pointerup' && down.pointerId === move.pointerId && up.pointerId === move.pointerId &&
    capture.events.every(e => e.trusted && e.canvas && e.pointerType === 'touch') &&
    Math.abs(down.x - point.x) < 1 && Math.abs(move.x - (point.x + dx)) < 1 &&
    [down, move].every(e => Math.abs(e.y - point.y) < 1);
  const firstMove = capture.events.find(e => e.type === 'pointermove');
  const frame = capture.frames[0];
  const trial = { label, status: !complete ? 'incomplete-delivery' : frame ? 'responded' : 'no-rendered-response',
    downAt: down?.type === 'pointerdown' ? down.at : null,
    firstMoveAt: firstMove?.at ?? null, firstMoveMark: firstMove?.mark ?? null,
    moveDispatchDelayMs: firstMove && firstMove.at >= firstMove.stamp ? firstMove.at - firstMove.stamp : null,
    firstChangedFrameMark: complete && frame ? frame.mark : null };
  return { trial, capture };
}
