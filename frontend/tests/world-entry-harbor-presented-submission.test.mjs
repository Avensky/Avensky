import test from 'node:test';
import assert from 'node:assert/strict';
import { findPresentedSubmission } from '../scripts/harbor-draw-scheduler.mjs';

const frame = { status: 'matched-pipeline', originatingMainFrame: { status: 'matched-originating-main-frame', sourceFrameNumber: 15 },
  displayAnchor: { rendererPid: 4, rendererTid: 8, submissionUs: 107, feedbackUs: 1100 } };
const event = (name, ts, end, extra = {}) => ({ name, ts, end, pid: 4, tid: 8, ...extra });
const rows = [event('MainFrame.Draw', 97, 118), event('LayerTreeHostImpl::PrepareToDraw', 98, 103, { sourceFrameNumber: 15 }),
  event('STEP_SUBMIT_COMPOSITOR_FRAME', 106, 110)];

test('associate the reporter and exact native submit within one draw of the originating source frame', () => {
  assert.deepEqual(findPresentedSubmission(rows, frame), {
    status: 'matched-renderer-submission', pid: 4, tid: 8, submitUs: 106, feedbackUs: 1100 });
});

test('an unrelated thread, changed content, ambiguous or adjacent draw cannot supply the submission', () => {
  for (const r of [[rows[0], rows[1], { ...rows[2], tid: 9 }], [rows[0], { ...rows[1], sourceFrameNumber: 16 }, rows[2]],
    [...rows, rows[2]], [...rows, rows[0]], [{ ...rows[0], end: 107 }, ...rows.slice(1)]])
    assert.notEqual(findPresentedSubmission(r, frame).status, 'matched-renderer-submission');
  assert.notEqual(findPresentedSubmission(rows, { ...frame, originatingMainFrame: {} }).status, 'matched-renderer-submission');
});
