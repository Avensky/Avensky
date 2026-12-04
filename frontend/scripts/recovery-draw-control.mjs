// Serialized by Playwright into the native-trace diagnostic page only. Each
// call is forwarded with its original receiver and arguments, except during
// the explicitly marked draw-suppression window. No timers or extra GL draws.
export function installDrawControl(host = window) {
  if (host.auditDrawControl) throw Error('Native draw control already installed');
  const gl = host.document.querySelector('canvas').getContext('webgl2');
  const draw = ['drawArrays', 'drawElements', 'drawRangeElements', 'drawArraysInstanced', 'drawElementsInstanced'];
  const clear = ['clear', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi'];
  const multiDraw = ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL'];
  const extension = gl.getSupportedExtensions().includes('WEBGL_multi_draw') ? gl.getExtension('WEBGL_multi_draw') : null;
  const restores = [], labels = [];
  let suppress = false, counts = null;

  function wrap(target, name, prefix, geometry) {
    const original = target[name], own = Object.getOwnPropertyDescriptor(target, name);
    if (typeof original !== 'function') throw Error('Native method missing: ' + prefix + name);
    const label = prefix + name;
    function wrapped() {
      const record = counts?.[label];
      if (record) record.attempted++;
      if (geometry && suppress) {
        if (record) record.suppressed++;
        return;
      }
      if (record) record.delivered++;
      return Reflect.apply(original, this, arguments);
    }
    // Shadow a host-prototype method on this context/extension instance.
    // Restore an existing own data property with its exact original flags.
    Object.defineProperty(target, name, own ? { ...own, value: wrapped } :
      { configurable: true, enumerable: false, writable: true, value: wrapped });
    labels.push({ name: label, geometry });
    restores.push(() => {
      if (own) Object.defineProperty(target, name, own);
      else delete target[name];
    });
  }
  function restore() {
    suppress = false;
    while (restores.length) restores.pop()();
  }
  try {
    for (const name of draw) wrap(gl, name, '', true);
    for (const name of clear) wrap(gl, name, '', false);
    if (extension) for (const name of multiDraw) wrap(extension, name, 'WEBGL_multi_draw.', true);
    host.auditDrawControl = {
      setSuppression(value) {
        if (counts || typeof value !== 'boolean') throw Error('Switch draw submission only between windows');
        suppress = value;
      },
      start() {
        if (counts) throw Error('A draw measurement is already active');
        counts = Object.fromEntries(labels.map(({ name, geometry }) => [name, { geometry, attempted: 0, delivered: 0, suppressed: 0 }]));
      },
      end() {
        if (!counts) throw Error('No draw measurement is active');
        const result = { suppress, multiDrawAvailable: Boolean(extension), calls: counts,
          scope: 'Counts calls, including each multi-draw call as one invocation. Only geometry entry points are suppressed. Clears, buffer transfers, framebuffer blits, synchronization, compositor and driver work can continue.' };
        counts = null;
        return result;
      },
      dispose() {
        counts = null;
        restore();
        delete host.auditDrawControl;
      },
    };
  } catch (error) { restore(); throw error; }
}
