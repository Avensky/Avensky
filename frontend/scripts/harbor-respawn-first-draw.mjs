import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

const receiptMark = 'orbit:confirmed-respawn:snapshot';
const commandWaits = new Set(['ImplementationBase::WaitForCmd', 'CommandBufferProxyImpl::WaitForGetOffset',
  'CommandBufferProxyImpl::WaitForTokenInRange', 'CommandBufferProxyImpl::WaitForGetOffsetInRange']);
const measuredNames = new Set(['RunTask', 'FireAnimationFrame', 'TimerFire', 'UpdateLayoutTree', 'Layout', ...commandWaits]);
const invalidations = new Set(['LayoutInvalidationTracking', 'StyleRecalcInvalidationTracking']);
const unresolved = reason => ({ status: 'unresolved-first-draw', reason });
const ms = us => Math.round(us) / 1000;
const onThread = (a, b) => a.pid === b.pid && a.tid === b.tid;

function intervalCoverage(rows, start, end) {
  const intervals = rows.map(v => [Math.max(start, v.ts), Math.min(end, v.ts + v.dur)])
    .filter(([a, b]) => a < b).sort((a, b) => a[0] - b[0]);
  let through = start, covered = 0;
  for (const [a, b] of intervals) {
    covered += Math.max(0, b - Math.max(through, a));
    through = Math.max(through, b);
  }
  return { count: intervals.length, wallMs: ms(covered) };
}

function topStack(event) {
  const frame = event.args?.data?.stackTrace?.[0];
  if (!frame || !Number.isSafeInteger(frame.lineNumber) || frame.lineNumber < 1) return null;
  let file;
  try { file = basename(new URL(frame.url).pathname); } catch { return null; }
  if (!/^[\w.-]+\.js$/.test(file)) return null;
  return { file, line: frame.lineNumber, column: frame.columnNumber ?? null, functionName: frame.functionName || null };
}

function expectedFrame(recovery, swap) {
  const endpoint = recovery?.seatMirrorAndNeedleDom;
  const frames = recovery?.frames?.filter(f => f.render === endpoint?.firstRender) ?? [];
  const f = frames[0], p = f?.presentation, source = f?.pipeline?.originatingMainFrame;
  if (recovery?.status !== 'captured' || endpoint?.status !== 'matched-first-qualifying-render' || frames.length !== 1 ||
      !f.matched || !f.seat || !f.mirror || !f.originalNeedles || !Number.isSafeInteger(f.render) ||
      !Number.isSafeInteger(recovery.receiptTick) || !Number.isSafeInteger(f.tick) || f.tick < recovery.receiptTick ||
      f.marker !== 'orbit:confirmed-respawn:frame:' + f.render || p?.status !== 'matched-browser-frame' ||
      !Number.isFinite(p.moveToRenderMarkMs) || p.moveToRenderMarkMs < 0 || p.frameId == null || p.frameId !== endpoint.firstFrameId ||
      !['matched-swap', 'unresolved-swap'].includes(swap?.status) || swap?.frameId !== p.frameId || swap.render !== f.render ||
      !Number.isFinite(swap.renderUs) || !Number.isSafeInteger(swap.sourceFrame) ||
      source?.status !== 'matched-originating-main-frame' || source.sourceFrameNumber !== swap.sourceFrame ||
      !Number.isFinite(swap.snapshotToFeedbackMs) || swap.snapshotToFeedbackMs !== endpoint.snapshotToPresentationMs ||
      swap.snapshotToFeedbackMs !== p.moveToBrowserPresentationMs) return null;
  return f;
}

