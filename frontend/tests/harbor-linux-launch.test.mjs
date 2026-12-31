import assert from 'node:assert/strict';
import test from 'node:test';
import { linuxDisplayMode, linuxDisplayOptions, observedDisplayFlags } from '../scripts/harbor-linux-launch.mjs';

test('standard replays keep their original headless launch arguments', () => {
  assert.equal(linuxDisplayMode(['--cold-recovery-only']), null);
  assert.deepEqual(linuxDisplayOptions(null), { headless: true, args: [] });
});

test('the software compositor changes one launch switch from the headless display control', () => {
  const headless = linuxDisplayOptions(linuxDisplayMode(['--linux-display', 'headless']));
  const software = linuxDisplayOptions(linuxDisplayMode(['--linux-display', 'software']));
  assert.deepEqual(headless, { headless: true, args: ['--ozone-platform=headless'] });
  assert.deepEqual(software, { headless: true, args: [...headless.args, '--disable-gpu-compositing'] });
  assert.deepEqual(linuxDisplayOptions('x11'), { headless: false, args: ['--ozone-platform=x11'] });
});

test('the mode is explicit, unique, and recoverable from observed Chromium flags', () => {
  for (const args of [['--linux-display'], ['--linux-display=software'], ['--linux-display', 'other'],
    ['--linux-display', 'software', '--linux-display', 'x11']])
    assert.throws(() => linuxDisplayMode(args));
  assert.deepEqual(observedDisplayFlags(['--headless=new', '--ozone-platform=headless', '--disable-gpu-compositing',
    '--enable-gpu-service-tracing', '--host-resolver-rules=...']), { headless: true, ozonePlatform: 'headless',
    softwareCompositor: true, driverTracing: true });
  assert.equal(observedDisplayFlags(['--ozone-platform=x11']).headless, false);
});
