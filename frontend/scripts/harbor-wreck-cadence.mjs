import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { summarizeOrbitPresentation } from './orbit-presentation.mjs';

const rounded = n => Number(n.toFixed(3));
const finite = Number.isFinite;
const captureLabel = 'touch-first-impact';
const anchor = 'orbit:' + captureLabel + ':begin';
const visibleWreck = f => f?.connected && f.defeated && f.mode === 'DEFAULT' && !f.covered && !f.loading && !f.overlay;

function cadence(times) {
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  if (!gaps.length) return { intervals: 0, medianMs: null, p95Ms: null, maxMs: null };
  const percentile = p => rounded(gaps[Math.ceil(gaps.length * p) - 1]);
  return { intervals: gaps.length, medianMs: percentile(.5), p95Ms: percentile(.95), maxMs: percentile(1) };
}

export function scoreWreckCadence(events, report, touch) {
  const miss = reason => ({ status: 'unresolved-wreck-cadence', reason });
  const audit = report?.deathAudit, recovery = audit?.originalHudRespawn;
  const captures = touch?.captures?.filter(c => c.label === captureLabel);
  const impact = captures?.length === 1 ? captures[0] : null;
  const prior = recovery?.previousWreck?.frame, receipt = recovery?.receiptAt;
  const first = impact?.frames?.find(visibleWreck);
  if (!first || !prior || ![impact.start, impact.impactAt, first.at, receipt].every(finite) ||
      !(impact.start <= impact.impactAt && impact.impactAt <= first.at && first.at < receipt) ||
      first.mark !== 'orbit:' + captureLabel + ':frame:' + first.render ||
      !audit?.coldFirstRecovery?.verified) return miss('Missing first visible wreck or its impact clock.');
  const frames = audit.trace.frames.filter(f => f.render >= first.render && f.render <= prior.render);
  if (frames.length < 2 || frames.at(-1).render !== prior.render ||
      !frames.every((f, i) => visibleWreck(f) && f.render === first.render + i && finite(f.at) && f.at < receipt &&
        (!i || f.at > frames[i - 1].at))) return miss('Incomplete sequence of visible wreck submissions.');
  const trials = [first.mark, ...frames.map(f => 'orbit:pre-respawn-wreck:frame:' + f.render)]
    .map(marker => ({ label: marker, firstMoveMark: anchor, firstChangedFrameMark: marker }));
  const [exact, ...joined] = summarizeOrbitPresentation(events, trials).cases;
  const firstFeedback = exact.status === 'matched-browser-frame' && joined[0].status === 'matched-browser-frame' &&
    exact.frameId === joined[0].frameId && joined.slice(1).every(other =>
      other.status !== 'matched-browser-frame' || (other.frameId !== exact.frameId &&
        other.moveToBrowserPresentationMs !== exact.moveToBrowserPresentationMs)) && Math.abs(exact.moveToRenderMarkMs - (first.at - impact.start)) <= .5;
  const matched = joined.filter(k => k.status === 'matched-browser-frame');
  const distinct = new Set(matched.map(k => k.frameId));
  const times = [...new Set(matched.map(k => k.moveToBrowserPresentationMs))].sort((a, b) => a - b);
  return { status: 'measured-wreck-cadence', firstRender: first.render, lastRender: prior.render,
    firstPresented: Boolean(firstFeedback), firstFrameId: firstFeedback ? exact.frameId : null,
    impactToFirstRenderMs: rounded(first.at - impact.impactAt),
    impactToFirstPresentationMs: firstFeedback ? rounded(exact.moveToBrowserPresentationMs - (impact.impactAt - impact.start)) : null,
    submissions: frames.length, submissionGaps: cadence(frames.map(f => f.at)), matchedMarkers: matched.length,
    uniqueFeedbackFrames: distinct.size, uniqueFeedbackTimes: times.length, presentationGaps: cadence(times),
    firstEightSubmissions: cadence(frames.slice(0, 8).map(f => f.at)),
    waitForSafeSpawnSubmissions: cadence(frames.filter(f => f.phase === 'waiting-for-safe-spawn-1').map(f => f.at)) };
}

export async function wreckCadence(directory, report, linuxReceipt) {
  const native = report?.deathAudit?.respawnSwapTrace?.capture;
  if (native?.complete !== true || native.dataLossOccurred !== false || native.sha256 !== linuxReceipt?.capture?.sha256)
    return { status: 'unresolved-wreck-cadence', reason: 'Incomplete or mismatched native trace.' };
  const touch = JSON.parse(await readFile(join(directory, 'touch-orbit.json'), 'utf8'));
  const input = createReadStream(join(directory, native.path));
  const hash = createHash('sha256'), events = [];
  input.on('data', bytes => hash.update(bytes));
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    const e = JSON.parse(line);
    if ((e.name === 'AnimationFrame' && ['b', 'e'].includes(e.ph)) || e.name === 'AnimationFrame::Presentation' ||
        (e.cat?.split(',').includes('blink.user_timing') && ['I', 'R'].includes(e.ph) &&
          (e.name === anchor || /^(orbit:pre-respawn-wreck|orbit:touch-first-impact):frame:\d+$/.test(e.name))))
      events.push(e);
  }
  if (hash.digest('hex') !== native.sha256) return { status: 'unresolved-wreck-cadence', reason: 'Native capture digest mismatch.' };
  return scoreWreckCadence(events, report, touch);
}
