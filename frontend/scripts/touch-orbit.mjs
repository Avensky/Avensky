import assert from 'node:assert/strict';

// A single horizontal swipe is deliberate. It separates rotation from the
// automatic vertical camera change when the car dies. Units are CSS pixels.
const dx = 96;
const angleThreshold = Math.PI / 360; // half a degree
const angleFrom = (bearing, base) => Math.atan2(Math.sin(bearing - base), Math.cos(bearing - base));
const sameBody = (a, b) => a?.length === 3 && b?.length === 3 && Math.hypot(...a.map((v, i) => v - b[i])) < 0.01;

export function summarizeOrbitTrial(trial, rest, point, defeated) {
  const { label, events, frames, changes } = trial;
  assert(!Object.values(trial.dropped ?? {}).some(Boolean), label + ' truncated probe');
  assert(!Object.values(rest.dropped ?? {}).some(Boolean), label + ' truncated stationary control');
  assert(rest.frames.length >= 3 && !rest.events.length, label + ' requires an untouched control');
  const exterior = f => f.visible && !f.covered && !f.loading && f.connected && f.mode === 'DEFAULT' &&
    f.defeated === defeated && (!defeated || f.orbitEnabled) && f.radius >= 3 && Number.isFinite(f.bearing);
  assert(rest.frames.every(exterior),
    label + ' control must show the expected exterior');
  const home = rest.frames.at(-1);
  const noise = Math.max(...rest.frames.map(f => Math.abs(angleFrom(f.bearing, home.bearing))));
  assert(noise < angleThreshold, label + ' control camera was moving at rest');
  const touch = events.filter(e => e.type.startsWith('pointer') && e.pointerType === 'touch');
  const down = touch.find(e => e.type === 'pointerdown');
  const up = touch.find(e => e.type === 'pointerup' && e.pointerId === down?.pointerId);
  if (down) assert(down.trusted && Math.abs(down.x - point.x) < 1 && Math.abs(down.y - point.y) < 1,
    label + ' native contact must arrive at the requested point');
  const moves = touch.filter(e => e.type === 'pointermove' && down && e.pointerId === down.pointerId && e.x > down.x);
  const move = moves[0];
  assert(moves.every(e => e.trusted), label + ' received untrusted input');
  // A canceled/missing native move or a swallowed first contact is a result.
  const fullSwipe = moves.some(e => Math.abs(e.x - (point.x + dx)) < 1 && Math.abs(e.y - point.y) < 1);
  // Ownership switches before the camera necessarily leaves the cockpit. A
  // yaw-only gesture must reach the measured exterior radius at this body pose.
  const matching = f => exterior(f) && sameBody(f.body, home.body) &&
    (!defeated || Math.abs(f.radius - home.radius) <= Math.max(.25, home.radius * .05));
  const actual = frames.filter(matching);
  assert(actual.length >= 4 && actual.every(f => f.scene === home.scene && f.camera === home.camera),
    label + ' incomplete observation of the original stationary exterior');
  const moved = reading => Number.isFinite(reading.bearing) && angleFrom(reading.bearing, home.bearing) < -angleThreshold;
  const canceled = touch.some(e => down && e.pointerId === down.pointerId && e.type === 'pointercancel');
  const delivery = !down ? 'missing-down' : !down.canvas ? 'down-outside-canvas' : !move ? 'missing-move'
    : !moves.every(e => e.canvas) ? 'move-outside-canvas' : !fullSwipe ? 'partial-move'
    : canceled ? 'canceled' : !up?.trusted ? 'missing-up' : 'complete';
  const delivered = delivery === 'complete';
  const movingBeforeInput = Boolean(move && actual.some(f => f.at < move.at && Math.abs(angleFrom(f.bearing, home.bearing)) >= angleThreshold));
  const attributable = delivered && !movingBeforeInput;
  const frame = attributable && actual.find(f => f.at >= move.at && moved(f));
  const change = attributable && changes.find(e => e.at >= move.at && matching(e) && moved(e));
  const status = !delivered ? 'incomplete-delivery' : movingBeforeInput ? 'unattributable-pre-move-motion'
    : frame ? 'responded' : 'no-rendered-response';
  return { label, status, delivery, moveEvents: moves.length, fullSwipe, touchEnded: Boolean(up?.trusted), movingBeforeInput,
    downAt: down?.at ?? null, downRender: down?.render ?? null, firstMoveAt: move?.at ?? null, firstMoveMark: move?.mark ?? null,
    moveDispatchDelayMs: move && Number.isFinite(move.stamp) && move.stamp <= move.at ? move.at - move.stamp : null,
    firstChangeAt: change?.at ?? null, firstChangeSource: change?.source ?? null,
    firstChangeDuringFirstMove: change ? change.dispatchMark === move.mark : null,
    firstMoveToCameraChangeMs: change ? change.at - move.at : null,
    firstChangedFrame: frame?.render ?? null, firstChangedFrameMark: frame?.mark ?? null,
    firstMoveToRenderStartMs: frame ? frame.at - move.at : null,
    firstMoveToRenderEndMs: frame && Number.isFinite(frame.finishedAt) ? frame.finishedAt - move.at : null,
    firstMoveToRenderFrames: frame ? frame.render - move.render : null,
    firstDownToRenderStartMs: frame ? frame.at - down.at : null,
    impactToDownMs: down && Number.isFinite(trial.impactAt) ? down.at - trial.impactAt : null,
    downMode: down?.mode ?? null, downDefeated: down?.defeated ?? null, downOrbitEnabled: down?.orbitEnabled ?? null,
    firstMoveOrbitEnabled: move?.orbitEnabled ?? null, canceled,
    downBeforeFirstObservedExterior: down && Number.isFinite(trial.impactAt) ? down.at < actual[0].at : null,
    readyFrameToDownMs: down && trial.readyFrame ? down.at - trial.readyFrame.at : null,
    firstExterior: actual[0].render, firstExteriorAt: actual[0].at, observedUntil: actual.at(-1).finishedAt, homeBearing: home.bearing, controlNoiseRadians: noise,
    firstResponseRadians: frame ? angleFrom(frame.bearing, home.bearing) : null };
}

