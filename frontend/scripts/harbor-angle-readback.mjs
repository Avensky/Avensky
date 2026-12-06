import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const scopes = {
  read: 'ImageHelper::readPixelsImpl - CPU Readback',
  finish: 'ContextVk::finishImpl',
  flush: 'ContextVk::flushAndSubmitCommands',
  cleanup: 'ContextVk::clearAllGarbage',
};
const selected = new Set([...Object.values(scopes), 'TraceGLAPI::glReadPixels']);
const end = e => e.ts + e.dur;
const integral = n => Number.isSafeInteger(n) && n >= 0;
const complete = e => e.ph === 'X' && integral(e.ts) && integral(e.dur) && e.dur > 0;
const contains = (p, e) => e.ts >= p.ts && end(e) <= end(p);
const timed = e => integral(e.tts) && integral(e.tdur) && e.tdur <= e.dur;
const ms = us => us / 1000;
const metric = e => ({ wallMs: ms(e.dur), threadCpuMs: timed(e) ? ms(e.tdur) : null });

function gap(left, right) {
  const wallUs = right.ts - end(left);
  const cpuUs = timed(left) && timed(right) ? right.tts - (left.tts + left.tdur) : null;
  return { wallMs: ms(wallUs), threadCpuMs: cpuUs !== null && cpuUs >= 0 && cpuUs <= wallUs ? ms(cpuUs) : null };
}

export function analyzeReadback(events, analysis) {
  const miss = reason => ({ status: 'unresolved-angle-readback', reason });
  const { gpu, postSubmit: post } = analysis ?? {};
  const read = post?.readback, call = read?.longestCall;
  if (analysis?.status !== 'matched-swap' || post?.status !== 'matched-present' ||
      read?.status !== 'observed-readback-in-swap' || read.callsInSwapOverlappingWindow !== 1 ||
      read.ambiguousOwnership !== 0 || read.incompleteEventsOnThread !== 0 ||
      read.toFinish?.overlappingSpans !== false || call?.name !== 'TraceGLAPI::glReadPixels' ||
      !integral(gpu?.pid) || !integral(gpu.tid)) return miss('Missing unique presented native read.');
  const sameThread = events.filter(e => complete(e) && e.pid === gpu.pid && e.tid === gpu.tid);
  const one = values => values.length === 1 ? values[0] : null;
  const outer = one(sameThread.filter(e => e.name === call.name && e.cat?.split(',').includes('gpu') &&
    e.ts === call.startUs && end(e) === call.returnUs));
  if (!outer) return miss('Could not reselect the owned native call in the raw trace.');
  const child = (parent, name) => parent && one(sameThread.filter(e => e.name === name &&
    e.cat?.split(',').includes('gpu.angle') && contains(parent, e)));
  const cpuRead = child(outer, scopes.read), finish = child(cpuRead, scopes.finish);
  const flush = child(finish, scopes.flush), cleanup = child(finish, scopes.cleanup);
  if (!cpuRead || !finish || !flush || !cleanup || end(flush) > cleanup.ts)
    return miss('The read, finish, submission and cleanup do not have unique ordered ANGLE scopes.');
  return { status: 'matched-angle-readback', nativeRead: metric(outer), cpuReadback: metric(cpuRead),
    finish: metric(finish), flushAndSubmit: metric(flush), clearGarbage: metric(cleanup),
    resourceCompletionBounds: gap(flush, cleanup),
    stagingPreparationUpperMs: ms(finish.ts - cpuRead.ts),
    invalidateAndPackUpperMs: ms(end(cpuRead) - end(finish)),
    outsideCpuReadbackMs: ms(outer.dur - cpuRead.dur), resourceWindowUs: [end(flush), cleanup.ts] };
}

