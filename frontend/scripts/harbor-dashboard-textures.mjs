import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hooks = [
  ['standby', /[\w$]+\.initTexture\(standby\);/g, 'globalThis.auditDashboardStandby?.(standby,kind,defeated,waitingFrames);'],
  ['pods', 'pod.drawing = drawing;', 'globalThis.auditDashboardPaint?.(pod.context.canvas,pod.kind,drawing);'],
  ['cluster', /previous = key;(\s*)if \(!backing \|\| scales !== previousScales\)/g,
    'globalThis.auditDashboardPaint?.(canvas,"cluster",key);'],
  ['console', /previous = key;(\s*)context.fillStyle = ["']#080f15["'];/g,
    'globalThis.auditDashboardPaint?.(canvas,"console",key);'],
];

export function dashboardModules() {
  const changed = new Map(), occurrences = new Map();
  return {
    transform(path, bytes) {
      let script = bytes.toString('utf8');
      const roles = [];
      for (const [label, needle, tap] of hooks) {
        const slots = typeof needle === 'string' ? script.split(needle).length - 1 : [...script.matchAll(needle)].length;
        if (!slots) continue;
        assert.equal(slots, 1, 'Ambiguous dashboard paint site for ' + label);
        const previous = occurrences.get(label);
        assert(!previous || previous === path, 'Dashboard paint site belongs to multiple chunks');
        occurrences.set(label, path);
        script = script.replace(needle, match => tap + match);
        roles.push(label);
      }
      if (!roles.length) return null;
      const rewritten = Buffer.from(script);
      changed.set(path, { path, roles, sourceSha256: sha256(bytes), servedSha256: sha256(rewritten) });
      return rewritten;
    },
    evidence() {
      for (const role of ['pods','cluster','console']) assert(occurrences.has(role), 'Missing authored paint tap for '+role);
      return [...changed.values()];
    },
  };
}

export function assertDashboardTextures(result, requireStandby = false) {
  if(requireStandby) assertStandbyEvidence(result);
  assert.equal(result.rendererCount, 1, 'one gameplay renderer');
  assert(result.draws.length && result.keys.length && result.transfers.length, 'paint key, draw and upload evidence');
  assert(result.keys.every(key => /^[a-f0-9]{64}$/.test(key.sha256)));
  for (const name of ['cluster', 'console', 'hp', 'nos']) {
    const initial = result.draws.filter(draw => draw.name === name && draw.stage === 'initial' && draw.screen);
    const restored = result.draws.filter(draw => draw.name === name && draw.stage === 'confirmed-respawn' && draw.ordinal === 1 && draw.screen);
    assert(initial.length && restored.length, 'missing earlier or first restored screen draw for '+name);
    assert(restored.every(draw => result.keys.some(key => key.id === draw.key)));
    assert(restored.every(draw => Number.isInteger(draw.width) && draw.width>0 && Number.isInteger(draw.height) && draw.height>0));
  }
}

export function assertStandbyEvidence(result) {
  assert(Number.isFinite(result.receiptAt), 'authoritative respawn receipt marker');
  const warm=result.prewarms;
  assert.equal(warm.length,2,'only two real standby uploads');
  assert.notEqual(warm[0].waitingFrame,warm[1].waitingFrame,'separate defeated frames');
  for(const name of ['hp','nos']) {
    const w=warm.find(record=>record.name===name);
    assert(w?.defeated && w.time<result.receiptAt && w.handle,'acknowledged standby before receipt');
    const startup=result.transfers.filter(op=>op.map===w.map&&op.handle===w.handle);
    const upload=startup.filter(op=>['texImage2D','texSubImage2D'].includes(op.op));
    assert.equal(upload.length,1);assert.equal(upload[0].argumentCanvas,w.canvas);
    assert.equal(startup.filter(op=>op.op==='generateMipmap').length,1);
    const draw=result.draws.find(d=>d.screen&&d.stage==='confirmed-respawn'&&d.ordinal===1&&d.name===name);
    assert(draw?.standby && draw.map===w.map && draw.handle===w.handle && draw.canvas===w.canvas && draw.boundUnits.length>0);
    assert.notEqual(draw.liveCanvas,draw.canvas);assert.equal(draw.key,w.key);
    assert(!result.transfers.some(op=>op.stage==='confirmed-respawn'&&op.ordinal===1&&op.name===name&&['texImage2D','texSubImage2D','generateMipmap'].includes(op.op)),
      'no HP/NOS image transfer or mipmap on the restored frame');
    const photos=result.photos.filter(s=>s.name===name&&s.phase==='first-restored'&&s.key===draw.key);
    const full=photos.find(s=>s.role==='authoritative'), shown=photos.find(s=>s.role==='sampled');
    assert(full&&shown&&full.width===512&&full.height===512&&full.canvas===draw.liveCanvas&&shown.canvas===draw.canvas);
    assert(/^[a-f0-9]{64}$/.test(full.rgbaSha256)&&full.rgbaSha256===shown.rgbaSha256,'all canvas RGBA bytes match');
  }
}
