import assert from "node:assert/strict";

export function checkGardensStops(runs) {
  assert.equal(runs?.length, 4, "expected two matched vehicle pairs");
  for (const [index, vehicle] of ["brz", "sierra"].entries()) {
    const [dry, rain] = runs.slice(index * 2, index * 2 + 2);
    // Round the measured upper stop up to a decimetre and allow one more.
    const ceilingM = vehicle === "brz" ? 8.3 : 9.2;
    for (const row of [dry, rain]) {
      const label = vehicle + " at " + row.clockS + " s";
      assert.equal(row.vehicle, vehicle, label);
      assert.equal(row.firstLoss, null, label + " lost wheel support");
      assert.ok(row.start.length === 3 && row.start.every(Number.isFinite), label);
      assert.ok([row.stopM, row.endSpeedMps, row.maxLateralM, row.minLoadN].every(Number.isFinite), label);
      assert.ok(Number.isInteger(row.ticks) && row.ticks > 0 && row.ticks <= 360, label);
      assert.ok(row.minLoadN >= 100 && row.endSpeedMps >= 0 && row.endSpeedMps < 0.5, label);
      assert.ok(row.maxLateralM >= 0 && row.maxLateralM < 0.5 && row.stopM > 1 && row.stopM <= ceilingM, label);
    }
    assert.ok(dry.start.every((v, i) => Math.abs(v - rain.start[i]) < 0.001), vehicle + " unmatched start");
    assert.equal(dry.clockS, 40);
    assert.equal(rain.clockS, 120);
    assert.deepEqual(dry.wetness, [0, 0]);
    assert.ok(rain.wetness.length === 2 && rain.wetness.every(n => Number.isFinite(n) && n > 0.5 && n < 0.65)
      && rain.wetness[0] <= rain.wetness[1], vehicle + " missing rain");
    // The pickup delta was below 1 mm. Treat changes within 1 cm as ties.
    const deltaM = rain.stopM - dry.stopM;
    assert.ok(deltaM >= -0.01 && rain.stopM < dry.stopM * 1.25, vehicle + " unexpected braking response");
    if (vehicle === "brz") assert.ok(deltaM > 0.01, "BRZ lost measured rain response");
  }
}
