import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// JSON-only analysis of the existing observer, with no browser or asset access.
// Usage: node summarize-world-recovery-audit.mjs report.json [summary.json] --label baseline
// PR334 reference finding: 2,216.8 ms in first-use info-log calls within a
// 2,270.3 ms exterior pass; six programs for five existing head materials.
// Those reference numbers are not substituted for values read from a report.
const digest = value => createHash('sha256').update(value).digest('hex');
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const rounded = value => number(value) === null ? null : Math.round(value * 1000) / 1000;
const delta = (end, start) => number(end) === null || number(start) === null ? null : rounded(end - start);
const list = value => Array.isArray(value) ? value : [];
const unique = values => [...new Set(values.filter(value => value !== null && value !== undefined))];
const hash = value => typeof value === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/i.test(value) ? value : null;
const label = value => typeof value === 'string' && value.length <= 160 &&
  !/(?:https?:|file:|data:)/i.test(value) && /^[\p{L}\p{N}_. :/@#()+-]*$/u.test(value) ? value : null;
const vector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? value : null;
const rendererCounts = value => value ? Object.fromEntries(['geometries', 'textures', 'programs'].map(key => [key, number(value[key])])) : null;
const stats = values => {
  const sorted = values.filter(value => number(value) !== null).sort((a, b) => a - b);
  const at = fraction => sorted.length ? rounded(sorted[Math.ceil(sorted.length * fraction) - 1]) : null;
  return { count: sorted.length, p50: at(.5), p95: at(.95), max: rounded(sorted.at(-1)) };
};
const errorSummary = value => {
  const text = typeof value === 'string' ? value : String(value?.message ?? value);
  const category = /out of memory|heap|oom|sigkill/i.test(text) ? 'memory-or-termination' :
    /webglcontextlost|context lost/i.test(text) ? 'graphics-context-loss' :
      /shader|glsl|compile|link program/i.test(text) ? 'shader-or-compilation' :
        /chunk|module|import/i.test(text) ? 'module-or-chunk' :
          /typeerror/i.test(text) ? 'type-error' : /rangeerror/i.test(text) ? 'range-error' : 'other';
  // Raw errors can contain URLs, shader source, or asset data. Retain every
  // entry by category, size and digest instead of reproducing those strings.
  return { category, name: label(value?.name), code: label(value?.code), bytes: Buffer.byteLength(text), sha256: digest(text) };
};
const nativeMethods = [
  'createProgram', 'createShader', 'shaderSource', 'attachShader', 'compileShader', 'linkProgram',
  'getProgramInfoLog', 'getShaderInfoLog', 'getProgramParameter', 'getShaderParameter',
  'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'useProgram',
  'createBuffer', 'bindBuffer', 'bufferData', 'bufferSubData', 'createTexture',
  'texImage2D', 'texImage3D', 'texSubImage2D', 'texSubImage3D', 'texStorage2D', 'texStorage3D',
  'compressedTexImage2D', 'compressedTexImage3D', 'compressedTexSubImage2D', 'compressedTexSubImage3D',
  'generateMipmap', 'renderbufferStorage', 'renderbufferStorageMultisample',
  'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'finish',
];

export function summarize(report, reportSha256, requestedLabel = 'world-recovery-audit') {
  const audit = report.deathAudit ?? {}, trace = audit.trace ?? {}, gl = trace.glAttribution ?? {};
  const frames = list(trace.frames), marks = list(trace.marks), passes = list(gl.passes);
  const drawRegistry = gl.draws ?? {}, programRegistry = gl.programs ?? {};
  const cases = list(report.cases), source = report.source ?? {}, environment = report.environment ?? {};
  const fatalMark = marks.find(mark => /^fatal-impact/.test(mark.phase ?? ''));
  const fatalPasses = passes.filter(pass => pass.main && pass.phase === fatalMark?.phase).sort((a, b) => a.at - b.at);
  const first = fatalPasses.find(pass => pass.mode === 'DEFAULT') ?? fatalPasses[0] ?? null;
  const firstFrame = first ? frames.find(frame => frame.render === first.render) : null;
  const native = first?.calls ?? {};
  const firstDuration = first ? delta(first.endedAt, first.at) : null;
  const infoLogMs = first ? (native.getProgramInfoLog?.ms ?? 0) + (native.getShaderInfoLog?.ms ?? 0) : null;
  const rawNewPrograms = first ? Object.entries(programRegistry).filter(([, program]) => program.pass === first.id) : [];
  const beforeImpact = at => first && number(at) !== null && at < first.at;
  const priorUses = draw => Object.entries(draw?.programs ?? {}).filter(([, use]) => beforeImpact(use.at));
  const group = draw => list(draw?.ancestors).some(name => /^hub-avatar-/.test(name)) ? 'actor' :
    list(draw?.ancestors).some(name => name === 'VEHICLE_ROOT' || /^vehicle-presentation-/.test(name)) ? 'vehicle' :
      list(draw?.ancestors).includes('authored-world') ? 'world' : 'other';
  const describe = key => {
    const draw = drawRegistry[key] ?? {};
    const earlier = priorUses(draw);
    const offscreen = earlier.filter(([, use]) => use.target !== null && use.target !== undefined);
    return {
      object: label(draw.object), mesh: label(draw.name), geometry: label(draw.geometry),
      material: label(draw.material), materialName: label(draw.materialName), materialType: label(draw.materialType),
      group: group(draw), ancestors: list(draw.ancestors).map(label),
      firstPhase: label(draw.firstPhase), firstMode: label(draw.firstMode),
      priorCanvasUse: earlier.some(([, use]) => use.target === null),
      priorOffscreenUses: offscreen.map(([program, use]) => ({ program: label(program), target: label(use.target),
        camera: label(use.camera), at: rounded(use.at),
        seenInNestedFirstPersonPass: passes.some(pass => !pass.main && pass.mode === 'FIRST_PERSON' &&
          pass.target === use.target && pass.camera === use.camera && beforeImpact(pass.at)) })),
      sameObjectHadPriorOffscreenUse: offscreen.length > 0,
    };
  };
  const newPrograms = rawNewPrograms.map(([id, program]) => ({ program: label(id), at: rounded(program.at),
    target: label(program.target), owner: describe(program.draw) }));
  const materialIds = unique(rawNewPrograms.map(([, program]) => drawRegistry[program.draw]?.material));
  const newMaterials = materialIds.map(material => {
    const owners = Object.entries(drawRegistry).filter(([, draw]) => draw.material === material);
    const objects = unique(owners.map(([, draw]) => draw.object));
    return { material: label(material), materialName: label(owners[0]?.[1].materialName),
      newPrograms: newPrograms.filter(program => program.owner.material === material).map(program => program.program),
      observedObjectCount: objects.length, sharedBetweenObservedObjects: objects.length > 1,
      observedOwners: owners.map(([key]) => describe(key)) };
  });
  const waitOwners = new Map();
  for (const call of list(first?.slowCalls)) {
    if (!['getProgramInfoLog', 'getShaderInfoLog'].includes(call.name)) continue;
    const row = waitOwners.get(call.draw) ?? { owner: describe(call.draw), retainedInfoLogMs: 0, calls: [] };
    row.retainedInfoLogMs += call.ms ?? 0;
    row.calls.push({ method: call.name, ms: rounded(call.ms), resource: label(call.resource) });
    waitOwners.set(call.draw, row);
  }
  const topWaitOwners = [...waitOwners.entries()].map(([key, row]) => ({ ...row,
    retainedInfoLogMs: rounded(row.retainedInfoLogMs),
    newProgramIds: rawNewPrograms.filter(([, program]) => program.draw === key).map(([id]) => label(id)),
    observedProgramIds: unique(list(first?.slowDraws).filter(draw => draw.draw === key).map(draw => label(draw.program))),
    retainedDrawWallMs: rounded(list(first?.slowDraws).filter(draw => draw.draw === key).reduce((sum, draw) => sum + draw.ms, 0)),
  })).sort((a, b) => b.retainedInfoLogMs - a.retainedInfoLogMs);
  const newDrawGroups = { actor: 0, vehicle: 0, world: 0, other: 0 };
  for (const key of list(first?.newDraws)) newDrawGroups[group(drawRegistry[key])]++;
  const firstCalls = Object.fromEntries(nativeMethods.filter(name => native[name]).map(name => [name, {
    calls: number(native[name].calls), ms: rounded(native[name].ms), maxMs: rounded(native[name].maxMs),
    bytes: number(native[name].bytes), ...(native[name].sourceViewBytes === undefined ? {} : { sourceViewBytes: number(native[name].sourceViewBytes) }),
  }]));
  const textureUploads = list(first?.uploads).filter(call => /^(tex|compressedTex)/.test(call.name ?? '')).map(call => ({
    method: nativeMethods.includes(call.name) ? call.name : null, ms: rounded(call.ms),
    sourceWidth: number(call.sourceWidth), sourceHeight: number(call.sourceHeight), sourceViewBytes: number(call.sourceViewBytes),
    owner: describe(call.draw),
  }));
  const fast = cases.find(item => item.name === 'full-speed-first-person')?.state;
  const recoveryFrames = fatalMark ? frames.filter(frame => frame.at >= fatalMark.at) : [];
  const ownershipKeys = { scene: 'scene', camera: 'cameraId', roster: 'roster', drivers: 'drivers', avatar: 'avatar' };
  const ownership = Object.fromEntries(Object.entries(ownershipKeys).map(([name, frameKey]) => [name, {
    observedIds: unique(recoveryFrames.map(frame => label(frame[frameKey]))),
    matchesBeforeImpact: fast?.identities?.[name] && recoveryFrames.length ?
      recoveryFrames.every(frame => frame[frameKey] === fast.identities[name]) : null,
  }]));
  const before = list(audit.destruction?.before), after = list(audit.destruction?.after);
  const afterById = new Map(after.map(mesh => [mesh.id, mesh]));
  const authoredIds = new Set([...before, ...after].map(mesh => mesh.id));
  const instanceWrites = Object.entries(trace.instanceWrites?.[fatalMark?.phase] ?? {}).filter(([id]) => authoredIds.has(id));
  const phaseCadence = marks.map((mark, index) => {
    const end = marks[index + 1]?.at ?? Infinity;
    const selected = frames.filter(frame => frame.at >= mark.at && frame.at < end);
    const beats = list(trace.heartbeats).filter(at => at >= mark.at && at < end);
    const gaps = values => values.slice(1).map((value, i) => value - values[i]);
    const longTasks = list(trace.longTasks).filter(task => task.at >= mark.at && task.at < end);
    return { phase: label(mark.phase), frames: selected.length,
      firstRenderDelayMs: delta(selected[0]?.at, mark.at), firstFinishedCallbackDelayMs: delta(selected[0]?.finishedAt, mark.at),
      renderWallMs: stats(selected.map(frame => delta(frame.finishedAt, frame.at))),
      frameGapMs: stats(gaps(selected.map(frame => frame.at))), heartbeatGapMs: stats(gaps(beats)),
      longTasks: { count: longTasks.length, totalMs: rounded(longTasks.reduce((sum, task) => sum + task.duration, 0)),
        maxMs: rounded(longTasks.length ? Math.max(...longTasks.map(task => task.duration)) : null) },
      coveredFrames: selected.filter(frame => frame.covered).length,
      disconnectedFrames: selected.filter(frame => frame.connected === false).length,
      loadingFrames: selected.filter(frame => frame.loading).length };
  });
  const afterResources = fatalMark ? list(trace.resources).filter(resource => resource.at >= fatalMark.at) : [];
  const fatalEnd = fatalMark ? marks[marks.indexOf(fatalMark) + 1]?.at ?? Infinity : null;
  const dependencies = source.installedDependencies ?? {}, provenance = source.build?.provenance ?? {};
  return {
    formatVersion: 1, label: label(requestedLabel), reportSha256,
    provenance: { checkoutHead: hash(environment.checkoutHead ?? source.checkoutHead), buildHead: hash(environment.buildHead ?? provenance.buildHead),
      productionBase: hash(environment.productionBase ?? source.build?.productionParity?.commit),
      buildKind: label(source.build?.kind), verifiedProductionInputs: number(source.build?.productionParity?.verifiedInputs),
      node: label(environment.node ?? source.node), playwright: label(environment.playwright), chromium: label(environment.chromium),
      threeInstalled: label(environment.threeInstalled ?? dependencies.threeVersion),
      threeAtBuild: label(environment.threeAtBuild ?? provenance.installedDependencies?.threeVersion),
      frontendLockSha256: hash(dependencies.frontendLockSha256),
      sourceReceiptSha256: hash(source.build?.sourceReceiptSha256), bundleReceiptSha256: hash(source.build?.bundleReceiptSha256),
      runnerSha256: hash(source.runner?.sha256), observerSha256: hash(source.glObserver?.sha256), servedHtmlSha256: hash(source.servedHtml?.sha256),
      harness: list(source.build?.productionParity?.harnessInputs).map(input => ({ path: label(input.path),
        compiledSha256: hash(input.compiledSha256), referenceSha256: hash(input.referenceSha256),
        identicalToReference: input.identicalToReference ?? (input.compiledSha256 === input.referenceSha256) })),
      assets: Object.fromEntries(['map', 'brz', 'hero', 'brz-near', 'brz-medium', 'brz-far'].filter(key => source[key]).map(key =>
        [key, { bytes: number(source[key].bytes), sha256: hash(source[key].sha256) }])),
    },
    settings: Object.fromEntries(['dpr', 'synchronousGpu', 'assetDelayMs', 'screenshots', 'cameraAdjustmentCases',
      'postAuditCaptures', 'coldFirstRecoveryOnly', 'glAttribution', 'rainBeforeImpact'].map(key => [key,
      typeof audit.settings?.[key] === 'boolean' ? audit.settings[key] : number(audit.settings?.[key])])),
    status: { complete: report.auditComplete === true, crashed: report.crashed === true,
      errors: list(report.errors).map(errorSummary), injectedFailureErrors: list(report.injectedFailureErrors).map(errorSummary),
      diagnosticErrors: [audit.traceError].filter(value => value !== null && value !== undefined).map(errorSummary),
      deviations: list(audit.deviations).map(errorSummary), console: list(report.console).map(entry => ({ type: label(entry.type), ...errorSummary(entry.text) })),
      rawErrorMessagesOmitted: true, unavailableAssetCount: list(report.unavailableAssets).length,
      contextLossEvents: unique(cases.flatMap(item => list(item.state?.events).filter(event => event.type === 'webglcontextlost').map(event => event.at))).length,
      peakRssKiB: number(report.browserProcess?.peakRssKiB),
      nativeExit: report.browserProcess?.exit ? { code: number(report.browserProcess.exit.code),
        signal: label(report.browserProcess.exit.signal), intentional: report.browserProcess.exit.intentional === true } : null,
      browserDisconnected: Boolean(report.browserDisconnected) },
    cases: cases.map(item => ({ name: label(item.name), render: number(item.state?.renders), mode: label(item.state?.cameraMode),
      connected: item.state?.connected ?? null, loading: item.state?.loading ?? null, fatal: item.state?.fatal ?? null,
      defeated: item.state?.health?.defeated ?? null, canDrive: item.state?.canDrive ?? null,
      camera: vector(item.state?.camera), body: vector(item.state?.body),
      weather: { rain: number(item.state?.weather?.rain), visible: item.state?.weather?.visible ?? null } })),
    coldRecovery: { verified: audit.coldFirstRecovery?.verified === true,
      priorRenderedModes: list(audit.coldFirstRecovery?.priorRenderedModes).map(label), priorFrames: number(audit.coldFirstRecovery?.priorFrames),
      recoveryFrames: number(audit.coldFirstRecovery?.recoveryFrames), returnedMode: label(audit.coldFirstRecovery?.returnedMode),
      skippedWarmups: list(audit.coldFirstRecovery?.skippedWarmups).map(label),
      explicitPreparations: list(audit.coldFirstRecovery?.explicitPreparations).map(label),
      rainPreparation: audit.rainPreparation ? { render: number(audit.rainPreparation.render), mode: label(audit.rainPreparation.mode),
        weather: { rain: number(audit.rainPreparation.weather?.rain), visible: audit.rainPreparation.weather?.visible ?? null } } : null,
      gestures: list(audit.gestures).map(gesture => ({ kind: label(gesture.kind), orbitDistance: number(gesture.orbitDistance),
        lookDistance: number(gesture.lookDistance), motion: number(gesture.motion) })), ownership },
    firstFatalPass: first ? { id: first.id, render: first.render, mode: label(first.mode), confirmedExterior: first.mode === 'DEFAULT', renderer: label(first.renderer), context: label(first.context),
      fullDurationMs: firstDuration, submissionMs: delta(first.submittedAt, first.at), finishCallMs: rounded(native.finish?.ms),
      sceneCallbackDurationMs: delta(firstFrame?.finishedAt, firstFrame?.at),
      markToFirstRenderMs: delta(firstFrame?.at, fatalMark?.at), markToFinishedCallbackMs: delta(firstFrame?.finishedAt, fatalMark?.at),
      infoLogMs: rounded(infoLogMs), infoLogFraction: firstDuration > 0 ? rounded(infoLogMs / firstDuration) : null,
      approximateProbeBookkeepingMs: rounded(first.probeBookkeepingMs), shadowEnabled: first.shadowEnabled ?? null,
      nestedRenderPasses: passes.filter(pass => pass.parent === first.id).length,
      before: rendererCounts(first.before), after: rendererCounts(first.after), nativeCalls: firstCalls,
      newProgramCount: newPrograms.length, newActorProgramCount: newPrograms.filter(program => program.owner.group === 'actor').length,
      newActorProgramsWithPriorOffscreenUse: newPrograms.filter(program => program.owner.group === 'actor' && program.owner.sameObjectHadPriorOffscreenUse).length,
      newMaterialCount: newMaterials.length, newPrograms, newMaterials, topWaitOwners,
      newDrawKeyCount: list(first.newDraws).length, newDrawGroups,
      retainedUploadEvents: list(first.uploads).length, textureUploads,
    } : null,
    scenery: { beforeMeshes: before.length, afterMeshes: after.length,
      beforeSlots: before.reduce((sum, mesh) => sum + mesh.count, 0), afterSlots: after.reduce((sum, mesh) => sum + mesh.count, 0),
      retainedMeshes: before.filter(mesh => afterById.has(mesh.id)).length,
      geometryAndSlotParity: before.length > 0 && before.length === after.length && before.every(mesh => {
        const next = afterById.get(mesh.id); return next && next.count === mesh.count && next.geometry === mesh.geometry;
      }),
      authoredWrites: instanceWrites.reduce((sum, [, value]) => ({ matrices: sum.matrices + value.matrices,
        colors: sum.colors + value.colors }), { matrices: 0, colors: 0 }) },
    resources: { afterImpact: afterResources.length,
      duringFatalPhase: afterResources.filter(resource => resource.at < fatalEnd).length,
      codeOrModelAfterImpact: afterResources.filter(resource => /\.(?:glb|gltf|bin|wasm|js|json)(?:$|\?)/i.test(resource.path ?? '')).length,
      faviconsAfterImpact: afterResources.filter(resource => /\/favicon\.(?:ico|png|svg)(?:$|\?)/i.test(resource.path ?? '')).length },
    observedRendererCount: list(gl.observedRenderers).length, phaseCadence,
    caveats: [
      'Controlled transport/health replay; this is not an authenticated server wall-impact or physical-device performance test.',
      'GL-call timings are CPU wall time. First-use info-log waits may include driver synchronization; they are not pure compiler CPU time.',
      'A finish call and completed renderer callback do not measure presentation latency. Inspect frame/RAF cadence separately.',
      'Weather follows elapsed fixture time. Compare actual case weather; do not equate different runs with matched weather.',
      'Pass/draw durations are inclusive; native-call aggregates are exclusive to their observed pass. Do not sum overlapping measures.',
      'Only top16 slow calls/draws and last256 uploads per pass are retained. Owner wait totals are lower bounds; aggregate call metrics remain separate.',
      'The observer does not wrap every GL or extension API. Buffer-handle attribution can be affected by VAO bindings; texture view sizes are not transferred or allocated bytes.',
      'Prior offscreen uses identify actual target/camera/program IDs. Nested first-person targets provide mirror context, not a general guarantee that every offscreen pass is a mirror.',
      'Material sharing describes objects actually observed in this finite run. Hidden or unrendered objects are outside that registry.',
      'Installed dependencies do not establish the dependency versions of an older bundle without recorded build provenance.',
    ],
  };
}

async function main() {
  const args = process.argv.slice(2);
  let requestedLabel = 'world-recovery-audit';
  const labelIndex = args.indexOf('--label');
  if (labelIndex >= 0) {
    if (!args[labelIndex + 1] || !label(args[labelIndex + 1])) throw new Error('Invalid summary label');
    requestedLabel = args[labelIndex + 1]; args.splice(labelIndex, 2);
  }
  if (args.length < 1 || args.length > 2) throw new Error('Supply a report path and optional summary path');
  if (args[1] && resolve(args[0]) === resolve(args[1])) throw new Error('Summary output must differ from its report input');
  const bytes = await readFile(args[0]);
  const summary = summarize(JSON.parse(bytes.toString('utf8')), digest(bytes), requestedLabel);
  if (args[1]) await writeFile(args[1], JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary));
}

// Importing summarize for a focused test must not perform filesystem I/O.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(JSON.stringify({ formatVersion: 1, status: 'summary-failed', error: errorSummary(error) })); process.exitCode = 1; });
}
