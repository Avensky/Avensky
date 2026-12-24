import assert from 'node:assert/strict';
import test from 'node:test';
import { anchoredFit, hillcrestFit } from './hillcrest-ramp-pitch-fit.mjs';

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `expected ${expected}, got ${actual}`);
}

test('opposing errors on two different runs give an interior minimum', () => {
  const fit = anchoredFit([{run:1, delta:2}, {run:2, delta:0}], -3, 3);
  near(fit.constrained.pitch, -2/3);
  near(fit.constrained.highest.residualM, 4/3);
  near(fit.constrained.lowest.residualM, -4/3);
});

test('clamps the optimum at either end of the allowed range', () => {
  for (const sign of [-1, 1]) {
    const fit = anchoredFit([{run:2, delta:4*sign}], -1, 1);
    near(fit.unrestricted.pitch, -2*sign);
    near(fit.constrained.pitch, -sign);
    near(fit.constrained.maxErrorM, 2);
  }
});

test('a fixed edge contributes a lower bound even when all the other points fit', () => {
  const anchor = {run:0, delta:3};
  near(anchoredFit([anchor], -1, 1).constrained.maxErrorM, 3);
  const flatMinimum = anchoredFit([anchor, {run:1, delta:1}], 0, 1);
  near(flatMinimum.constrained.maxErrorM, 3);
});

test('requires a nonempty measured overlap and ordered pitch limits', () => {
  assert.throws(() => anchoredFit([], -1, 1));
  assert.throws(() => anchoredFit([{run:1, delta:0}], 1, -1));
});

test('pinned Hillcrest geometry has opposite-signed residuals at the best representable pitch', () => {
  const fit = hillcrestFit();
  assert.equal(fit.feeder, 'bi-i5-3-1');
  assert.equal(fit.ramp, 'bin-hillcrest-approach-0');
  near(fit.overlapM2, 40.671915547);
  near(fit.original.maxErrorM, 2.219407352);
  near(fit.unrestricted.maxErrorM, 1.520305980);
  near(fit.constrained.highest.residualM, 1.538678947);
  near(fit.constrained.lowest.residualM, -1.482653778);
  near(fit.constrainedRise, 4);
  near(fit.constrainedGrade, 0.198879654);
  near(fit.gradeWitness.run, 14.477636201);
  near(fit.gradeWitness.requiredAverageGrade, 0.305159362);
});