// The live observer must decide before the later stationary control is
// available. Match its selected submission to the independently scored turn.
export function summarizeFrameGpu(trial, capture, drainRequested) {
  const observation = capture.frameGpu, target = trial.firstChangedFrameMark;
  const entry = { label: trial.label, firstChangedFrameMark: target, observedFrameMark: observation?.frameMark ?? null,
    observationStatus: observation?.status ?? null };
  if (trial.label !== capture.label) throw Error('Mismatched touch trial and GPU capture');
  if (!target) return { ...entry, status: 'no-input-linked-render' };
  if (!observation?.frameMark) return { ...entry, status: 'no-gpu-observation' };
  if (observation.frameMark !== target) return { ...entry, status: 'different-render-observed' };
  if (observation.status !== 'bracketed') return { ...entry, status: 'no-complete-gpu-bracket' };
  const frames = capture.frames.filter(frame => frame.mark === target);
  if (frames.length !== 1) return { ...entry, status: 'no-unique-render' };
  const frame = frames[0], drain = observation.drain;
  const started = Number.isFinite(drain?.startedAt);
  const ended = Number.isFinite(drain?.finishedAt);
  // All four timestamps come from the same document's performance clock.
  // Keep the observation in the original capture even if its clocks disagree.
  if (!Number.isFinite(frame.finishedAt) || frame.finishedAt < frame.at)
    return { ...entry, status: 'incomplete-render' };
  if (drainRequested && !(drain?.status === 'completed' && started && ended &&
      frame.at <= drain.startedAt && drain.startedAt <= drain.finishedAt && drain.finishedAt <= frame.finishedAt))
    return { ...entry, status: 'no-confirmed-target-drain' };
  if (!drainRequested && (started || ended || drain?.status === 'completed'))
    return { ...entry, status: 'unexpected-control-drain' };
  return { ...entry, status: 'matched-render', render: frame.render, scene: frame.scene, camera: frame.camera,
    body: frame.body, bearing: frame.bearing, radius: frame.radius,
    renderStartToEndMs: frame.finishedAt - frame.at,
    drain: drain ?? null,
    drainMs: drainRequested ? drain.finishedAt - drain.startedAt : null,
    drainEndToRenderEndMs: drainRequested ? frame.finishedAt - drain.finishedAt : null,
    pre: observation.pre, post: observation.post, elapsed: observation.elapsed };
}

