import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { analyzeHarborFirstDraw } from '../scripts/harbor-respawn-first-draw.mjs';

const marker = 'orbit:confirmed-respawn:frame:18', receipt = 'orbit:confirmed-respawn:snapshot';
function fixture() {
  const frame = { matched: true, seat: true, mirror: true, originalNeedles: true, marker, render: 18, tick: 11,
    presentation: { status: 'matched-browser-frame', frameId: 'ff', moveToRenderMarkMs: 10, moveToBrowserPresentationMs: 25 },
    pipeline: { originatingMainFrame: { status: 'matched-originating-main-frame', sourceFrameNumber: 7 } } };
  const recovery = { status: 'captured', receiptAt: 500, receiptTick: 10, frames: [frame], seatMirrorAndNeedleDom: {
    status: 'matched-first-qualifying-render', firstRender: 18, firstFrameId: 'ff', snapshotToPresentationMs: 25 } };
  const swap = { status: 'matched-swap', render: 18, renderUs: 11000, frameId: 'ff', sourceFrame: 7, snapshotToFeedbackMs: 25 };
  const mark = (name, ts, tts, startTime) => ({ name, pid: 1, tid: 2, ts, tts, ph: 'I', cat: 'blink.user_timing', args: { data: { startTime, navigationId: 'n' } } });
  const span = (name, ts, dur, overrides = {}) => ({ name, ts, dur, ph: 'X', pid: 1, tid: 2, ...overrides });
  const site = { url: 'http://127.0.0.1:4242/hud-123.js', lineNumber: 2, columnNumber: 12 };
  const sample = { name: 'LayoutInvalidationTracking', ts: 3500, ph: 'I', pid: 1, tid: 2, args: { data: { reason: 'Added to layout', stackTrace: [site] } } };
  const rows = [mark(marker, 11000, 8500, 510), mark(receipt, 1000, 1600, 500),
    span('RunTask', 500, 3500), span('RunTask', 7000, 8000), span('RunTask', 3000, 2000),
    span('RunTask', 4000, 4000, { tid: 3 }), span('FireAnimationFrame', 8000, 4000),
    span('UpdateLayoutTree', 3000, 2000, { tdur: 800, args: { elementCount: 3 } }), sample,
    { ...sample, tid: 3 }, { ...sample, ts: 6000 }, span('Layout', 4600, 1400),
    span('ImplementationBase::WaitForCmd', 800, 1400, { cat: 'gpu' }),
    span('CommandBufferProxyImpl::WaitForGetOffset', 900, 1000, { cat: 'gpu' }),
    span('CommandBufferProxyImpl::WaitForGetOffset', 2800, 1800, { cat: 'other' })];
  return { recovery, swap, rows };
}

async function trial(t, change = () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'harbor-first-draw-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'capture'); await mkdir(dir); await mkdir(join(root, 'web'));
  const src = 'function draw(){\nconst { clientWidth, clientHeight } = gate.current;\nshiftKnobRoute(from, position, automatic);\n}';
  const hashes = { 'hud-123.js': createHash('sha256').update(src).digest('hex') };
  const data = fixture(); change(data, hashes);
  await writeFile(join(root, 'web', 'hud-123.js'), src);
  await writeFile(join(root, 'build-output.json'), JSON.stringify(hashes));
  const path = join(dir, 'trace.ndjson.gz');
  await writeFile(path, gzipSync(data.rows.map(x => JSON.stringify(x)).join('\n')));
  return analyzeHarborFirstDraw(path, data.recovery, data.swap);
}

test('unique receipt + render thread clips and unions nested work and checks the invalidation stack against the actual bundle', async t => {
  const r = await trial(t);
  assert.equal(r.status, 'matched-first-draw');
  assert.equal(r.intervalMs, 10); assert.equal(r.rendererThreadCpuMs, 6.9);
  assert.equal(r.runTasks.wallMs, 8); assert.equal(r.outsideRecordedRunTasksMs, 2);
  assert.equal(r.renderRaf.receiptToCallbackMs, 7); assert.equal(r.renderRaf.callbackToDrawMs, 3);
  assert.equal(r.style.wallMs, 2); assert.equal(r.layout.wallMs, 1.4); assert.equal(r.styleOrLayout.wallMs, 3);
  assert.equal(r.commandBufferWaits.wallMs, 1.2); assert.equal(r.longestStyle.topStack.samples, 1);
  assert.equal(r.longestStyle.threadCpuMs, .8); assert.equal(r.longestStyle.compiledSite.gearGateRead, true);
});

test('changed run, duplicate marks, mismatched browser source and stale game tick fail closed', async t => {
  const changes = [d => { d.rows[0].tid = 7; }, d => d.rows.push(d.rows[1]), d => { d.recovery.receiptAt = 30; },
    d => { d.recovery.frames[0].tick = 9; }, d => { d.swap.sourceFrame = 8; }, d => { d.swap.renderUs++; },
    d => { delete d.rows[0].tid; delete d.rows[1].tid; }, d => { d.recovery.frames[0].originalNeedles = false; }, d => { d.rows[0].args.data.navigationId = 'other'; }];
  for (const change of changes) assert.equal((await trial(t, change)).status, 'unresolved-first-draw');
});

test('ambiguous RAF and absent counters do not become timing claims; stale bundle cannot verify an app source line', async t => {
  const r = await trial(t, (d, hashes) => {
    d.swap.status = 'unresolved-swap'; d.rows[0].tts = d.rows[1].tts = null;
    d.recovery.receiptAt += 3e-11; // The trace encodes fewer decimal digits than the game report.
    d.rows.push({ name: 'FireAnimationFrame', ts: 10500, dur: 1100, ph: 'X', pid: 1, tid: 2 });
    hashes['hud-123.js'] = '0'.repeat(64);
  });
  assert.equal(r.status,'matched-first-draw'); assert.equal(r.rendererThreadCpuMs,null); assert.equal(r.renderRaf,null);
  assert.equal(r.longestStyle.compiledSite,null); assert.equal(r.longestStyle.topStack.line,2);
});
