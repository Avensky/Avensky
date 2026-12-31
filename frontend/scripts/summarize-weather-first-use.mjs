import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const effects = ['world-rain', 'storm-lightning'];
const logMethods = ['getProgramInfoLog', 'getShaderInfoLog'];
const rounded = value => Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null;
const wall = (start, end) => Number.isFinite(start) && Number.isFinite(end) ? rounded(end - start) : null;
const id = value => typeof value === 'string' && /^[\w-]{1,100}$/.test(value) ? value : null;
const within = (time, start, end) => Number.isFinite(time) && time >= start && time <= end;
const output = (target) => target === null ? 'canvas' : typeof target === 'string' ? 'offscreen' : 'unknown';
const list = value => Array.isArray(value) ? value : [];

// The first uncovered canvas callback bounds entry. It is earlier than display
// presentation and can be later than the UI decision to remove the cover.
function entryCost(report, trace, frames) {
  const start = list(trace.marks).find(mark => mark.phase === 'world-loading')?.at;
  const reveal = frames.find(frame => frame.covered === false && frame.loading === false &&
    Number.isFinite(start) && frame.at >= start)?.at;
  const bounded = Number.isFinite(start) && Number.isFinite(reveal);
  const times = bounded ? list(trace.longTasks).map(task =>
    Math.min(task.at + task.duration, reveal) - Math.max(task.at, start)).filter(ms => ms > 0) : [];
  const renderer = list(report.cases).find(checkpoint => checkpoint.name === 'entry-ready')?.state?.renderer;
  return {
    firstUncoveredRenderMs: wall(start, reveal),
    longestLongTaskOverlapMs: bounded && Array.isArray(trace.longTasks) ? rounded(Math.max(0, ...times)) : null,
    entryReadyPrograms: renderer?.programs ?? null,
    entryReadyGeometries: renderer?.memory?.geometries ?? null,
    entryReadyTextures: renderer?.memory?.textures ?? null,
  };
}

// A parent pass includes its mirror's time, but the probe records each native
// upload only on the currently executing pass. Match the exact sampler source.
function roofTransfers(gl, passes) {
  const byTarget = {};
  for (const pass of passes) {
    const target = output(pass.target);
    const row = byTarget[target] ??= { rainDraws: 0, uploads: 0, sourceViewBytes: 0, fullUploadTables: 0 };
    row.rainDraws += list(pass.weatherDraws).filter(draw => gl.draws?.[draw.draw]?.name === 'world-rain').length;
    const uploads = list(pass.uploads);
    if (uploads.length === 256) row.fullUploadTables++;
    for (const call of uploads) {
      if (call.name !== 'texSubImage2D' || gl.draws?.[call.draw]?.name !== 'world-rain' ||
          !list(gl.dataOwners?.[call.data]).includes(call.draw + ':uniform:roofHeight')) continue;
      row.uploads++;
      row.sourceViewBytes += call.sourceViewBytes ?? 0;
    }
  }
  return byTarget;
}

function logTotals(calls, coverage) {
  const metrics = Object.fromEntries(logMethods.map(method => [method, {
    calls: calls?.[method]?.calls ?? 0, ms: rounded(calls?.[method]?.ms ?? 0),
  }]));
  return { coverage, ...metrics, totalMs: rounded(logMethods.reduce((sum, method) => sum + (calls?.[method]?.ms ?? 0), 0)) };
}

function retainedLogs(pass, draw) {
  const slow = list(pass.slowCalls);
  // The legacy table retains the 16 longest native calls of any kind.
  // Counts can prove that all info logs survived that cutoff, including zero.
  const complete = pass.calls && logMethods.every(method =>
    (pass.calls[method]?.calls ?? 0) === slow.filter(call => call.name === method).length);
  const calls = {};
  for (const call of slow) {
    if (!logMethods.includes(call.name) || call.draw !== draw.draw || call.target !== draw.target) continue;
    if (call.at < draw.at || call.at + call.ms > draw.at + draw.ms + 1e-6) continue;
    if (call.name === 'getProgramInfoLog' && call.resource !== draw.program) continue;
    const entry = calls[call.name] ??= { calls: 0, ms: 0 };
    entry.ms += call.ms;
    entry.calls++;
  }
  return logTotals(calls, complete ? 'all-pass-info-logs-retained' : 'retained-lower-bound');
}

function windowStatus(gl, phase, pass, frame, phaseFrames) {
  if (pass) return 'captured';
  if (!gl.captureWindows) return 'outside-recorded-passes';
  if (!Object.hasOwn(gl.captureWindows, phase)) return 'phase-outside-window';
  const index = phaseFrames.indexOf(frame);
  return index >= gl.captureWindows[phase] ? 'phase-frame-limit' : 'no-matching-pass';
}

