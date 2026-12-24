import assert from 'node:assert/strict';
import test from 'node:test';
import {profile,studies} from './sweetwater-nb-grade-profile.mjs';

for (const [label,study] of Object.entries(studies)) {
  test(label+' NB-to-EB sag preserves the adjoining ribbon and spreads the grade change',()=>{
    const control=profile(study.revision);
    const fitted=profile(study.revision,study);
    const i=control.intervals.findIndex(r=>r.piece===study.piece && r.row===study.row);
    assert.ok(i>0);
    assert.ok(control.intervals[i].gradeChangePP[1]>8);
    const extra=fitted.intervals.length-control.intervals.length;
    assert.equal(extra,11);
    const window=fitted.intervals.slice(i-1,i+extra+2);
    assert.deepEqual(window[0].centerStart,control.intervals[i-1].centerStart);
    assert.deepEqual(window.at(-1).centerEnd,control.intervals[i+1].centerEnd);
    assert.ok(window.every(r=>r.gradeChangePP.every(v=>Math.abs(v)<0.75)));
    assert.deepEqual(fitted.joints,control.joints);
    assert.ok(control.joints.every(j=>j.planGapM.every(v=>v<0.00002) &&
      j.heightGapM.every(v=>Math.abs(v)<1e-8)));
    for (const [j,r] of control.intervals.entries()) {
      if (j>=i-1 && j<=i) continue;
      const s=fitted.intervals[j<i ? j : j+extra];
      assert.deepEqual(s.centerStart,r.centerStart);
      assert.deepEqual(s.gradePct,r.gradePct);
    }
  });
}
