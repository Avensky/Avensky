// One elapsed query per uninterrupted pass segment. Three's center mirror
// renders recursively, so end the outer query before starting the mirror.
(() => {
  const observed = [], renderers = new Set(), samples = [], failures = [];
  let current, restored = 0, wreck = 0, confirmed = false;
  const mark = performance.mark.bind(performance);
  performance.mark = function(name, options) {
    const result = mark(name, options);
    if (name === 'orbit:confirmed-respawn:snapshot') confirmed = true;
    const match = /^orbit:(confirmed-respawn|pre-respawn-wreck):frame:(\d+)$/.exec(name);
    if (match) {
      const ordinal = match[1] === 'confirmed-respawn' ? ++restored : ++wreck;
      if (current) current.frame = { stage: match[1], render: Number(match[2]), ordinal };
    }
    return result;
  };

  (window.__THREE_DEVTOOLS__ ??= new EventTarget()).addEventListener('observe', ({ detail: renderer }) => {
    if (!renderer?.isWebGLRenderer || renderers.has(renderer)) return;
    renderers.add(renderer);
    const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) { failures.push('GPU timer query unsupported'); return; }
    gl.getParameter(ext.GPU_DISJOINT_EXT);
    const render = renderer.render, direct = renderer.renderBufferDirect;
    let segment, depth = 0;
    const begin = (label, target) => {
      const query = gl.createQuery();
      if (!query) throw Error('Unable to create elapsed query');
      const row = { label, width: target?.width ?? gl.drawingBufferWidth, height: target?.height ?? gl.drawingBufferHeight, draws: 0 };
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      segment = { gl, ext, query, row };
      samples.push(segment); current.segments.push(row);
    };
    const end = () => {
      if (!segment) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      segment = null;
    };
    renderer.renderBufferDirect = function() {
      if (segment) segment.row.draws++;
      return direct.apply(this, arguments);
    };
    renderer.render = function(scene, camera) {
      const target = this.getRenderTarget();
      if (depth && current) {
        const outer = segment.row.label, outerTarget = { width: segment.row.width, height: segment.row.height };
        end();
        const isMirror = target?.width === 256 && target.height === 80 && camera.name === 'driver-rear-exterior-camera';
        begin(isMirror ? 'centerMirror' : 'otherNested', target);
        depth++;
        try { return render.apply(this, arguments); }
        finally { depth--; end(); begin(outer, outerTarget); }
      }
      const wanted = confirmed ? restored < 3 : [1, 7].includes(wreck);
      if (target || depth || !wanted || !scene?.getObjectByName('occupied-gameplay-drivers'))
        return render.apply(this, arguments);
      if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
        failures.push('Conflicting active elapsed query'); return render.apply(this, arguments);
      }
      const row = { frame: null, segments: [] };
      current = row; depth++; begin('primary', null);
      try { return render.apply(this, arguments); }
      finally { end(); depth--; current = null; observed.push(row); }
    };
  });
  window.harborGpuPasses = async () => {
    const pending = new Set(samples), deadline = performance.now() + 20000;
    while (pending.size && performance.now() < deadline) {
      for (const sample of pending) {
        const { gl, ext, query, row } = sample;
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) failures.push('GPU timer became disjoint');
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) continue;
        row.gpuMs = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(query); pending.delete(sample);
      }
      if (pending.size) await new Promise(r => setTimeout(r, 25));
    }
    return { renderers: renderers.size, failures, pending: pending.size, frames: observed };
  };
})();
