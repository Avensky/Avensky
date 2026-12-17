// Installed only in the dedicated frame-delivery audit. Fences order work on this
// WebGL context. Their page-clock observations can follow actual completion.
(() => {
  let gl, ext, query, target, down, armed, pre, post, timer;
  const now = () => performance.now();
  function issueFence() {
    const issuedAt = now();
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    return { sync, record: { issuedAt, lastTimeoutAt: null, observedAt: null, polls: 0,
      status: sync ? 'pending' : 'unavailable' } };
  }
  function observeFence(fence) {
    if (fence?.record.status !== 'pending') return;
    const { sync, record } = fence;
    const at = now(), result = gl.clientWaitSync(sync, 0, 0);
    record.polls++;
    if (result === gl.TIMEOUT_EXPIRED) record.lastTimeoutAt = at;
    else if (result === gl.ALREADY_SIGNALED || result === gl.CONDITION_SATISFIED) {
      record.status = 'signaled';
      record.observedAt = now();
    } else record.status = 'wait-failed';
  }
  function poll() {
    timer = undefined;
    if (gl.isContextLost()) {
      target.status = 'context-lost';
      for (const row of [pre?.record, post?.record, target.elapsed]) {
        if (row?.status === 'pending') row.status = 'context-lost';
      }
      return;
    }
    observeFence(pre);
    observeFence(post);
    const elapsed = target.elapsed;
    if (elapsed.status === 'pending') {
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) elapsed.status = 'disjoint';
      else if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) elapsed.status = 'disjoint';
        else if (Number.isFinite(ns) && ns >= 0) {
          elapsed.status = 'available';
          elapsed.milliseconds = ns / 1e6;
        } else elapsed.status = 'invalid-result';
      }
    }
    if ([pre?.record, post?.record, elapsed].some(row => row?.status === 'pending')) {
      // One poll per timer turn. Trial teardown bounds the observation window.
      timer = window.setTimeout(poll, 16);
    }
  }
  function drainEarlierCommands() {
    const result = { status: 'completed', method: 'finish', startedAt: now() };
    gl.finish();
    result.finishReturnedAt = now();
    observeFence(pre);
    result.afterFinishFenceStatus = pre.record.status;
    // Same-task WebGL sync reports may stay pending. Issue a synchronous
    // readback only on the verified default read surface and pack layout.
    if (pre.record.status !== 'signaled') {
      if (gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) !== null || gl.getParameter(gl.READ_BUFFER) !== gl.BACK ||
          gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) !== null || gl.getParameter(gl.PACK_SKIP_PIXELS) !== 0 ||
          gl.getParameter(gl.PACK_SKIP_ROWS) !== 0 || !gl.drawingBufferWidth || !gl.drawingBufferHeight) {
        result.status = 'incompatible-read-surface';
      } else {
        result.method = 'finish-and-read-pixel';
        const pixel = new Uint8Array(4).fill(173);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (pixel.every(byte => byte === 173)) result.status = 'readback-unconfirmed';
        observeFence(pre);
      }
    }
    result.preFenceStatus = pre.record.status;
    result.finishedAt = now();
    return result;
  }
  window.auditFrameGpu = {
    begin(canvas) {
      gl = canvas.getContext('webgl2');
      ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
      query = ext && gl.createQuery();
      if (query) gl.getParameter(ext.GPU_DISJOINT_EXT); // clear earlier disjoints before this trial
      target = { status: 'no-matching-move', frameMark: null, pre: null, post: null,
        elapsed: { status: query ? 'not-started' : ext ? 'query-unavailable' : 'unsupported', milliseconds: null } };
    },
    pointer(event) {
      if (!event.trusted || !event.canvas || !event.isPrimary) return;
      if (!down && event.type === 'pointerdown') down = event;
      if (event.type === 'pointermove' && down && event.pointerId === down.pointerId && event.x > down.x) armed = true;
    },
    before(frame) {
      if (!armed || target.frameMark) return;
      target.frameMark = frame.mark;
      if (!gl || gl.isContextLost()) { target.status = 'context-unavailable'; return; }
      target.status = 'started';
      pre = issueFence();
      target.pre = pre.record;
      if (window.auditFrameBacklogDrain === true) target.drain = drainEarlierCommands();
      if (query) {
        if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) target.elapsed.status = 'query-in-use';
        else {
          gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
          target.elapsed.status = 'active';
        }
      }
      target.bracketReadyAt = now();
    },
    after(frame) {
      if (target.frameMark !== frame.mark || target.status !== 'started') return;
      if (target.elapsed.status === 'active') {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        target.elapsed.status = 'pending';
      }
      post = issueFence();
      target.post = post.record;
      target.status = 'bracketed';
      timer = window.setTimeout(poll, 0);
    },
    end() {
      if (timer !== undefined) window.clearTimeout(timer);
      if (target.elapsed.status === 'active') {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        target.elapsed.status = 'missing-render-end';
      }
      for (const fence of [pre, post]) {
        if (fence?.record.status === 'pending') fence.record.status = 'unobserved';
        if (fence?.sync) gl.deleteSync(fence.sync);
      }
      if (target.elapsed.status === 'pending') target.elapsed.status = 'unobserved';
      if (query) gl.deleteQuery(query);
      down = armed = pre = post = gl = ext = query = timer = undefined;
      return target;
    },
  };
})();