// Share the exact serial CDP stimulus and held/released observation windows
// between the game and the unloaded-canvas reference.
export async function sendOrbitSwipe(cdp, point, width, wait, measureRoundTrips = false, hostSentAtMs) {
  const contact = (x, y) => [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
  const durations = measureRoundTrips ? {} : undefined;
  async function send(type, touchPoints) {
    const start = durations && performance.now();
    if (hostSentAtMs) hostSentAtMs[type] = start;
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    if (durations) durations[type] = performance.now() - start;
  }
  let pressed = false;
  try {
    await send('touchStart', contact(point.x, point.y));
    pressed = true;
    await send('touchMove', contact(point.x + width, point.y));
    // Hold through real renders so spring-return on release cannot hide a response.
    await wait(5);
  } finally {
    if (pressed) await send('touchEnd', []);
  }
  await wait(2);
  return durations;
}

export async function openTouchOrbit(context, page, firstExterior, measureRoundTrips = false, recordHostSends = false) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const readBarePath = () => page.evaluate(width => {
    const canvas = document.querySelector('canvas');
    for (const y of [100, 140, 80, 180]) for (const x of [280, 160, 400, 520]) {
      if ([0, .25, .5, .75, 1].every(f => document.elementFromPoint(x + width * f, y) === canvas)) return { x, y };
    }
    return null;
  }, dx);
  const point = await readBarePath();
  assert(point, 'No unobstructed touch path on game canvas');
  const controls = {}, captures = [], roads = {};
  const snapshot = () => ({ anchor: firstExterior ? 'first-interactive-exterior' : 'fatal-snapshot', point, dx, angleThresholdRadians: angleThreshold, roads, controls, captures });
  const wait = count => page.evaluate(n => window.audit.waitForRenders(n), count);
  const begin = label => page.evaluate(name => window.auditTouch.begin(name), label);
  const end = () => page.evaluate(() => window.auditTouch.end());
  async function swipe(label, cold = false) {
    let impact;
    if (cold) {
      impact = await page.evaluate(async ({ label, firstExterior }) => {
        window.auditTouch.begin(label);
        const ready = firstExterior ? window.auditTouch.waitForFirstExterior() : null;
        window.audit.mark('fatal-impact-destruction');
        const impactAt = performance.now();
        if (window.readRoadCrashReadiness) {
          performance.mark('orbit:road-crash:dispatch');
          window.auditRoadCrashBoundary?.('impact-dispatch-start');
        }
        window.audit.impact(true);
        window.auditRoadCrashBoundary?.('impact-dispatch-end');
        return { impactAt, readyFrame: ready ? await ready : null };
      }, { label, firstExterior });
    } else {
      const hit = await page.evaluate(({ x, y, dx }) => [0, .5, 1].every(f =>
        document.elementFromPoint(x + dx * f, y) === document.querySelector('canvas')), { ...point, dx });
      assert(hit, label + ' must use the same bare canvas path');
      await begin(label);
    }
    // Touch is the next command after the selected anchor.
    const hostSentAtMs = recordHostSends ? {} : undefined;
    const commandRoundTripMs = await sendOrbitSwipe(cdp, point, dx, wait, measureRoundTrips, hostSentAtMs);
    captures.push({ ...await end(), ...impact, commandRoundTripMs, hostSentAtMs });
  }
  async function rest(label) {
    await begin(label + '-no-input');
    await wait(4);
    controls[label] = await end();
  }
  return {
    cold: () => swipe(firstExterior ? 'touch-first-ready-exterior' : 'touch-first-impact', true),
    async wreck() {
      // Use the game's own recenter action before comparing a settled drag.
      await page.locator('.driving-camera-action').click();
      await wait(5);
      roads.wreck = await page.evaluate(() => window.audit.touchRoads());
      await rest('wreck');
      await swipe('touch-settled-wreck');
    },
    async healthy() {
      // The intervening legacy recovery drag uses and restores its own CDP session.
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      await page.evaluate(() => { window.audit.cadenceWreckPose(); window.audit.view('DEFAULT'); });
      await wait(6);
      roads.healthy = await page.evaluate(() => window.audit.touchRoads());
      await rest('healthy');
      await swipe('touch-healthy-exterior');
    },
    snapshot,
    report(wreckOnly = false) {
      assert(roads.wreck, 'The settled wreck must have a road inventory');
      for (const boundary of Object.values(roads)) assert(boundary.visual > 0 && boundary.fallback === 0,
        'Stationary comparison requires authored visual road meshes, with all fallback road meshes absent');
      if (wreckOnly) {
        assert.deepEqual(captures.map(trial => trial.label), [
          firstExterior ? 'touch-first-ready-exterior' : 'touch-first-impact', 'touch-settled-wreck',
        ], 'The alternate route challenge measures both wreck gestures');
      } else {
        for (const key of ['map', 'world', 'scene', 'visual']) assert.equal(roads.healthy[key], roads.wreck[key],
          'The two road controls must match on ' + key);
        const healthy = controls.healthy.frames.at(-1), wreck = controls.wreck.frames.at(-1);
        assert.equal(healthy.scene, wreck.scene, 'Living and wrecked views share a world');
        assert.equal(healthy.camera, wreck.camera, 'Living and wrecked views share a camera');
        assert(sameBody(healthy.body, wreck.body), 'Living and wrecked car share their pose');
      }
      const trials = captures.map(trial => {
        const wreck = trial.label !== 'touch-healthy-exterior';
        return summarizeOrbitTrial(trial, wreck ? controls.wreck : controls.healthy, point, wreck);
      });
      return { ...snapshot(), trials };
    },
    async close() { await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await cdp.detach(); },
  };
}