function firstUses(gl, frames, passes) {
  const candidates = new Map();
  const remember = (key, program, use, registry) => {
    const index = JSON.stringify([key, program, use.target]);
    const existing = candidates.get(index);
    if (!existing || (!existing.registry && (registry || use.at < existing.use.at)))
      candidates.set(index, { key, program, use, registry });
  };
  for (const [key, draw] of Object.entries(gl.draws ?? {})) {
    if (!effects.includes(draw.name)) continue;
    if (draw.weatherFirstUses) {
      for (const use of Object.values(draw.weatherFirstUses)) remember(key, use.program, use, true);
    } else {
      for (const [program, use] of Object.entries(draw.programs ?? {})) remember(key, program, use, true);
    }
  }
  // Older reports kept only the first target per draw/program. Reconstruct
  // other observed targets from retained submissions when reading those reports.
  for (const pass of passes) {
    const submissions = [...list(pass.weatherDraws), ...list(pass.slowDraws)];
    for (const draw of submissions) {
      if (!draw.program || !effects.includes(gl.draws?.[draw.draw]?.name)) continue;
      remember(draw.draw, draw.program, { ...draw, at: draw.at + draw.ms, phase: pass.phase, pass: pass.id }, false);
    }
  }
  return [...candidates.values()].sort((a, b) => a.use.at - b.use.at).map(({ key, program, use, registry }) => {
    const owner = gl.draws[key], created = gl.programs?.[program];
    const matches = passes.filter(pass => pass.phase === use.phase && pass.target === use.target &&
      pass.camera === use.camera && within(use.at, pass.at, pass.endedAt));
    const pass = use.pass != null ? matches.find(p => p.id === use.pass) : matches.length === 1 ? matches[0] : null;
    const frame = pass ? frames.find(f => f.render === pass.render) : frames.find(f =>
      f.phase === use.phase && within(use.at, f.at, f.finishedAt));
    const phaseFrames = frames.filter(f => f.phase === use.phase);
    const sameDraw = d => d.draw === key && d.program === program && d.target === use.target && d.camera === use.camera && d.at <= use.at;
    const exact = list(pass?.weatherDraws).find(draw => draw.calls && sameDraw(draw));
    const retained = exact ?? list(pass?.slowDraws).filter(sameDraw).sort((a, b) => a.at - b.at)[0];
    const timing = exact ? 'exact-weather-draw' : retained ? 'retained-draw' : pass ? 'pass-only' : 'registry-only';
    const rootPass = pass && passes.find(p => p.render === pass.render && p.main && p.parent == null);
    let creation = 'unobserved';
    if (created) {
      if (created.draw && created.draw !== key) creation = 'created-for-another-draw';
      else if (created.draw === key && created.target === use.target && pass && created.pass === pass.id) {
        creation = retained && within(created.at, retained.at, retained.at + retained.ms + 1e-6)
          ? 'created-during-this-draw' : 'created-for-same-draw-in-pass';
      } else if (created.draw === key && created.target === use.target && frame && within(created.at, frame.at, frame.finishedAt)) {
        creation = 'created-for-same-draw-in-frame';
      } else if (created.target !== use.target || created.at < (retained?.at ?? frame?.at) || created.phase !== use.phase) {
        creation = 'previously-created';
      } else creation = 'creation-observed';
    }
    return {
      effect: owner.name, object: id(owner.object), geometry: id(owner.geometry), material: id(owner.material),
      program: id(program), target: output(use.target), targetId: id(use.target), camera: id(use.camera),
      observation: registry ? 'registry-first-use' : 'first-retained-use-on-target',
      phase: id(use.phase), render: frame?.render ?? pass?.render ?? null, mode: id(frame?.mode ?? pass?.mode ?? use.mode),
      firstUseAt: rounded(use.at), creation, createdAt: rounded(created?.at), creationPhase: id(created?.phase),
      createdToUseMs: wall(created?.at, use.at),
      window: windowStatus(gl, use.phase, pass, frame, phaseFrames), timing,
      passId: pass?.id ?? null, parentPassId: pass?.parent ?? null, passWallMs: wall(pass?.at, pass?.endedAt),
      rootPassWallMs: wall(rootPass?.at, rootPass?.endedAt),
      sceneCallbackMs: wall(frame?.at, frame?.finishedAt), drawMs: rounded(retained?.ms),
      infoLogs: exact ? logTotals(exact.calls, 'exact-weather-draw') : retained ? retainedLogs(pass, retained) : null,
      weatherDrawsDroppedInPass: pass?.weatherDrawsDropped ?? null,
    };
  });
}

