import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { batchMetrics, expectsEngine, pageFault } from "../scripts/garage-audit-metrics.mjs";

const sources = JSON.parse(readFileSync(new URL("../scripts/pending-fleet.json", import.meta.url)));
const retired = new Set(["1985", "project-d", "pandem-v1"].map(s => "review-trueno-ae86-" + s));
const rows = sources.filter(row => !retired.has(row.id));
const record = row => ({
  id: row.id, size: row.size, sha256: row.sha256,
  shots: expectsEngine(row) ? ["browse","Rims","Engine"] : ["browse","Rims"],
  wheel: {mean: 30}, errors: [], profile: true, requested: true, factoryVerified: true,
  bay: "test", mounted: row.id + ":test", privateDiagnostic: "must stay private",
  integration: {wheels: row.kind === "Motorcycle" ? 2 : 4, paintedParts: 1, finishes: 4},
});

test("the release roster partitions exactly once, with numeric-only public counters", () => {
  assert.equal(sources.length, 37);
  assert.equal(rows.length, 34);
  const seen = new Set();
  let engines = 0;
  for (let batch=0; batch<8; batch++) {
    const subset = rows.filter((_, i) => i % 8 === batch);
    for (const row of subset) seen.add(row.id);
    const report = batchMetrics(subset, subset.map(record));
    assert.ok(Object.values(report).every(Number.isSafeInteger));
    assert.equal(report.passed, subset.length);
    assert.equal(report.failed, 0);
    assert.equal(report.paintChecks, 4 * subset.length);
    engines += report.engines;
  }
  assert.equal(seen.size, 34);
  assert.equal(engines, 30);
});
test("missing or invalid checks never count as a rendered vehicle", () => {
  const row = rows.find(expectsEngine);
  for (const patch of [{requested:false}, {factoryVerified:false}, {sha256:"bad"}, {mounted:"wrong"},
    {profile:false}, {errors:["shader diagnostic blob"]}, {shots:["browse","Rims"]},
    {integration:{wheels:4, paintedParts:0, finishes:4}}, {wheel:{mean:NaN}}]) {
    const report = batchMetrics([row], [{...record(row), ...patch}]);
    assert.equal(report.failed, 1);
    assert.equal(report.passed, 0);
    assert.ok(Object.values(report).every(Number.isSafeInteger));
  }
  assert.throws(()=>batchMetrics([row],[]));
  assert.throws(()=>batchMetrics([],[]));
  assert.throws(()=>batchMetrics([row,row],[record(row),record(row)]));
});
test("distinguish a failed factory portrait and a page exception even when the paint checks pass", () => {
  const row = rows.find(expectsEngine);
  const error = new TypeError("Failed to load /private/hidden.glb");
  const result = {...record(row), errors: [error.name], factoryVerified: false,
    faults: [{type: pageFault(error), integration: false}, {type: "private string", integration: true}]};
  const report = batchMetrics([row], [result]);
  assert.equal(report.failed, 1);
  assert.equal(report.paintChecks, 4);
  assert.equal(report.missingFactoryPortraits, 1);
  assert.equal(report.pageErrors, 2);
  assert.equal(report.integrationPageErrors, 1);
  assert.equal(report.fault_model, 1);
  assert.doesNotMatch(JSON.stringify(report), /private|hidden|TypeError/);
  assert.ok(Object.values(report).every(Number.isSafeInteger));
});

test("hosted checks never upload captures or diagnostics", () => {
  const workflow=readFileSync(new URL("../../.github/workflows/garage-visual-audit.yml", import.meta.url),"utf8");
  assert.doesNotMatch(workflow, /upload-artifact|captures\//);
  assert.match(workflow,/fleetMaterialLibrary\.ts/);
  assert.match(workflow, /'furniture','wheel-service'/);
  assert.match(workflow, /for r in batch\+room\+portraits/);
  assert.match(workflow, /staging-road-portraits\.json/);
  assert.doesNotMatch(workflow, /normalized-portraits\.webp/);
  assert.match(workflow,/batch: \[0,1,2,3,4,5,6,7\]/);
  assert.match(workflow,/require\('\.\/published\.json'\)\.commit!==process.env.GITHUB_SHA/);
});

test("report software capture latency separately from validated portraits", () => {
  const batch = rows.slice(0,3);
  const result = batch.map((row,i)=>({...record(row), portraitMs:[245,34200,90001][i]}));
  result[2].profile=false;
  result[2].errors.push("timeout");
  const report = batchMetrics(batch,result);
  assert.equal(report.slowPortraits,2);
  assert.equal(report.maxPortraitMs,90001);
  assert.equal(report.portraits,2);
  assert.equal(report.failed,1);
  assert.equal(report.passed,2);
});
