// Run from the repository root with the optional windup and thermal logs, in order.
// windup_motion_capture emits TRACE rows; loaded_mountain_drive_and_second_gear
// emits THERMAL rows at the bend, while parked, and after cooling.
// CHROME_BIN can select a Chromium executable; PLAYWRIGHT_MODULE can select
// an installed Playwright index.mjs. The controller and phone are emulated.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
if (process.argv[2] === '--build') {
  const { build, loadConfigFromFile } = await import('vite');
  const { config } = await loadConfigFromFile(
    { command: 'serve', mode: 'development' }, resolve(root, 'vite.config.ts'));
  await build({
    configFile: false, root, logLevel: 'error',
    define: { ...config.define, 'import.meta.env.VITE_CONTROL_REVISION': JSON.stringify(
      execFileSync('git', ['rev-parse', 'HEAD'], { cwd:root, encoding:'utf8' }).trim()) },
    // The driving controls do not mount any of the lazy-loaded worlds or menu
    // editors. An attempt to open one fails against the isolated fixture.
    plugins: [{ name: 'omit-unmounted-scenes',
      resolveDynamicImport() { return { id: './unmounted-scene.js', external: true }; }
    }],
    build: { outDir: process.argv[3], copyPublicDir: false,
      rollupOptions: { input: resolve(root, 'tests/fixtures/towing-controls.html') } },
  });
  process.exit(0);
}

const keyboardReplay = process.argv[2] === '--keyboard-replay';
if (keyboardReplay) assert.ok(process.argv[3], 'Supply a new directory for the two keyboard captures');
const log = keyboardReplay ? null : process.argv[2];
const strip = log ? (await readFile(log, 'utf8')).split(/\r?\n/)
  .filter(line => line.startsWith('TRACE ')).map(line => JSON.parse(line.slice(6)))
  .filter(row => row[0] === 'strip') : [];
const surfaceFrames = log ? [
  strip.find(row => row[11] && row[12].every(x => x > -5)),
  strip.find(row => !row[11] && row[12].every(x => x >= -10 && x <= -5)),
  strip.find(row => row[11] && row[12].every(x => x < -10)),
] : [null, null, null];
if (log) assert.ok(surfaceFrames.every(Boolean),
  'expected paved binding, dirt release and paved binding in the Rust replay');

const thermalLog = keyboardReplay ? null : process.argv[3];
const thermalRows = thermalLog ? (await readFile(thermalLog, 'utf8')).split(/\r?\n/)
  .filter(line => line.startsWith('THERMAL ')).map(line => JSON.parse(line.slice(8))) : [];
const thermal = Object.fromEntries(thermalRows.map(row => [row.phase, row]));
if (thermalLog) {
  for (const [phase, hot] of [['bend', true], ['parked', true], ['cool', false]]) {
    const row = thermal[phase];
    assert.ok(row, 'missing mountain replay phase ' + phase);
    assert.equal(row.hot, hot, phase + ' warning');
    assert.ok(row.position.length === 3 && row.position.every(Number.isFinite));
    assert.ok(row.rotation.length === 4 && row.rotation.every(Number.isFinite));
    assert.ok([row.speed, row.truck_c, row.deck_c].every(Number.isFinite));
  }
  assert.ok(thermal.bend.speed > thermal.parked.speed && thermal.parked.speed < 1);
  assert.ok(thermal.cool.truck_c < thermal.parked.truck_c && thermal.cool.deck_c < thermal.parked.deck_c);
}

