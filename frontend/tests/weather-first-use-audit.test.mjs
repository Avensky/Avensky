import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeWeather } from '../scripts/summarize-weather-first-use.mjs';

const phase = 'confirmed-recovery-1';
test('entry cost clips tasks to the measured cover window and counts only owned roof uploads', () => {
  const roof = { name: 'texSubImage2D', draw: 'rain', data: 'height', sourceViewBytes: 262144 };
  const report = { deathAudit: { trace: {
    marks: [{ phase: 'world-loading', at: 10 }],
    frames: [{ at: 45, loading: false, covered: true }, { at: 50, loading: false, covered: false }],
    longTasks: [{ at: 0, duration: 20 }, { at: 35, duration: 100 }],
    glAttribution: {
      draws: { rain: { name: 'world-rain' } }, dataOwners: { height: ['rain:uniform:roofHeight'] },
      passes: [{ phase: 'world-loading', target: null, uploads: [roof, { ...roof, data: 'unrelated' }] },
        { phase: 'world-loading', target: 'r2', uploads: [roof], weatherDraws: [{ draw: 'rain' }] }],
    },
  } }, cases: [{ name: 'entry-ready', state: { renderer: { programs: 8, memory: { textures: 2, geometries: 4 } } } }] };
  const summary = summarizeWeather(report);
  assert.deepEqual(summary.entry, { firstUncoveredRenderMs: 40, longestLongTaskOverlapMs: 15,
    entryReadyPrograms: 8, entryReadyGeometries: 4, entryReadyTextures: 2 });
  const byTarget = summary.windows[0].roofHeightTransfers;
  assert.equal(byTarget.canvas.uploads, 1);
  assert.deepEqual(byTarget.offscreen, { uploads: 1, sourceViewBytes: 262144, rainDraws: 1, fullUploadTables: 0 });
  assert.equal(summarizeWeather({}).entry.longestLongTaskOverlapMs, null);
});

function fixture() {
  const main = { id: 1, at: 0, endedAt: 1000, main: true, parent: null, camera: 'eye', target: null,
    phase, render: 1, calls: {}, slowDraws: [], slowCalls: [], weatherDraws: [], weatherDrawsDropped: 0 };
  const mirror = { ...main, id: 2, at: 10, endedAt: 810, main: false, parent: 1, camera: 'rear',
    target: 'r2', calls: {}, slowDraws: [], slowCalls: [], weatherDraws: [] };
  const rain = { name: 'world-rain', object: 'rain', geometry: 'lines', material: 'mat', programs: {
    r3: { at: 805, phase, mode: 'FIRST_PERSON', camera: 'rear', target: 'r2', pass: 2 },
    r4: { at: 995, phase, mode: 'FIRST_PERSON', camera: 'eye', target: null, pass: 1 },
  } };
  const gl = { captureWindows: { [phase]: 1 }, passes: [main, mirror], draws: { rain, other: { name: 'dashboard' } }, programs: {
    r3: { at: 20, draw: 'rain', target: 'r2', phase, pass: 2 },
    r4: { at: 991, draw: 'rain', target: null, phase, pass: 1 },
  } };
  const frame = { at: 2, finishedAt: 998, render: 1, phase, mode: 'FIRST_PERSON' };
  const report = { auditComplete: true, deathAudit: { settings: { weatherFirstUse: true }, trace: {
    frames: [frame], marks: [{ phase, at: 0 }], glAttribution: gl,
  } } };
  return { report, gl, rain, main, mirror, frame };
}

test('weather waits belong to the submitting pass and exact draw despite slow-table truncation', () => {
  const { report, main, mirror } = fixture();
  mirror.weatherDraws.push({ draw: 'rain', at: 15, ms: 790, camera: 'rear', target: 'r2', program: 'r3',
    calls: { getProgramInfoLog: { calls: 1, ms: 580 }, getShaderInfoLog: { calls: 2, ms: 200 } } });
  main.weatherDraws.push({ draw: 'rain', at: 990, ms: 5, camera: 'eye', target: null, program: 'r4', calls: {} });
  main.slowCalls = [{ at: 850, name: 'getProgramInfoLog', ms: 80, draw: 'other', target: null, resource: 'r9' }];
  const s = summarizeWeather(report), [rear, canvas] = s.firstUses;
  assert.equal(s.scenario, 'targeted-rain-onset-and-strike');
  assert.equal(rear.parentPassId, main.id);
  assert.equal(rear.creation, 'created-during-this-draw');
  assert.equal(rear.passWallMs, 800);
  assert.equal(rear.rootPassWallMs, 1000);
  assert.equal(rear.infoLogs.totalMs, 780);
  assert.equal(rear.infoLogs.coverage, 'exact-weather-draw');
  assert.deepEqual(rear.infoLogs.getShaderInfoLog, { calls: 2, ms: 200 });
  assert.equal(canvas.infoLogs.totalMs, 0);
  assert.equal(canvas.drawMs, 5);
  assert.equal(s.windows[0].longestSceneCallback.longestRetainedNativeCall.objectName, 'dashboard');
  assert.deepEqual(s.unseenTargets, [{ effect: 'storm-lightning', target: 'canvas' }, { effect: 'storm-lightning', target: 'offscreen' }]);
});

