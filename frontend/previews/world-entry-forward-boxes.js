// An independent, untimed proof. The regular game render selects the compact
// batch first. Repeat the same camera tick with the original draw and compare
// every channel before allowing another animation frame or socket delivery.
(() => {
  const frames = [], mirrors = [];
  let selected, wreck = 0, seated = 0, probeDraw;
  const mark = performance.mark.bind(performance);
  performance.mark = function (name, options) {
    const entry = mark(name, options);
    const match = /^orbit:(pre-respawn-wreck|confirmed-respawn):frame:(\d+)$/.exec(name);
    if (match) {
      const firstPerson = match[1] === "confirmed-respawn";
      const ordinal = firstPerson ? ++seated : ++wreck;
      if (firstPerson ? ordinal === 1 || ordinal === 3 : ordinal === 6 || ordinal === 15)
        selected = { stage: match[1], render: Number(match[2]), ordinal };
    }
    return entry;
  };

  function difference(a, b) {
    if (a.length !== b.length) throw Error("Forward-box samples have different dimensions");
    let changed = 0, nonBlack = 0, maxChannelDelta = 0;
    for (let pixel = 0; pixel < a.length; pixel += 4) {
      if (a[pixel] || a[pixel + 1] || a[pixel + 2]) nonBlack++;
      let different = false;
      for (let c = 0; c < 4; c++) {
        const delta = Math.abs(a[pixel + c] - b[pixel + c]);
        if (delta) { different = true; maxChannelDelta = Math.max(maxChannelDelta, delta); }
      }
      if (different) changed++;
    }
    return { pixels: a.length / 4, changed, nonBlack, maxChannelDelta };
  }

  function canonical(object) {
    return object.isInstancedMesh && object.instanceMatrix.count === 5295 &&
      object.geometry.type === "BoxGeometry" && object.name !== "forward-visible-boxes" &&
      object.name !== "audit-original-boxes";
  }

  // Preserve both inherited hooks and hooks installed directly on an object.
  function freeze(object, key, restore) {
    const own = Object.hasOwn(object, key), previous = object[key];
    object[key] = () => {};
    restore.push(() => { if (own) object[key] = previous; else delete object[key]; });
  }

  function fullMirrorReference(source, camera, restore) {
    // The existing rear camera temporarily selects 69 original slots. Compare
    // its pixels with all canonical transforms and colors in authored order.
    const mesh = new source.constructor(source.geometry, source.material, source.instanceMatrix.count);
    const originalVisible = source.visible, parent = source.parent, at = parent.children.indexOf(source);
    mesh.name = "audit-original-boxes";
    mesh.layers.mask = source.getObjectByName("rear-visible-boxes")?.layers.mask || source.layers.mask || camera.layers.mask;
    mesh.castShadow = source.castShadow; mesh.receiveShadow = source.receiveShadow;
    mesh.renderOrder = source.renderOrder; mesh.matrix.copy(source.matrix); mesh.matrixAutoUpdate = false;
    mesh.boundingSphere = source.boundingSphere?.clone() ?? null;
    mesh.instanceMatrix.array.set(source.instanceMatrix.array);
    mesh.instanceColor = source.instanceColor.clone();
    parent.add(mesh); parent.children.pop(); parent.children.splice(at, 0, mesh);
    source.visible = false;
    restore.push(() => { source.visible = originalVisible; mesh.removeFromParent(); mesh.dispose(); });
  }

  const observed = new Set();
  (window.__THREE_DEVTOOLS__ ??= new EventTarget()).addEventListener("observe", ({ detail: renderer }) => {
    if (!renderer?.isWebGLRenderer || observed.has(renderer)) return;
    observed.add(renderer);
    const gl = renderer.getContext(), render = renderer.render, direct = renderer.renderBufferDirect;
    const counts = () => ({ all: 0, boxes: [] });
    renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      if (probeDraw?.target === renderer.getRenderTarget()) {
        probeDraw.counts.all++;
        if (canonical(object) || ["forward-visible-boxes", "rear-visible-boxes", "audit-original-boxes"].includes(object.name))
          probeDraw.counts.boxes.push({ name: object.name, count: object.count });
      }
      return direct.call(this, camera, scene, geometry, material, object, group);
    };

    function read(target) {
      if (target) {
        // The production center mirror is RGBA HalfFloatType (1016).
        if (target.texture.type !== 1016) throw Error("Unexpected center mirror pixel format");
        const data = new Uint16Array(target.width * target.height * 4);
        renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, data);
        return data;
      }
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, data = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    }

    function compare(scene, camera, target, record, originalDraws) {
      let source;
      scene.traverse(object => { if (canonical(object)) source = object; });
      const proxy = scene.getObjectByName("forward-visible-boxes");
      if (!source || !proxy) throw Error("The real Harbor source batch and active forward-box proxy are required");
      const restore = [], stock = [];
      function sample() {
        const draws = counts();
        probeDraw = { target, counts: draws };
        try { render.call(renderer, scene, camera); return { draws, data: read(target) }; }
        finally { probeDraw = undefined; }
      }
      try {
        freeze(scene, "onBeforeRender", restore); freeze(scene, "onAfterRender", restore);
        if (!target) scene.traverse(object => {
          if (object.name === "driver-rear-view-mirror") freeze(object, "onBeforeRender", restore);
        });
        // The untouched nested mirror draw already occurred inside its proper
        // camera/owner mask. Main samples hold that real mirror texture fixed.
        const actual = target ? { draws: originalDraws, data: read(target) } : sample();
        if (target) fullMirrorReference(source, camera, stock);
        else {
          const visible = proxy.visible;
          proxy.visible = false;
          stock.push(() => { proxy.visible = visible; });
        }
        const baseline = sample();
        while (stock.length) stock.pop()();
        const repeat = sample();
        Object.assign(record, { actual: actual.draws, baseline: baseline.draws,
          againstOriginal: difference(actual.data, baseline.data), repeat: difference(actual.data, repeat.data),
          glError: gl.getError() });
      } finally {
        while (stock.length) stock.pop()();
        while (restore.length) restore.pop()();
      }
    }

    let depth = 0;
    renderer.render = function (scene, camera) {
      const target = renderer.getRenderTarget();
      const mirror = !probeDraw && selected?.stage === "confirmed-respawn" && target?.width === 256 && target.height === 80 &&
        !mirrors.some(record => record.render === selected.render);
      depth++;
      const originalDraws = mirror ? counts() : null;
      if (mirror) probeDraw = { target, counts: originalDraws };
      try {
        const result = render.call(this, scene, camera);
        if (mirror) {
          probeDraw = undefined;
          const record = { ...selected };
          mirrors.push(record); compare(scene, camera, target, record, originalDraws);
        }
        if (depth === 1 && !probeDraw && !target && selected && scene.getObjectByName("occupied-gameplay-drivers")) {
          const record = selected; selected = undefined;
          frames.push(record); compare(scene, camera, null, record, null);
        }
        return result;
      } finally { if (mirror) probeDraw = undefined; depth--; }
    };
  });
  window.auditForwardBoxPixels = () => ({ renderers: observed.size, frames, mirrors });
})();
