import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeOrbitPresentation } from '../scripts/orbit-presentation.mjs';

const trial = { label: 'settled', firstMoveMark: 'orbit:settled:pointermove:1', firstChangedFrameMark: 'orbit:settled:frame:36' };
const event = (name, ts, ph, id) => ({ name, ts, ph, args: { id }, id2: { local: '0x7' }, pid: 1, tid: 2 });
const rows = [event('AnimationFrame', 20000, 'b', 'abc'), event(trial.firstMoveMark, 10000, 'I'),
  event(trial.firstChangedFrameMark, 26000, 'I'), event('AnimationFrame', 30000, 'e'),
  event('AnimationFrame::Presentation', 27000, 'n', 'other'), event('AnimationFrame::Presentation', 43000, 'n', 'abc')];

test('joins a changed canvas render to the exact owning browser animation-frame feedback', () => {
  const { cases: [r] } = summarizeOrbitPresentation(rows, [trial]);
  assert.equal(r.status, 'matched-browser-frame');
  assert.deepEqual([r.moveToRenderMarkMs, r.renderMarkToPresentationMs, r.moveToBrowserPresentationMs], [16, 17, 33]);
});

test('missing, duplicate and other-thread feedback cannot substitute for a displayed frame', () => {
  for (const observed of [rows.slice(0, -1), [...rows, rows.at(-1)], [...rows.slice(0, -1), { ...rows.at(-1), tid: 3 }]]) {
    const { cases: [r] } = summarizeOrbitPresentation(observed, [trial]);
    assert.equal(r.status, 'no-matching-presentation-feedback');
    assert.equal(r.moveToBrowserPresentationMs, undefined);
  }
});