export function summarizeWeather(report, reportSha256 = null) {
  const trace = report.deathAudit?.trace ?? {}, gl = trace.glAttribution ?? {};
  const frames = list(trace.frames), passes = list(gl.passes);
  const uses = firstUses(gl, frames, passes);
  const settings = report.deathAudit?.settings;
  const phases = [...new Set([...Object.keys(gl.captureWindows ?? {}), ...list(trace.marks).map(m => m.phase)])];
  const windows = phases.map(phase => {
    const roots = passes.filter(p => p.main && p.parent == null && p.phase === phase);
    const selected = frames.filter(f => f.phase === phase && Number.isFinite(f.finishedAt));
    const longest = [...selected].sort((a, b) => (b.finishedAt - b.at) - (a.finishedAt - a.at))[0];
    const phaseUses = uses.filter(u => u.phase === phase);
    const longestFramePasses = longest ? passes.filter(p => p.render === longest.render) : [];
    const slowestCall = longestFramePasses.flatMap(p => list(p.slowCalls).map(call => ({ pass: p, call })))
      .sort((a, b) => b.call.ms - a.call.ms)[0];
    return {
      phase: id(phase), frameLimit: gl.captureWindows?.[phase] ?? null, completedFrames: selected.length,
      capturedMainPasses: roots.length, capturedNestedPasses: passes.filter(p => p.phase === phase && p.parent != null).length,
      roofHeightTransfers: roofTransfers(gl, passes.filter(p => p.phase === phase)),
      weatherDrawsDropped: passes.filter(p => p.phase === phase).reduce((sum, p) => sum + (p.weatherDrawsDropped ?? 0), 0),
      longestSceneCallback: longest ? {
        render: longest.render, ms: wall(longest.at, longest.finishedAt),
        detailedPassCaptured: roots.some(p => p.render === longest.render),
        firstWeatherUseInCallback: phaseUses.filter(use => use.render === longest.render).map(use => use.program),
        longestRetainedNativeCall: slowestCall ? {
          method: id(slowestCall.call.name), ms: rounded(slowestCall.call.ms), passId: slowestCall.pass.id,
          target: output(slowestCall.call.target), objectName: id(gl.draws?.[slowestCall.call.draw]?.name),
        } : null,
      } : null,
    };
  });
  const conditions = list(report.cases).filter(c => ['entry-ready', 'full-speed-first-person', 'fatal-impact-first-person',
    'impact-recovered-first-person', 'weather-strike'].includes(c.name)).map(c => ({
      checkpoint: c.name, rain: rounded(c.state?.weather?.rain), visible: c.state?.weather?.visible ?? null,
    }));
  return {
    formatVersion: 1, reportSha256, complete: report.auditComplete === true, observedRenderers: list(gl.observedRenderers).length,
    checkoutHead: id(report.source?.checkoutHead), sourceRef: id(report.source?.build?.productionParity?.commit),
    bundleReceiptSha256: id(report.source?.build?.bundleReceiptSha256), observerSha256: id(report.source?.glObserver?.sha256),
    scenario: settings?.weatherFirstUse ? 'targeted-rain-onset-and-strike' : settings?.rainBeforeImpact ? 'rain-before-impact' : 'natural-weather-clock',
    entry: entryCost(report, trace, frames), conditions, windows, firstUses: uses,
    unseenTargets: effects.flatMap(effect => ['canvas', 'offscreen'].filter(target =>
      !uses.some(u => u.effect === effect && u.target === target)).map(target => ({ effect, target }))),
    interpretation: [
      'Draws, passes and scene callbacks have overlapping wall times. The main pass includes its nested offscreen pass.',
      'Info-log totals measure witnessed CPU/driver waits. A legacy retained lower bound may omit short calls. Registry-only elapsed times include other work.',
      'First-retained use on a second target may follow earlier uncaptured reuse. Unseen targets have no observed use in the available evidence.',
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [reportPath, outputPath] = process.argv.slice(2);
  if (!reportPath || process.argv.length > 4) throw Error('Usage: node summarize-weather-first-use.mjs REPORT.json [SUMMARY.json]');
  if (outputPath && resolve(reportPath) === resolve(outputPath)) throw Error('The summary must use a separate path.');
  const bytes = await readFile(reportPath);
  const summary = summarizeWeather(JSON.parse(bytes), createHash('sha256').update(bytes).digest('hex'));
  if (outputPath) await writeFile(outputPath, JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary));
}
