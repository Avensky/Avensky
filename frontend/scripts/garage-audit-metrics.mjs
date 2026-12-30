// Keep CI receipts numeric and exclude all model content, paths, profile names,
// screenshots, console strings and diagnostics. Private local reviews can still
// use the original detailed reports.
export function expectsEngine(row) {
  return row.kind !== "Motorcycle" && !row.id.startsWith("review-model-3-");
}

export function batchMetrics(rows, results) {
  const summary = {
    expected: rows.length, passed: 0, failed: 0,
    browse: 0, rims: 0, engines: 0, portraits: 0, paintChecks: 0,
    slowPortraits: 0, maxPortraitMs: 0,
    wheelHighlights: 0, wheelShadows: 0, renderErrors: 0, textureErrors: 0, blankModels: 0,
  };
  if (!rows.length || rows.length !== results.length ||
      new Set(rows.map(row => row.id)).size !== rows.length) {
    throw Error("Incomplete fleet audit batch");
  }
  for (const [i, row] of rows.entries()) {
    const r = results[i];
    const expected = expectsEngine(row) ? ["browse", "Rims", "Engine"] : ["browse", "Rims"];
    const shots = r.shots ?? [];
    summary.browse += Number(shots.includes("browse"));
    summary.rims += Number(shots.includes("Rims"));
    summary.engines += Number(shots.includes("Engine"));
    summary.portraits += Number(r.profile === true);
    if (Number.isSafeInteger(r.portraitMs)) {
      summary.slowPortraits += Number(r.portraitMs >= 30000);
      summary.maxPortraitMs = Math.max(summary.maxPortraitMs, r.portraitMs);
    }
    summary.wheelHighlights += Number(r.wheel?.review === "highlights");
    summary.wheelShadows += Number(r.wheel?.review === "shadows");
    summary.blankModels += Number(r.errors.includes("Blank inspection frame"));
    summary.renderErrors += Number(r.errors.includes("WebGL error"));
    summary.textureErrors += Number(r.errors.includes("Texture decode failed"));
    const rig = r.integration;
    const paint = Number.isSafeInteger(rig?.finishes) && rig.finishes >= 4 && rig.paintedParts > 0;
    if (paint) summary.paintChecks += rig.finishes;
    const ok = r.id === row.id && r.sha256 === row.sha256 && r.size === row.size &&
      r.requested === true && r.profile === true && r.atlasVerified === true &&
      r.errors.length === 0 && Number.isFinite(r.wheel?.mean) &&
      shots.length === expected.length && expected.every((view, index) => shots[index] === view) &&
      (!expectsEngine(row) || (r.bay && r.mounted === row.id + ":" + r.bay)) &&
      paint && rig.wheels === (row.kind === "Motorcycle" ? 2 : 4);
    if (ok) summary.passed++;
    else summary.failed++;
  }
  return summary;
}
