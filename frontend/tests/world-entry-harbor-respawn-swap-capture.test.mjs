import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openRespawnSwapCapture } from '../scripts/harbor-respawn-swap-capture.mjs';
import { startOrbitPresentation } from '../scripts/orbit-presentation.mjs';

const nativeEvent = { name: 'CommandBuffer::Flush', ph: 'X', pid: 8, tid: 9, ts: 10, args: { put_offset: 42 } };
const mark = { name: 'orbit:confirmed-respawn:snapshot', cat: 'blink.user_timing', ph: 'R', pid: 2, tid: 3, ts: 8 };

function chromium(batches, dataLossOccurred = false) {
  const cdp = new EventEmitter();
  const calls = [];
  cdp.send = async (method, options) => {
    calls.push({ method, options });
    if (method === 'Tracing.end') {
      for (const value of batches) cdp.emit('Tracing.dataCollected', { value });
      cdp.emit('Tracing.tracingComplete', { dataLossOccurred });
    }
  };
  cdp.detach = async () => { calls.push({ method: 'detach' }); };
  return { page: { context: () => ({ newCDPSession: async () => cdp }) }, calls };
}

async function directory(t) {
  const output = await mkdtemp(join(tmpdir(), 'harbor-respawn-capture-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  return output;
}

test('one CDP trace preserves complete native batches and ordinary orbit measurements', async t => {
  const output = await directory(t);
  const capture = openRespawnSwapCapture(output);
  const { page, calls } = chromium([[mark], [], [nativeEvent]]);
  const session = await startOrbitPresentation(page, { respawnSwapCapture: capture });
  const result = await session.finish([]);
  await session.close();
  assert.deepEqual(calls.map(call => call.method), ['Tracing.start', 'Tracing.end', 'detach']);
  const { includedCategories, excludedCategories, recordMode } = calls[0].options.traceConfig;
  for (const category of ['blink.user_timing', 'devtools.timeline', 'disabled-by-default-gpu.service',
    'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking']) {
    assert(includedCategories.includes(category));
  }
  assert.deepEqual(excludedCategories, ['*']);
  assert.equal(recordMode, 'recordUntilFull');
  assert.deepEqual(result.cases, []);
  const receipt = capture.receipt();
  assert.equal(receipt.complete, true);
  assert.equal(receipt.dataLossOccurred, false);
  assert.deepEqual(receipt.categories, includedCategories);
  const bytes = await readFile(join(output, receipt.path));
  assert.deepEqual(bytes.toString().trimEnd().split('\n').map(line => JSON.parse(line)), [mark, nativeEvent]);
  assert.equal(receipt.eventCount, 2);
  assert.equal(receipt.bytes, bytes.length);
  assert.equal(receipt.sha256, createHash('sha256').update(bytes).digest('hex'));
});

test('dropped or empty native traces stay partial, with no successful capture digest', async t => {
  const output = await directory(t);
  for (const [batches, dropped] of [[[[nativeEvent]], true], [[], false]]) {
    const capture = openRespawnSwapCapture(output);
    const { page, calls } = chromium(batches, dropped);
    const session = await startOrbitPresentation(page, { respawnSwapCapture: capture });
    await assert.rejects(session.finish([]), dropped ? /dropped/ : /empty/);
    const receipt = capture.receipt();
    assert.equal(receipt.complete, false);
    assert.equal(receipt.dataLossOccurred, dropped);
    assert.equal(receipt.sha256, null);
    assert.match(receipt.path, /\.partial\.ndjson$/);
    assert.equal(receipt.eventCount, batches.flat().length);
    assert.equal((await readFile(join(output, receipt.path))).length, receipt.bytes);
    assert.equal(calls.at(-1).method, 'detach');
  }
});

test('the ordinary session retains its original categories and transfer mode', async () => {
  const { page, calls } = chromium([]);
  const session = await startOrbitPresentation(page);
  await session.finish([]);
  assert.deepEqual(calls[0], { method: 'Tracing.start', options: {
    categories: 'blink.user_timing,devtools.timeline', transferMode: 'ReportEvents',
  } });
});