// Only count CPU deltas between snapshots wholly inside the ANGLE window.
// Use the GPU service thread's independent trace CPU clock at both boundaries
// to reject a wrong Linux process or clock domain when accounting is inconsistent.
export function workerEvidence(samples, gpu, bounds, serviceCpuMs) {
  const miss = reason => ({ status: 'unresolved-scheduler-samples', reason });
  if (!bounds || !Number.isFinite(serviceCpuMs)) return miss('Missing resource interval or service CPU clock.');
  const rows = samples.filter(row => row.pid === gpu.pid && row.start >= bounds[0] && row.end <= bounds[1] &&
    row.start <= row.end && row.tasks?.[gpu.tid]).sort((a, b) => a.start - b.start);
  if (rows.length < 2) return miss('Fewer than two complete in-window process snapshots.');
  const first = rows[0], last = rows.at(-1), totals = new Map();
  const serviceRuntime = (last.tasks[gpu.tid][1] - first.tasks[gpu.tid][1]) / 1e6;
  if (serviceRuntime < 0 || serviceRuntime > serviceCpuMs + 2) return miss('Service thread runtime exceeds its trace bound.');
  for (let i = 1; i < rows.length; i++) {
    const before = rows[i - 1], after = rows[i];
    if (before.end > after.start) return miss('Overlapping process snapshots.');
    for (const [tid, [name, run, delay]] of Object.entries(after.tasks)) {
      const prev = before.tasks[tid];
      if (!prev || prev[0] !== name) continue;
      const cpu = run - prev[1], runnable = delay - prev[2];
      if (!integral(cpu) || !integral(runnable)) continue;
      const label = Number(tid) === gpu.tid ? 'GPU service thread' : name.replace(/0x[\da-f]+/ig, '0x…');
      const group = totals.get(label) ?? { threads: new Set(), cpuNs: 0, runnableNs: 0 };
      group.threads.add(tid); group.cpuNs += cpu; group.runnableNs += runnable;
      totals.set(label, group);
    }
  }
  return { status: 'measured-gpu-process-threads', snapshots: rows.length, innerSpanMs: ms(last.end - first.start),
    uncoveredBoundaryMs: ms(first.start - bounds[0] + bounds[1] - last.end), threads: Array.from(totals, ([name, g]) =>
      ({ name, count: g.threads.size, cpuMs: g.cpuNs / 1e6, runnableMs: g.runnableNs / 1e6 })).sort((a, b) => b.cpuMs - a.cpuMs) };
}

async function score(root, receiptFile, schedulerFile) {
  const receipt = JSON.parse(await readFile(receiptFile, 'utf8'));
  if (receipt.status !== 'qualified-native-swap') throw Error('Unqualified game, display or frame.');
  const report = JSON.parse(await readFile(join(root, 'report.json'), 'utf8'));
  const { analysis, capture } = report.deathAudit.respawnSwapTrace;
  if (!capture.complete || capture.dataLossOccurred !== false || !capture.categories.includes('gpu.angle') ||
      capture.sha256 !== receipt.capture.sha256 || analysis.frameId !== receipt.firstFrame.frameId)
    throw Error('Missing complete and matching ANGLE capture.');
  const hash = createHash('sha256'), events = [];
  const stream = createReadStream(join(root, capture.path));
  stream.on('data', chunk => hash.update(chunk));
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    const e = JSON.parse(line);
    if (selected.has(e.name) && e.pid === analysis.gpu.pid && e.tid === analysis.gpu.tid) events.push(e);
  }
  if (hash.digest('hex') !== capture.sha256) throw Error('Native trace does not match its capture digest.');
  const result = analyzeReadback(events, analysis);
  if (result.resourceWindowUs) {
    let samples = [];
    try { samples = (await readFile(schedulerFile, 'utf8')).trim().split('\n').filter(Boolean).map(s => JSON.parse(s)); }
    catch { /* Missing procfs samples leave the independently joined ANGLE trace intact. */ }
    result.scheduler = workerEvidence(samples, analysis.gpu, result.resourceWindowUs, result.resourceCompletionBounds.threadCpuMs);
  }
  return { game: receipt.head, cockpit: receipt.firstFrame, traceSha256: capture.sha256,
    browser: receipt.chromium, receiptToFeedbackMs: receipt.timings.receiptToFeedbackMs, ...result };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, receiptFile, schedulerFile, output] = process.argv.slice(2);
  let evidence;
  try { evidence = await score(root, receiptFile, schedulerFile); }
  catch (error) { evidence = { status: 'unresolved-angle-readback', reason: error.message }; }
  await writeFile(output, JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify(evidence));
  if (evidence.status !== 'matched-angle-readback') process.exitCode = 1;
}