async function compiledReadSite(output, site) {
  if (!site) return null;
  try {
    const hashes = JSON.parse(await readFile(join(output, 'build-output.json'), 'utf8'));
    if (!hashes[site.file]) return null;
    const buf = await readFile(join(output, 'web', site.file));
    const sha256 = createHash('sha256').update(buf).digest('hex');
    if (hashes[site.file] !== sha256) return null;
    const src = buf.toString('utf8').split('\n'), line = (src[site.line - 1] ?? '').trim();
    const gearGateRead = /\{\s*clientWidth,\s*clientHeight\s*\}\s*=\s*gate\.current/.test(line) &&
      src.slice(site.line, site.line + 4).some(v => v.includes('shiftKnobRoute('));
    return { sha256, gearGateRead, sourceLine: line.slice(0, 220) };
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function analyzeHarborFirstDraw(tracePath, recovery, swap) {
  const frame = expectedFrame(recovery, swap);
  if (!frame) return unresolved('Missing the matched cockpit, snapshot tick or originating frame identity.');
  const end = swap.renderUs, start = end - Math.round(frame.presentation.moveToRenderMarkMs * 1000);
  const receipt = [], draw = [], spans = [], stacks = [];
  const file = createReadStream(tracePath), input = tracePath.endsWith('.gz') ? file.compose(createGunzip()) : file;
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const ev = JSON.parse(line);
      if ((ev.name === receiptMark || ev.name === frame.marker) && ev.cat?.split(',').includes('blink.user_timing') &&
          (ev.ph === 'I' || ev.ph === 'i')) {
        (ev.name === receiptMark ? receipt : draw).push({ ts: ev.ts, tts: ev.tts, pid: ev.pid, tid: ev.tid,
          startTime: ev.args?.data?.startTime, navigation: ev.args?.data?.navigationId });
      }
      if (ev.ts > end) continue;
      if (ev.ph === 'X' && measuredNames.has(ev.name) && Number.isFinite(ev.dur) && ev.dur > 0 && ev.ts + ev.dur > start) {
        spans.push({ name: ev.name, ts: ev.ts, dur: ev.dur, pid: ev.pid, tid: ev.tid,
          tdur: ev.tdur, elementCount: ev.args?.elementCount, gpuCategory: ev.cat?.split(',').includes('gpu') });
      }
      if (ev.ts >= start && invalidations.has(ev.name)) {
        const site = topStack(ev);
        if (site) stacks.push({ pid: ev.pid, tid: ev.tid, ts: ev.ts, site, kind: ev.name, reason: ev.args?.data?.reason });
      }
    }
  } finally { lines.close(); input.destroy(); file.destroy(); }
  const a = receipt[0], b = draw[0];
  if (receipt.length !== 1 || draw.length !== 1 || !Number.isSafeInteger(a.pid) || !Number.isSafeInteger(a.tid) || !onThread(a, b) || a.ts !== start || b.ts !== end ||
      // Chromium's trace JSON may round the final decimal digits of a clock value in milliseconds.
      !Number.isFinite(a.startTime) || !Number.isFinite(recovery.receiptAt) || Math.abs(a.startTime - recovery.receiptAt) > 1e-6 ||
      (a.navigation ?? null) !== (b.navigation ?? null))
    return unresolved('The trace does not uniquely place the matching receipt and render markers on one renderer thread.');

  const rows = spans.filter(v => onThread(v, a));
  const named = name => rows.filter(v => v.name === name);
  const coverage = selected => intervalCoverage(selected, start, end);
  const raf = named('FireAnimationFrame').filter(v => v.ts <= end && end < v.ts + v.dur);
  const rafStart = raf.length === 1 ? Math.max(start, raf[0].ts) : null;
  const duration = ms(end - start), tasks = named('RunTask'), busy = coverage(tasks);
  const style = named('UpdateLayoutTree'), layout = named('Layout');
  const longest = style.reduce((best, v) => !best || coverage([v]).wallMs > coverage([best]).wallMs ? v : best, null);
  let longestStyle = null;
  if (longest) {
    const sites = new Map();
    for (const sample of stacks) {
      if (!onThread(a, sample) || sample.ts < longest.ts || sample.ts >= longest.ts + longest.dur) continue;
      const key = JSON.stringify(sample.site);
      const s = sites.get(key) ?? { ...sample.site, samples: 0, addedToLayout: 0, relatedStyleRule: 0 };
      s.samples++;
      if (sample.kind === 'LayoutInvalidationTracking' && sample.reason === 'Added to layout') s.addedToLayout++;
      if (sample.kind === 'StyleRecalcInvalidationTracking' && sample.reason === 'Related style rule') s.relatedStyleRule++;
      sites.set(key, s);
    }
    const ranked = [...sites.values()].sort((v, w) => w.samples - v.samples);
    const site = ranked[0] ?? null;
    longestStyle = { startFromReceiptMs: ms(longest.ts - start), wallInWindowMs: coverage([longest]).wallMs,
      threadCpuMs: longest.ts >= start && longest.ts + longest.dur <= end && Number.isFinite(longest.tdur) ? ms(longest.tdur) : null,
      elementCount: longest.elementCount ?? null, distinctTopStacks: ranked.length, topStack: site,
      compiledSite: await compiledReadSite(dirname(dirname(tracePath)), site) };
  }
  const waits = rows.filter(v => commandWaits.has(v.name) && v.gpuCategory);
  const cpuUs = b.tts - a.tts;
  return { status: 'matched-first-draw', frameId: swap.frameId, sourceFrame: swap.sourceFrame,
    render: frame.render, receiptTick: recovery.receiptTick, renderTick: frame.tick,
    renderer: { pid: a.pid, tid: a.tid }, receiptUs: start, renderUs: end, intervalMs: duration,
    rendererThreadCpuMs: Number.isFinite(a.tts) && Number.isFinite(b.tts) && cpuUs >= 0 && cpuUs <= end - start + 1 ? ms(cpuUs) : null,
    runTasks: busy, outsideRecordedRunTasksMs: ms(end - start - Math.round(busy.wallMs * 1000)),
    renderRaf: rafStart === null ? null : { receiptToCallbackMs: ms(raf[0].ts - start), callbackToDrawMs: ms(end - raf[0].ts),
      runTasksBeforeCallback: intervalCoverage(tasks, start, rafStart) },
    timerCallbacks: coverage(named('TimerFire')), style: coverage(style), layout: coverage(layout),
    styleOrLayout: coverage([...style, ...layout]), commandBufferWaits: coverage(waits), longestStyle };
}