test('legacy draws use matched native calls and identify upper-table loss', () => {
  const { report, mirror, main } = fixture();
  mirror.slowDraws.push({ draw: 'rain', at: 15, ms: 790, camera: 'rear', target: 'r2', program: 'r3' });
  mirror.slowCalls.push(
    { at: 21, name: 'getProgramInfoLog', ms: 500, draw: 'rain', target: 'r2', resource: 'r3' },
    { at: 521, name: 'getShaderInfoLog', ms: 260, draw: 'rain', target: 'r2', resource: 'r5' },
  );
  mirror.calls = { getProgramInfoLog: { calls: 1, ms: 500 }, getShaderInfoLog: { calls: 2, ms: 261 } };
  main.weatherDrawsDropped = 1;
  const s = summarizeWeather(report);
  assert.equal(s.firstUses[0].timing, 'retained-draw');
  assert.equal(s.firstUses[0].infoLogs.coverage, 'retained-lower-bound');
  assert.equal(s.firstUses[0].infoLogs.totalMs, 760);
  assert.equal(s.firstUses[1].timing, 'pass-only');
  assert.equal(s.firstUses[1].creation, 'created-for-same-draw-in-pass');
  assert.equal(s.firstUses[1].weatherDrawsDroppedInPass, 1);
  assert.equal(s.firstUses[1].infoLogs, null);
  mirror.slowCalls.push({ at: 781, name: 'getShaderInfoLog', ms: 1, draw: 'rain', target: 'r2', resource: 'r6' });
  assert.equal(summarizeWeather(report).firstUses[0].infoLogs.coverage, 'all-pass-info-logs-retained');
});

test('same native program used on another target retains its own observation and creation owner', () => {
  const { report, gl, rain, main } = fixture();
  delete rain.programs.r4;
  gl.programs.r3.draw = 'other';
  main.weatherDraws.push({ draw: 'rain', at: 990, ms: 5, camera: 'eye', target: null, program: 'r3', calls: {} });
  const [rear, canvas] = summarizeWeather(report).firstUses;
  assert.equal(rear.observation, 'registry-first-use');
  assert.equal(canvas.observation, 'first-retained-use-on-target');
  assert.equal(canvas.creation, 'created-for-another-draw');
  assert.equal(canvas.infoLogs.totalMs, 0);
  assert.equal(canvas.target, 'canvas');
  assert.equal(canvas.passId, 1);
});

test('uncaptured and capped events retain only registry or frame evidence', () => {
  const { report, gl, rain } = fixture();
  rain.programs = { r3: { at: 2020, phase, camera: 'rear', target: 'r2' },
    r8: { at: 3050, phase: 'world-loading', camera: 'eye', target: null } };
  gl.programs.r3 = { at: 2005, phase, draw: 'rain', target: 'r2' };
  report.deathAudit.trace.frames.push({ at: 2000, finishedAt: 2050, phase, render: 2 }, {
    at: 3000, finishedAt: 3100, phase: 'world-loading', render: 3 });
  const [capped, outside] = summarizeWeather(report).firstUses;
  assert.equal(capped.window, 'phase-frame-limit');
  assert.equal(capped.creation, 'created-for-same-draw-in-frame');
  assert.equal(capped.sceneCallbackMs, 50);
  assert.equal(capped.createdToUseMs, 15);
  assert.equal(capped.infoLogs, null);
  assert.equal(outside.window, 'phase-outside-window');
  assert.equal(outside.creation, 'unobserved');
  assert.equal(outside.infoLogs, null);
});
