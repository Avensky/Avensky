// Installed only by the Harbor frame-limit audit, before the game document runs.
(() => {
  const maxFenceAgeMs = 1000, maxSamples = 2400;
  const counters = { eligible: 0, protected: 0, forcedTransitions: 0, issued: 0, polls: 0,
    signaled: 0, timeouts: 0, superseded: 0, failOpen: 0, clockTimeout: 0 };
  const samples = [], failures = [];
  let mode, readState, readRender, binding, previous, attempts = 0, skipped = 0, submitted = 0, droppedSamples = 0;
  function discardTail(owner) {
    if (!owner.tail) return;
    const { sync } = owner.tail;
    owner.tail = null;
    owner.gl.deleteSync(sync);
  }
  function failOpen(owner, reason) {
    if (!owner.disabled) {
      owner.disabled = true;
      counters.failOpen++;
      failures.push({ at: performance.now(), reason });
    }
    discardTail(owner);
  }
  function release() {
    if (!binding) return;
    binding.active = false;
    discardTail(binding);
    if (binding.renderer.render === binding.wrapper) binding.renderer.render = binding.original;
    binding = previous = undefined;
  }
  function record(row) {
    if (samples.length === maxSamples) { samples.shift(); droppedSamples++; }
    samples.push(row);
  }
  function pending(owner, row) {
    if (!owner.tail || owner.disabled) return false;
    const gl = owner.gl;
    row.fenceAgeMs = row.at - owner.tail.issuedAt;
    counters.polls++;
    const start = performance.now();
    const status = gl.clientWaitSync(owner.tail.sync, 0, 0);
    row.pollMs = performance.now() - start;
    if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
      counters.signaled++;
      discardTail(owner);
    } else if (status === gl.TIMEOUT_EXPIRED) {
      counters.timeouts++;
      if (row.fenceAgeMs < maxFenceAgeMs) return true;
      counters.clockTimeout++;
      failOpen(owner, 'fence-age-limit');
    } else failOpen(owner, 'fence-wait-failed');
    return false;
  }
  function fence(owner) {
    const gl = owner.gl;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) { failOpen(owner, 'no-fence'); return; }
    owner.tail = { sync, issuedAt: performance.now() };
    counters.issued++;
    gl.flush();
  }
  window.auditFrameLimit = {
    configure(arm, sample, currentRender) {
      if (mode || !['plain', 'observe', 'limit'].includes(arm)) throw Error('Invalid frame-limit audit mode');
      mode = arm; readState = sample; readRender = currentRender;
    },
    bind(renderer, scene) {
      if (binding?.renderer === renderer) { binding.scene = scene; return; }
      release();
      // Binding happens inside the first recognized world scene submission.
      // Every following default-target main call passes through this wrapper.
      const owner = { renderer, scene, original: renderer.render, active: true, tail: null, disabled: false };
      if (mode !== 'plain') {
        owner.gl = renderer.getContext();
        if (!owner.gl || typeof owner.gl.fenceSync !== 'function' ||
            typeof owner.gl.clientWaitSync !== 'function' || typeof owner.gl.deleteSync !== 'function')
          failOpen(owner, 'no-webgl2-sync');
      }
      function wrapped(sceneToDraw, camera) {
        if (!owner.active || sceneToDraw !== owner.scene || renderer.getRenderTarget() !== null)
          return owner.original.apply(this, arguments);
        const row = { ...readState(camera), at: performance.now(), submitted: false, render: readRender() };
        attempts++;
        const protect = row.eligible && (!previous?.eligible || previous.mode !== row.mode ||
          previous.camera !== row.camera || previous.scene !== row.scene || previous.defeated !== row.defeated);
        previous = row;
        if (row.eligible) counters.eligible++;
        if (protect) counters.protected++;
        if (!row.eligible) discardTail(owner);
        let waiting = false;
        if (row.eligible && mode !== 'plain' && !owner.disabled) {
          try {
            if (owner.gl.isContextLost()) failOpen(owner, 'context-lost');
            else waiting = pending(owner, row);
          } catch { failOpen(owner, 'fence-poll-error'); }
        }
        if (waiting && !protect && mode === 'limit') {
          skipped++; row.reason = 'pending'; record(row); return;
        }
        if (waiting) {
          if (protect) counters.forcedTransitions++;
          counters.superseded++; discardTail(owner);
        }
        row.reason = !row.eligible ? 'outside-scope' : owner.disabled ? 'fail-open' :
          protect ? 'transition' : waiting ? 'observed-pending' : 'ready';
        // Scene.onBeforeRender / onAfterRender and the native trace marks are
        // both inside the original call. Fences stay outside those boundaries.
        const result = owner.original.apply(this, arguments);
        row.submitted = true; row.render = readRender(); row.completedAt = performance.now();
        submitted++; record(row);
        if (row.eligible && mode !== 'plain' && !owner.disabled) {
          try { fence(owner); } catch { failOpen(owner, 'fence-submit-error'); }
        }
        return result;
      }
      owner.wrapper = wrapped; binding = owner;
      renderer.render = wrapped;
    },
    snapshot() {
      return { mode, maxFenceAgeMs, attempts, submitted, skipped, pending: binding?.tail ? 1 : 0,
        counters: { ...counters }, failures: [...failures], droppedSamples, samples: [...samples] };
    },
    dispose: release,
  };
})();
