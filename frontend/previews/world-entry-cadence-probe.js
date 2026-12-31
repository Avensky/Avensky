// Installed before application modules only by the dedicated world-entry audit.
// All endpoints are performance.now() on the main thread. RAF's supplied stamp
// is recorded separately, since several callbacks can share one browser stamp.
(() => {
  const nativeRaf = window.requestAnimationFrame;
  const names = new WeakMap();
  const rafs = [], loops = [], renders = [], work = [], longAnimationFrames = [], visibility = [];
  const limits = { rafs: 8000, loops: 2400, renders: 2400, work: 8000, longAnimationFrames: 600, visibility: 100 };
  const dropped = Object.fromEntries(Object.keys(limits).map(key => [key, 0]));
  function retain(key, entries, entry) {
    if (entries.length === limits[key]) { entries.shift(); dropped[key]++; }
    entries.push(entry);
  }
  let nextCallback = 0, nextRaf = 0, nextLoop = 0;
  let activeRaf = null, loop = null, rendering = null, disposed = false;
  let phase = () => "world-loading";
  function idFor(fn) {
    if (!names.has(fn)) names.set(fn, ++nextCallback);
    return names.get(fn);
  }
  function request(callback) {
    if (typeof callback !== "function") return Reflect.apply(nativeRaf, this, arguments);
    const requestedAt = performance.now(), id = ++nextRaf, callbackId = idFor(callback);
    // Keep the native handle and native cancelAnimationFrame. A canceled
    // registration produces no executed record and no substitute scheduling.
    return Reflect.apply(nativeRaf, this, [function (stamp) {
      if (disposed) return Reflect.apply(callback, this, arguments);
      const previous = activeRaf;
      const entry = { id, callback: callbackId, requestedAt, stamp, phase: phase(), at: performance.now() };
      activeRaf = entry;
      try { return Reflect.apply(callback, this, arguments); }
      finally {
        // A subscriber can throw before R3F reaches its global after effects.
        if (loop?.raf === entry.id) closeLoop(true);
        entry.end = performance.now();
        activeRaf = previous;
        retain("rafs", rafs, entry);
      }
    }]);
  }
  window.requestAnimationFrame = request;

  // Covers the whole renderer.render call. Its scene callbacks exclude some
  // Three bookkeeping at both ends. Nested rear-view/shadow work remains in
  // the parent interval. The fixture supplies the owning main render number.
  let rendererBinding;
  function unbindRenderer() {
    if (rendererBinding && rendererBinding.renderer.render === rendererBinding.wrapped)
      rendererBinding.renderer.render = rendererBinding.original;
    rendererBinding = undefined;
  }
  function bindRenderer(state) {
    if (rendererBinding?.renderer === state.gl && rendererBinding.scene === state.scene) return;
    unbindRenderer();
    const renderer = state.gl, scene = state.scene, original = renderer.render;
    function wrapped(input) {
      if (!loop || rendering || input !== scene || renderer.getRenderTarget() !== null)
        return Reflect.apply(original, this, arguments);
      const entry = { render: null, raf: activeRaf?.id ?? null, loop: loop.id, phase: phase(), at: performance.now() };
      rendering = entry;
      try { return Reflect.apply(original, this, arguments); }
      finally {
        entry.end = performance.now();
        rendering = null;
        if (entry.render !== null) retain("renders", renders, entry);
      }
    }
    renderer.render = wrapped;
    rendererBinding = { renderer, scene, original, wrapped };
  }

  // A React update can replace ref.current. Wrap only the currently selected
  // function for this loop and restore it only if React still owns that same
  // wrapper. The callback receiver, result and arguments pass through intact.
  const subscriberWrappers = new WeakMap();
  const installed = [];
  function restoreSubscribers() {
    for (const { ref, original, wrapped } of installed) if (ref.current === wrapped) ref.current = original;
    installed.length = 0;
  }
  function coverSubscribers(state) {
    for (const { ref, priority } of state.internal.subscribers) {
      const original = ref.current;
      if (typeof original !== "function") continue;
      let binding = subscriberWrappers.get(ref);
      if (binding?.original !== original || binding.priority !== priority) {
        const id = idFor(original);
        function wrapped() {
          const owner = loop;
          if (!owner) return Reflect.apply(original, this, arguments);
          const at = performance.now();
          try { return Reflect.apply(original, this, arguments); }
          finally {
            const ms = performance.now() - at;
            owner.subscriberCalls++;
            owner.subscriberMs += ms;
            if (!owner.slowestSubscriber || ms > owner.slowestSubscriber.ms)
              owner.slowestSubscriber = { id, priority, ms };
          }
        }
        binding = { ref, original, priority, wrapped };
        subscriberWrappers.set(ref, binding);
      }
      ref.current = binding.wrapped;
      installed.push(binding);
    }
  }
  function closeLoop(interrupted = false) {
    if (!loop) return;
    loop.end = performance.now();
    if (interrupted) loop.interrupted = true;
    restoreSubscribers();
    retain("loops", loops, loop);
    loop = null;
  }
  const supportsLongFrames = window.PerformanceObserver?.supportedEntryTypes?.includes("long-animation-frame") === true;
  function collectLongFrames(entries) {
    for (const e of entries) {
      // Do not collect script URLs, function text, DOM nodes or user data.
      const scripts = [...e.scripts ?? []];
      retain("longAnimationFrames", longAnimationFrames, {
        at: e.startTime, end: e.startTime + e.duration, duration: e.duration, blockingDuration: e.blockingDuration,
        renderStart: e.renderStart, styleAndLayoutStart: e.styleAndLayoutStart, scriptCount: scripts.length,
        scripts: scripts.sort((a, b) => b.duration - a.duration).slice(0, 8).map(s => ({
          at: s.startTime, duration: s.duration, executionStart: s.executionStart, invokerType: s.invokerType,
          forcedStyleAndLayoutDuration: s.forcedStyleAndLayoutDuration, pauseDuration: s.pauseDuration,
        })),
      });
    }
  }
  const longFrames = supportsLongFrames ? new PerformanceObserver(list => collectLongFrames(list.getEntries())) : null;
  longFrames?.observe({ type: "long-animation-frame", buffered: true });
  function onVisibility() { retain("visibility", visibility, { at: performance.now(), state: document.visibilityState }); }
  onVisibility();
  document.addEventListener("visibilitychange", onVisibility);
  window.auditCadence = {
    bind(readPhase) { phase = readPhase; },
    beginLoop(stamp, state) {
      if (loop) closeLoop(true);
      loop = { id: ++nextLoop, raf: activeRaf?.id ?? null, stamp, phase: phase(), at: performance.now(),
        frameloop: state?.frameloop ?? null, subscribers: state?.internal.subscribers.length ?? null,
        subscriberCalls: 0, subscriberMs: 0, slowestSubscriber: null };
      if (state) { bindRenderer(state); coverSubscribers(state); }
    },
    endLoop: closeLoop,
    scene(render) { if (rendering) { rendering.render = render; rendering.sceneAt = performance.now(); } },
    finish(at, end) { if (rendering) { rendering.finishAt = at; rendering.finishEnd = end; } },
    sceneEnd() { if (rendering) rendering.sceneEnd = performance.now(); },
    timed(kind, fn) {
      return function () {
        if (disposed) return Reflect.apply(fn, this, arguments);
        const entry = { kind, phase: phase(), raf: activeRaf?.id ?? null, at: performance.now() };
        try { return Reflect.apply(fn, this, arguments); }
        finally { entry.end = performance.now(); retain("work", work, entry); }
      };
    },
    snapshot() {
      if (longFrames) collectLongFrames(longFrames.takeRecords());
      return { version: 1, timeOrigin: performance.timeOrigin, supportsLongFrames, limits, dropped,
        rafs, loops, renders, work, longAnimationFrames, visibility };
    },
    dispose() {
      disposed = true;
      closeLoop(true);
      unbindRenderer();
      longFrames?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (window.requestAnimationFrame === request) window.requestAnimationFrame = nativeRaf;
    },
  };
})();
