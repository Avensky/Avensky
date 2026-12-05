// Playwright installs this only for the dedicated touch replay. All clocks are
// page performance.now() milliseconds. Scene completion is CPU-side only.
(() => {
  let readContext, trial, binding, exteriorWaiter, lastPointer;
  const limit = 256, labels = new Set();
  const eventTypes = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'];
  const now = () => performance.now();
  function mark(name) { return performance.mark(name).startTime; }
  function sample(context) {
    if (!context) return null;
    const { camera, controls, canvas, body, ...state } = context;
    const {x, y, z} = camera.position, q = camera.quaternion;
    // These production cameras are direct scene children. Local -Z is the
    // sight line; reading its quaternion avoids updating matrices in the probe.
    const bearing = Math.atan2(x - body[0], z - body[2]);
    const lookYaw = Math.atan2(-2 * (q.x * q.z + q.w * q.y), 2 * (q.x * q.x + q.y * q.y) - 1);
    return { ...state, body: [...body], camera: camera.uuid, x, y, z, bearing, lookYaw,
      radius: Math.hypot(x - body[0], z - body[2]),
      orbitEnabled: controls?.object === camera && controls.enabled === true };
  }
  function retain(key, value) {
    if (trial[key].length < limit) trial[key].push(value);
    else trial.dropped[key]++;
  }
  function changed(context, source) {
    if (!trial || !context) return;
    const at = now(), state = sample(context);
    const previous = binding?.last[source];
    if (previous && state.bearing === previous.bearing && state.lookYaw === previous.lookYaw &&
        state.mode === previous.mode && state.defeated === previous.defeated) return;
    if (binding) binding.last[source] = state;
    // The browser resets eventPhase to NONE once dispatch has ended, even if
    // a listener stopped propagation. Later animation-frame changes stay distinct.
    const dispatchMark = lastPointer?.event.eventPhase > 0 ? lastPointer.mark : null;
    retain('changes', { ...state, source, at, dispatchMark });
  }
  function unbind() {
    if (!binding) return;
    const { camera, controls, onChange, wrapped, own } = binding;
    controls?.removeEventListener('change', onChange);
    if (camera.updateMatrixWorld === wrapped) {
      if (own) Object.defineProperty(camera, 'updateMatrixWorld', own);
      else delete camera.updateMatrixWorld;
    }
    binding = undefined;
  }
  function observe(context) {
    if (!context || (binding?.camera === context.camera && binding.controls === context.controls)) return;
    unbind();
    const { camera, controls } = context;
    const original = camera.updateMatrixWorld, own = Object.getOwnPropertyDescriptor(camera, 'updateMatrixWorld');
    const record = source => {
      const current = readContext();
      if (current?.camera === camera) changed(current, source);
    };
    function wrapped() {
      const result = Reflect.apply(original, this, arguments);
      if (this === camera) record('camera-matrix');
      return result;
    }
    const onChange = () => record('orbit-change');
    camera.updateMatrixWorld = wrapped;
    controls?.addEventListener('change', onChange);
    binding = { camera, controls, onChange, wrapped, own, last: {} };
  }
  function pointer(event) {
    if (!trial || event.pointerType !== 'touch') return;
    if (trial.events.length >= limit) { trial.dropped.events++; return; }
    const name = `orbit:${trial.label}:${event.type}:${trial.events.length}`;
    const at = mark(name), context = readContext();
    lastPointer = { event, mark: name };
    observe(context);
    const reading = { ...sample(context), type: event.type, pointerType: event.pointerType, pointerId: event.pointerId,
      isPrimary: event.isPrimary, trusted: event.isTrusted, canvas: event.composedPath().includes(context?.canvas),
      x: event.clientX, y: event.clientY, stamp: event.timeStamp, at, mark: name };
    retain('events', reading);
    window.auditFrameGpu?.pointer(reading);
  }
  function isInteractiveExterior(frame) {
    return frame.visible && !frame.covered && !frame.loading && !frame.overlay && frame.connected &&
      frame.mode === 'DEFAULT' && frame.defeated && frame.orbitEnabled && frame.radius >= 3;
  }
  function exteriorAnchor({at, render, mark, camera, scene}) { return {at, render, mark, camera, scene}; }
  function settleExterior(frame) {
    if (!exteriorWaiter) return;
    const waiter = exteriorWaiter;
    exteriorWaiter = undefined;
    window.clearTimeout(waiter.timeout);
    if (frame) waiter.resolve(exteriorAnchor(frame));
    else waiter.reject(Error('No interactive recovery exterior was observed during the active touch trial'));
  }
  window.auditTouch = {
    bind(reader) { readContext = reader; },
    begin(label) {
      if (trial || labels.has(label) || typeof label !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(label)) throw Error('Expected a unique touch trial label');
      const context = readContext?.();
      if (!context) throw Error('Touch audit requires a mounted world');
      labels.add(label);
      window.auditFrameGpu?.begin(context.canvas);
      trial = { label, start: mark(`orbit:${label}:begin`), before: sample(context), events: [], changes: [], frames: [],
        dropped: { events: 0, changes: 0, frames: 0 } };
      observe(context);
      for (const type of eventTypes) window.addEventListener(type, pointer, { capture: true, passive: true });
      return trial.before;
    },
    waitForFirstExterior() {
      if (!trial || exteriorWaiter) throw Error('Expected one active touch trial with no pending exterior wait');
      const observed = trial.frames.find(isInteractiveExterior);
      if (observed) return Promise.resolve(exteriorAnchor(observed));
      return new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => settleExterior(), 120_000);
        exteriorWaiter = { resolve, reject, timeout };
      });
    },
    frame(covered, submittedCamera) {
      if (!trial) return;
      if (trial.frames.length >= limit) { trial.dropped.frames++; return; }
      const context = readContext(submittedCamera);
      const name = `orbit:${trial.label}:frame:${context.render}`;
      const at = mark(name);
      observe(context);
      const frame = { ...sample(context), covered, at, mark: name, finishedAt: null };
      retain('frames', frame);
      window.auditFrameGpu?.before(frame);
      if (exteriorWaiter && isInteractiveExterior(frame)) settleExterior(frame);
    },
    finish(render) {
      const frame = trial?.frames.at(-1);
      if (frame?.render === render) {
        frame.finishedAt = now();
        if (window.auditFramePipeline) performance.mark(frame.mark + ':return');
        window.auditFrameGpu?.after(frame);
      }
    },
    end() {
      if (!trial) throw Error('No touch trial is active');
      settleExterior();
      for (const type of eventTypes) window.removeEventListener(type, pointer, true);
      unbind();
      lastPointer = undefined;
      if (window.auditFrameGpu) trial.frameGpu = window.auditFrameGpu.end();
      trial.end = mark(`orbit:${trial.label}:end`);
      const result = trial;
      trial = undefined;
      return result;
    },
    dispose() { if (trial) this.end(); },
  };
})();