const existingBuild = process.env.TOWING_AUDIT_BUILD;
const outDir = existingBuild ? resolve(existingBuild) : await mkdtemp(resolve(tmpdir(), 'towing-controls-'));
let browser;
try {
  if (!existingBuild) execFileSync(process.execPath,
    [fileURLToPath(import.meta.url), '--build', outDir], { stdio: 'inherit' });
  const installedModule = process.env.PLAYWRIGHT_MODULE ||
    (process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES &&
      resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright/index.mjs'));
  const { chromium } = await import(installedModule ?
    pathToFileURL(resolve(installedModule)).href : 'playwright');
  const url = 'http://127.0.0.1/tests/fixtures/towing-controls.html';
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: [
    '--disable-dev-shm-usage', '--disable-background-networking', '--no-proxy-server',
    '--renderer-process-limit=1', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ] });
  const viewports = keyboardReplay ? [[1280, 720, false]] :
    [[390, 844, false], [844, 390, false], [1280, 720, true]];
  for (const [width, height, controller] of viewports) {
    const page = await browser.newPage({
      viewport: { width, height }, hasTouch: !controller && !keyboardReplay, serviceWorkers: 'block',
    });
    const origin = new URL(url).origin;
    await page.context().route('**/*', async route => {
      const target = new URL(route.request().url());
      if (target.origin !== origin) return route.abort();
      if (target.pathname !== '/tests/fixtures/towing-controls.html' &&
          !/^\/assets\/[a-zA-Z0-9_.-]+$/.test(target.pathname))
        return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ path: resolve(outDir, '.' + target.pathname) });
    });
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));
    if (keyboardReplay) {
      const directory = resolve(process.argv[3]);
      await mkdir(directory);
      const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
      for (const [direction, key, sign] of [['left', 'a', -1], ['right', 'd', 1]]) {
        await page.goto(url + '?driving-replay=playwright-keyboard');
        await page.getByRole('button', { name: 'Record controls' }).click();
        await page.waitForTimeout(180);
        await page.keyboard.down(key);
        await page.waitForTimeout(300);
        await page.keyboard.down('b');
        await page.waitForTimeout(12);
        await page.keyboard.up('b');
        await page.waitForTimeout(200);
        await page.keyboard.up(key);
        const download = page.waitForEvent('download');
        await page.getByRole('link', { name: 'Save local replay' }).click();
        const file = resolve(directory, direction + '.json');
        const recording = await download;
        const capture = JSON.parse(await readFile(await recording.path(), 'utf8'));
        assert.equal(capture.revision, revision, 'fixture must match the checkout');
        assert.equal(capture.device, 'keyboard');
        assert.equal(capture.basis, 'simulated-dom');
        assert.equal(capture.inputOrigin, 'playwright-keyboard');
        assert.ok(capture.samples.some(([, steer]) => sign * steer > 0.3));
        assert.ok(capture.samples.every(([, steer]) => sign * steer >= 0));
        assert.ok(capture.samples.some(row => row[5] >= 0.95), 'missing buffered cable');
        assert.deepEqual(capture.samples.at(-1).slice(1), [0, 0, 0, 0, 0]);
        await recording.saveAs(file);
        console.log(JSON.stringify({ direction, revision, browser: browser.version(),
          input: 'automated keyboard', samples: capture.samples.length, file }));
      }
      assert.deepEqual(pageErrors, []);
      await page.close();
      continue;
    }
    if (controller) await page.addInitScript(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
      const pad = { index: 0, id: 'audit standard gamepad', connected: true,
        mapping: 'standard', axes: [0, 0, 0, 0], buttons };
      let generation = 0;
      Object.defineProperty(navigator, 'getGamepads', { value: () => {
        window.lastPadSample = generation;
        return [pad];
      } });
      window.padButton = (index, pressed) => {
        buttons[index] = {pressed, touched:pressed, value:Number(pressed)};
        return ++generation;
      };
      window.drivePad = (steer, throttle, brake) => {
        pad.axes[0] = steer;
        for (const [index, value] of [[7, throttle], [6, brake]])
          buttons[index] = { pressed: value > 0, touched: value > 0, value };
      };
    });

    await page.goto(url);
    await page.waitForFunction(() => window.towingAudit);
    const button = async (index, down) => {
      const generation = await page.evaluate(([i,p]) => window.padButton(i,p), [index,down]);
      await page.waitForFunction(g => window.lastPadSample >= g, generation, {polling:20,timeout:4000});
    };
    if (controller) await button(0,false);
    const capture = async (stage, expected) => {
      await page.waitForFunction(([throttle, steer, brake]) => {
        const [t, s, b, handbrake] = window.towingAudit.packet();
        return Math.abs(t - throttle) < 0.01 && (steer === 0 ? s === 0 : s * steer > 0.3) &&
          Math.abs(b - brake) < 0.01 && handbrake === 0;
      }, expected, { timeout: 5000 }).catch(async err => {
        const packet = await page.evaluate(() => window.towingAudit.packet());
        throw Error(stage + ' received ' + JSON.stringify(packet), { cause: err });
      });
      const packet = await page.evaluate(() => window.towingAudit.packet());
      console.log(JSON.stringify({ width, height, controller, stage, packet }));
    };
    const snapshot = flags => page.evaluate(f => window.towingAudit.snapshot(f), flags);
    const warning = text => page.locator('.combat-notice-line', { hasText: text });
    const clear = () => page.getByRole('button', { name: 'Clear hit and status popups' }).click({ force: true });
    const wheel = page.getByRole('slider', { name: 'Steering wheel' });
    const cdp = await page.context().newCDPSession(page);
    const point = async (element, offset, id) => {
      const { x, y, width, height } = await element.boundingBox();
      return { x: x + width * offset, y: y + height / 2, id };
    };
    const press = async (positiveSteer, gas) => {
      if (controller) {
        await page.evaluate(([steer, gas]) => window.drivePad(steer, gas ? 0.55 : 0, gas ? 0 : 0.65),
          [positiveSteer ? 0.82 : -0.82, gas]);
      } else {
        const pedal = page.getByRole('button', { name: gas ? 'Accelerate' : 'Brake', exact: true });
        const foot = await point(pedal, 0.5, 2);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart', touchPoints: [await point(wheel, 0.5, 1), foot] });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [await point(wheel, positiveSteer ? 0.8 : 0.2, 1), foot] });
      }
    };
    const release = () => controller ? page.evaluate(() => window.drivePad(0, 0, 0)) :
      cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    await press(true, true);
    await capture('accelerate and steer', [controller ? 0.55 : 1, 1, 0]);
    await snapshot({ binding: true, frame: surfaceFrames[0] });
    await warning('4WD binding').waitFor();
    await clear();
    await snapshot({ frame: surfaceFrames[1] });
    await snapshot({ binding: true, frame: surfaceFrames[2] });
    await warning('4WD binding').waitFor();
    await clear();
    await release();
    await capture('release', [0, 0, 0]);

    const swayCard = page.locator('.cockpit-car-status dl > div').filter({
      has: page.getByText('Trailer sway control', { exact: true }),
    });
    assert.equal(await swayCard.count(), 0);
    await snapshot({ swayBraking: true });
    await swayCard.getByText('Braking', { exact: true }).waitFor();
    assert.equal(await page.locator('.combat-notice-line').count(), 0,
      'sway control belongs in CAR without a driving popup');

    await press(false, false);
    await capture('brake into opposite turn', [0, -1, controller ? 0.65 : 1]);
    await snapshot({ hot: true, thermal: thermal.bend, swayBraking: true });
    const line = warning('Brakes hot');
    await line.waitFor();
    assert.equal(await line.getAttribute('data-channel'), 'system');
    const status = page.getByText('Service brakes', { exact: true });
    await status.waitFor();
    assert.ok(await swayCard.isVisible(), 'hot brakes and sway braking can be shown together');
    await release();
    await capture('parked', [0, 0, 0]);
    await snapshot({ hot: true, thermal: thermal.parked });
    await swayCard.waitFor({ state: 'detached' });
    await clear();
    await snapshot({ hot: true, thermal: thermal.parked });
    assert.equal(await line.count(), 0, 'continuous heat should not repeat a dismissed notice');
    await status.waitFor();
    await snapshot({ thermal: thermal.cool });
    await status.waitFor({ state: 'detached' });
    await snapshot({ hot: true, thermal: thermal.bend });
    await line.waitFor();
    await page.evaluate(() => window.towingAudit.openParking());
    const dialog = page.getByRole('dialog');
    const park = dialog.getByRole('button', {name:'Select park',exact:true});
    const cable = dialog.getByRole('button', {name:'Parking brake',exact:true});
    await park.waitFor();
    await cable.waitFor();
    const focusControl = async target => {
      // Follow the spatial D-pad navigation of the live dialog. Wrapping and
      // scroll positions can change with fonts, browser UI and viewport size.
      for (let steps = 0; steps < 40; steps++) {
        const move = await target.evaluate(goal => {
          const nodes = Array.from(goal.closest('[role=dialog]').querySelectorAll(
            'button:not(:disabled),select:not(:disabled),[role="slider"][aria-disabled="false"]'
          )).filter(node => node.tabIndex >= 0 && node.getClientRects().length);
          const start = nodes.indexOf(document.activeElement);
          const end = nodes.indexOf(goal);
          if (start < 0 || end < 0) throw Error('Cockpit lost menu focus or the target is disabled');
          if (start === end) return null;
          const centers = nodes.map(node => {
            const {x,y,width,height} = node.getBoundingClientRect();
            return [x + width/2,y + height/2];
          });
          const queue = [[start,null]];
          const seen = new Set([start]);
          for (const [from,first] of queue) {
            for (const [key,axis,sign] of [[12,1,-1],[13,1,1],[14,0,-1],[15,0,1]]) {
              if (axis===0 && nodes[from].matches('select,[role=slider]')) continue;
              let best = (from+sign+nodes.length)%nodes.length, cost = Infinity;
              for (const [index,center] of centers.entries()) {
                const primary = sign*(center[axis]-centers[from][axis]);
                const nextCost = primary+3*Math.abs(center[1-axis]-centers[from][1-axis]);
                if (primary>2 && nextCost<cost) {best=index; cost=nextCost;}
              }
              if (seen.has(best)) continue;
              const direction = first ?? key;
              if (best===end) return direction;
              seen.add(best);
              queue.push([best,direction]);
            }
          }
          throw Error('No D-pad route to '+goal.getAttribute('aria-label'));
        });
        if (move===null) return;
        const previous = await page.evaluateHandle(() => document.activeElement);
        try {
          await button(move,true);
          await page.waitForFunction(node => document.activeElement!==node, previous,
            {polling:20,timeout:4000});
        } finally {
          await button(move,false);
          await previous.dispose();
        }
      }
      throw Error('D-pad did not reach '+ await target.getAttribute('aria-label'));
    };
    if (controller) {
      await button(0,false);
      // The Cockpit handles native selects with left/right/activate. Up/down
      // must still leave a focused select using the physical controller.
      await focusControl(dialog.getByRole('combobox', {name:'Interface theme'}));
      await focusControl(park);
      await button(0,true);
      await button(0,false);
    } else {
      await park.tap();
    }
    await page.waitForFunction(()=>window.towingAudit.driveRequest().gear===8);
    const parkPacket = await page.evaluate(()=>window.towingAudit.driveRequest());
    assert.equal(parkPacket.command,2);
    await page.evaluate(mask=>window.towingAudit.confirmPark(mask),parkPacket.mask);
    if (controller) {
      await focusControl(cable);
      await button(0,true);
    } else {
      await cable.scrollIntoViewIfNeeded();
      const target = await point(cable,0.5,1);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[target]});
    }
    await page.waitForFunction(()=>window.towingAudit.driveRequest().cable===1,null,{timeout:3000});
    if (controller) await button(0,false);
    else await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const held = await page.evaluate(()=>window.towingAudit.driveRequest());
    assert.equal(held.command,3);
    assert.equal(held.gear,8);
    assert.equal(held.cable,1);
    console.log(JSON.stringify({width,height,controller,stage:'Park and cable latch',gear:held.gear,cable:held.cable}));
    assert.deepEqual(pageErrors, []);
    await page.close();
  }
} finally {
  await browser?.close();
  if (!existingBuild) await rm(outDir, { recursive: true, force: true });
}
