import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const round = value => Math.round(value * 10) / 10;
const divide = (a, b) => b > 0 ? a / b : null;

export function compareCadence(plain, finish, observed) {
  const arms = { plain, finish, observed };
  for (const [name, arm] of Object.entries(arms)) {
    assert.equal(arm.settings.frameCadence, true);
    assert.equal(arm.settings.synchronousGpu, name !== 'plain');
    assert.equal(arm.settings.glAttribution, name === 'observed');
    assert(!arm.settings.nativeCadence, 'The head-to-head controls exclude Chromium tracing');
    for (const field of ['environment', 'cadenceObserver', 'cadenceAnalysis', 'runner', 'brz', 'hero', 'map', 'roads', 'brz-near', 'brz-medium', 'brz-far']) {
      const read = src => field === 'environment' ? src.environment : src.source[field];
      assert.deepEqual(read(arm), read(plain), 'Mismatched ' + field);
    }
    for (const field of ['sourceReceiptSha256', 'bundleReceiptSha256'])
      assert.equal(arm.source.build[field], plain.source.build[field], 'Mismatched ' + field);
    for (const field of ['dpr', 'assetDelayMs', 'screenshots', 'coldFirstRecoveryOnly', 'weatherFirstUse', 'rainBeforeImpact'])
      assert.equal(arm.settings[field], plain.settings[field], 'Mismatched ' + field);
    assert.deepEqual(arm.windows.map(w => w.phase), plain.windows.map(w => w.phase), 'Controls cover the same windows');
  }
  const rows = [];
  for (let i = 0; i < plain.windows.length; i++) {
    const windows = Object.fromEntries(Object.entries(arms).map(([arm, report]) => [arm, report.windows[i]]));
    const row = { phase: windows.plain.phase };
    for (const [arm, window] of Object.entries(windows)) {
      for (const key of ['mode', 'body', 'drawingBuffer', 'rasterizerDiscard', 'defeated'])
        assert.deepEqual(window.state[key], windows.plain.state[key], window.phase + ' control ' + key);
      assert.deepEqual(window.frameMs.n, windows.plain.frameMs.n);
      const total = key => window.samples.reduce((sum, s) => sum + s[key], 0);
      row[arm] = { n: window.frameMs.n, frameP50Ms: window.frameMs.p50, frameP95Ms: window.frameMs.p95,
        outsideRafP50Ms: window.outsideRafMs.p50, outsideRafFraction: divide(total('outsideRafMs'), total('frameMs')),
        rendererP50Ms: window.rendererMs.p50, subscriberP50Ms: window.subscriberMs.p50,
        finishP50Ms: window.finishMs.p50, snapshotP50MsOutside: window.snapshotMsOutside.p50,
        chromiumMainTaskFraction: divide(window.chromiumMs.TaskDuration, window.chromiumMs.Timestamp) };
    }
    row.finishMinusPlainMs = row.finish.frameP50Ms - row.plain.frameP50Ms;
    row.observedMinusFinishMs = row.observed.frameP50Ms - row.finish.frameP50Ms;
    rows.push(row);
  }
  function geometry(reference, sample) {
    const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    const cos = reference.look.reduce((sum, v, i) => sum + v * sample.look[i], 0) /
      (Math.hypot(...reference.look) * Math.hypot(...sample.look));
    return { bodyDisplacement: distance(reference.body, sample.body),
      cameraDisplacement: distance(reference.camera, sample.camera),
      lookAngleDegrees: Math.acos(Math.min(1, Math.max(-1, cos))) * 180 / Math.PI,
      referenceDraws: reference.renderer.calls, draws: sample.renderer.calls,
      referenceTriangles: reference.renderer.triangles, triangles: sample.renderer.triangles };
  }
  const views = Object.fromEntries(Object.entries(arms).map(([arm, report]) => {
    const find = name => report.windows.find(w => w.phase === name).state;
    const wreck = find('cadence-wreck');
    const controls = Object.fromEntries(['cadence-wreck-discard', 'cadence-wreck-restored', 'cadence-alive-exterior']
      .map(name => [name, geometry(wreck, find(name))]));
    for (const name of ['cadence-wreck-discard', 'cadence-wreck-restored']) {
      const pose = controls[name];
      assert(pose.bodyDisplacement === 0 && pose.cameraDisplacement < 0.01 && pose.lookAngleDegrees < 0.1,
        arm + ' ' + name + ' camera moved during the raster control');
    }
    return [arm, controls];
  }));
  return { views, checkout: plain.source.checkoutHead, environment: plain.environment, windows: rows,
    coldImpact: Object.fromEntries(Object.entries(arms).map(([arm, report]) => [arm, report.coldImpact])),
    interpretation: 'Frame intervals are rAF entry to the next rAF entry in a fresh process per arm. Outside-rAF fractions use sums of disjoint intervals. CDP main-thread task counters cover a separately bounded whole window. The living and defeated exterior share the car pose and camera object; the game selects their camera transforms. Timing deltas are descriptive and have no pass/fail thresholds.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [plain, finish, observed, output] = process.argv.slice(2);
  if (!output) throw Error('Usage: compare-recovery-cadence.mjs plain/cadence.json finish/cadence.json observed/cadence.json output.json');
  const reports = await Promise.all([plain, finish, observed].map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const result = compareCadence(...reports);
  await writeFile(output, JSON.stringify(result, null, 2));
  console.log('### World recovery frame intervals\n');
  console.log('| View and control | Plain p50 ms | Finish p50 ms | Finish + GL observer p50 ms | Plain outside rAF |');
  console.log('|---|---:|---:|---:|---:|');
  for (const row of result.windows) console.log('| ' + [row.phase, round(row.plain.frameP50Ms), round(row.finish.frameP50Ms),
    round(row.observed.frameP50Ms), round(row.plain.outsideRafFraction * 100) + '%'].join(' | ') + ' |');
}
