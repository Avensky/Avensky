import assert from 'node:assert/strict';

// Install before Three creates its renderer. Count the GL draws actually
// issued for the overlay and physical blade meshes, grouped by render target.
export function observeWindshieldDraws() {
  const tools = window.__THREE_DEVTOOLS__ ??= new EventTarget();
  const counts = window.windshieldDraws = { main: 0, offscreen: 0, blades: { left: 0, right: 0 }, firstCanvas: null };
  tools.addEventListener('observe', ({ detail: renderer }) => {
    if (!renderer?.isWebGLRenderer) return;
    let owner = null;
    const direct = renderer.renderBufferDirect, gl = renderer.getContext();
    renderer.renderBufferDirect = function(camera, scene, geometry, material, object, group) {
      const previous = owner;
      owner = null;
      if (object?.name === 'driver-windshield') owner = { surface: true, material };
      else if (object?.parent?.name === 'brz-wiper-left-pivot') owner = { blade: 'left' };
      else if (object?.parent?.name === 'brz-wiper-right-pivot') owner = { blade: 'right' };
      try { return direct.call(this, camera, scene, geometry, material, object, group); }
      finally { owner = previous; }
    };
    for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const fn = gl[method];
      gl[method] = function(...args) {
        const result = fn.apply(this, args);
        if (owner?.surface) {
          if (renderer.getRenderTarget() === null) {
            counts.main++;
            counts.firstCanvas ??= { water: owner.material.uniforms.water.value, drawBlades: owner.material.uniforms.drawBlades.value };
          } else counts.offscreen++;
        } else if (owner?.blade && renderer.getRenderTarget() === null) counts.blades[owner.blade]++;
        return result;
      };
    }
  });
}

export async function captureWindshield(page) {
  return page.evaluate(async () => {
    const audit = window.audit, counts = window.windshieldDraws;
    await audit.dpr(.5);
    const renderer = audit.renderer, gl = renderer.getContext(), { camera, scene } = audit.store.getState();
    const surface = scene.getObjectByName('driver-windshield');
    const pivots = ['left', 'right'].map(side => scene.getObjectByName('brz-wiper-' + side + '-pivot'));
    if (!surface || pivots.some(pivot => !pivot)) throw Error('The complete BRZ glass and two production pivots are required.');
    const counters = () => [counts.main, counts.offscreen, counts.blades.left, counts.blades.right];
    async function sample(seconds, wash = false) {
      const before = counters();
      await audit.windshieldStep(seconds, wash);
      const [main, offscreen, left, right] = counters().map((n,i) => n - before[i]);
      const uniforms = surface.material.uniforms;
      return { main, offscreen, physicalDraws: [left, right], visible: surface.visible,
        water: uniforms.water.value, sweep: audit.state().windshield.sweep,
        drawBlades: uniforms.drawBlades.value, physicalWipers: uniforms.physicalWipers.value,
        pivotRadians: pivots.map(p => 2 * Math.acos(Math.min(1, Math.abs(p.quaternion.w)))) };
    }
    function raster() {
      const previous = surface.visible;
      function frame(visible) {
        surface.visible = visible;
        const before = counts.main;
        renderer.render(scene, camera);
        const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return { pixels, draws: counts.main - before };
      }
      try {
        const off = frame(false), on = frame(true), again = frame(false);
        let changedPixels = 0, repeatChangedPixels = 0, maxChannelDifference = 0;
        const colors = new Set();
        for (let i = 0; i < on.pixels.length; i += 4) {
          let difference = 0, repeat = 0;
          for (let k = 0; k < 4; k++) {
            difference = Math.max(difference, Math.abs(off.pixels[i+k] - on.pixels[i+k]));
            repeat = Math.max(repeat, Math.abs(off.pixels[i+k] - again.pixels[i+k]));
          }
          if (difference) changedPixels++;
          if (repeat) repeatChangedPixels++;
          maxChannelDifference = Math.max(maxChannelDifference, difference);
          colors.add(off.pixels[i] * 65536 + off.pixels[i+1] * 256 + off.pixels[i+2]);
        }
        return { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight,
          drawsOffOnOff: [off.draws, on.draws, again.draws], changedPixels, repeatChangedPixels, maxChannelDifference,
          backgroundColors: colors.size, glError: gl.getError() };
      } finally { surface.visible = previous; }
    }
    const evidence = { renderer: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      warmup: { mainDrawsBeforeChecks: counts.main, firstCanvas: counts.firstCanvas } };
    audit.wipers(0);
    evidence.parked = await sample(.1);
    // The scene, camera, time, mesh, shader and GL context are frozen for each
    // A/B/A. For dry glass the forced-on draw reproduces the old shader work.
    audit.wipers(3); evidence.drySweep = await sample(.2);
    audit.wipers(0); evidence.washer = await sample(.2, true);
    evidence.wetPixels = raster();
    for (let i = 0; i < 4; i++) await sample(.9);
    evidence.dried = await sample(.1);
    // The wet pass installed the BRZ's authored geometry and transforms. They
    // remain fixed for the old-draw comparison after the washer dries.
    evidence.vertices = surface.geometry.attributes.position.count;
    evidence.dryPixels = raster();
    await audit.withProceduralBlades(async () => {
      audit.wipers(3);
      evidence.procedural = await sample(.2);
      evidence.proceduralPixels = raster();
    });
    audit.wipers(0);
    evidence.restoredPhysical = await sample(.1);
    return evidence;
  });
}

export function verifyWindshield(e) {
  assert(e.warmup.mainDrawsBeforeChecks > 0 && e.warmup.firstCanvas?.water === 0, 'the real canvas compiled and drew the dry overlay');
  assert(e.vertices > 4, 'actual authored glass geometry');
  for (const sample of [e.parked, e.drySweep, e.dried, e.restoredPhysical]) {
    assert.equal(sample.water, 0);
    assert.equal(sample.main, 0, 'dry physical overlay sent no draw');
    assert.equal(sample.visible, false);
    assert(sample.physicalDraws.every(n => n > 0), 'both physical blade meshes still drew');
  }
  assert(e.drySweep.sweep > .1 && e.drySweep.pivotRadians.every(n => n > .1), 'both physical blade pivots moved on a dry sweep');
  assert(e.washer.main > 0 && e.washer.water > .2 && e.washer.drawBlades === 0 && e.washer.physicalWipers === 1,
    'washer on clear glass restored the authored overlay');
  assert(e.procedural.main > 0 && e.procedural.water === 0 && e.procedural.drawBlades === 1 && e.procedural.physicalWipers === 0,
    'the shader still draws dry fallback blades');
  for (const r of [e.dryPixels, e.wetPixels, e.proceduralPixels]) {
    assert.deepEqual([r.width, r.height], [422, 195]);
    assert(r.backgroundColors > 256 && r.glError === 0);
    assert(r.drawsOffOnOff[0] === 0 && r.drawsOffOnOff[1] > 0 && r.drawsOffOnOff[2] === 0);
    assert.equal(r.repeatChangedPixels, 0, 'frozen framebuffer must be repeatable');
  }
  assert.equal(e.dryPixels.changedPixels, 0, 'forced legacy dry layer and skipped layer have identical RGBA');
  assert(e.wetPixels.changedPixels > 0 && e.proceduralPixels.changedPixels > 0, 'water and procedural blades contribute visible pixels');
}
