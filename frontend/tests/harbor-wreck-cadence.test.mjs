import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreWreckCadence } from '../scripts/harbor-wreck-cadence.mjs';

function fixture() {
  const event = (name, ts, ph, id) => ({ name, ts, ph, args: { id }, id2: { local: '0x7' }, pid: 7, tid: 8 });
  const begin = 'orbit:touch-first-impact:begin', touchMark = 'orbit:touch-first-impact:frame:10';
  const events = [event(begin, 10000, 'I'), event(touchMark, 15000, 'I')];
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const render = 10 + i, ts = 15000 + i * 10000, id = 'frame-' + i;
    frames.push({ render, at: 105.1 + i*10, connected: true, defeated: true, mode:'DEFAULT', covered: false, loading:false, overlay:null });
    events.push(event('AnimationFrame',ts-500, 'b', id), event('orbit:pre-respawn-wreck:frame:' + render, ts+100, 'I'),
      event('AnimationFrame', ts+500, 'e'), event('AnimationFrame::Presentation', ts+1000, 'n', id));
  }
  return { events, report: { deathAudit: { trace: { frames }, originalHudRespawn: { receiptAt: 140, previousWreck: { frame: { render: 13 } } },
    coldFirstRecovery: { verified: true } } }, touch: { captures: [{ label: 'touch-first-impact', start:100, impactAt:101,
      frames: [{...frames[0], at:105, mark:touchMark}] }] } };
}

test('first visible wreck feedback uses the fatal action time and excludes gaps before and after wreck submissions', () => {
  const f=fixture(), r=scoreWreckCadence(f.events, f.report, f.touch);
  assert.equal(r.firstPresented, true);
  assert.deepEqual([r.impactToFirstRenderMs,r.impactToFirstPresentationMs], [4,5]);
  assert.equal(r.uniqueFeedbackTimes, 4);
  assert.deepEqual(r.presentationGaps, { intervals:3, medianMs:10, p95Ms:10, maxMs:10 });
});
test('never substitutes a later wreck for ambiguous first feedback or bridges a missing submission', () => {
  const f=fixture(), dup=f.events.find(e=>e.name==='AnimationFrame::Presentation');
  const missing=scoreWreckCadence([...f.events,dup],f.report,f.touch);
  assert.equal(missing.firstPresented,false);
  assert.equal(missing.impactToFirstPresentationMs,null);
  assert.equal(missing.matchedMarkers,3);
  f.report.deathAudit.trace.frames.splice(2,1);
  assert.equal(scoreWreckCadence(f.events,f.report,f.touch).status,'unresolved-wreck-cadence');
});
