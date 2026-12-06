import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const round = n => Number(n.toFixed(3));
const end = e => e.ts + e.dur;
const span = e => e?.ph === 'X' && Number.isSafeInteger(e.ts) && Number.isSafeInteger(e.dur) && e.dur >= 0;
const contains = (p, e) => span(p) && span(e) && p.ts <= e.ts && end(e) <= end(p) && p.pid === e.pid && p.tid === e.tid;
const unique = rows => rows.length === 1 ? rows[0] : null;
const time = e => e ? { wallMs: e.dur / 1000, threadCpuMs: Number.isSafeInteger(e.tdur) && e.tdur >= 0 && e.tdur <= e.dur ? e.tdur / 1000 : null } : null;
const hostScopes = new Set(['Display::DrawAndSwap','DirectRenderer::DrawFrame','DirectRenderer::DrawRenderPass',
  'DirectRenderer::DrawFrame ProcessForOverlays','SkiaOutputSurfaceImplOnGpu::FinishPaintCurrentFrame']);

export function vizScopes(events, swap) {
  const viz = unique(events.filter(e => e.name === 'Display::DrawAndSwap' && span(e) && e.ts === swap.nativeDrawUs &&
    e.pid === swap.gpu.pid && e.ts <= swap.aggregationUs && swap.sendUs <= end(e)));
  const draw = viz && unique(events.filter(e => e.name === 'DirectRenderer::DrawFrame' && contains(viz, e)));
  if (!draw) return { status: 'unresolved-display-draw' };
  const passes = events.filter(e => e.name === 'DirectRenderer::DrawRenderPass' && contains(draw,e)).sort((a,b)=>a.ts-b.ts);
  const overlays = unique(events.filter(e => e.name === 'DirectRenderer::DrawFrame ProcessForOverlays' && contains(draw,e)));
  const rootPaint = unique(events.filter(e => e.name === 'SkiaOutputSurfaceImplOnGpu::FinishPaintCurrentFrame' && span(e) &&
    e.pid === swap.gpu.pid && e.tid === swap.gpu.tid && e.ts >= swap.taskStartUs && end(e) <= swap.swapCallUs));
  return { status:'matched-display-draw', display:time(viz), draw:time(draw),
    rootDamage:overlays?.args?.root_damage_rect ?? null, overlayCandidates:overlays?.args?.['num candidates'] ?? null,
    renderPasses:passes.map(e=>({ quads:e.args?.NumberOfQuads ?? null,...time(e) })), gpuTaskRootPaint:time(rootPaint) };
}

export function scorePasses(data, recovery) {
  assert.equal(data.renderers,1); assert.deepEqual(data.failures,[]); assert.equal(data.pending,0);
  const heads = recovery.frames.slice(0,3);
  const marked = data.frames.filter(row => row.frame?.stage === 'confirmed-respawn');
  assert.deepEqual(marked.map(r=>r.frame.render), heads.map(f=>f.render));
  assert.deepEqual(marked.map(r=>r.frame.ordinal),[1,2,3]);
  assert.equal(recovery.seatMirrorAndNeedleDom.firstRender,heads[0].render);
  const frames=[];
  for(const { frame, segments } of data.frames) {
    assert(frame && segments.length && frame.render >= 0);
    const totals={};
    for(const seg of segments) {
      assert(Number.isFinite(seg.gpuMs) && seg.gpuMs>=0 && Number.isSafeInteger(seg.draws));
      assert(['primary','centerMirror','otherNested'].includes(seg.label));
      const t=totals[seg.label]??={ measuredMs:0, draws:0, segments:0 };
      t.measuredMs+=seg.gpuMs;t.draws+=seg.draws;t.segments++;
    }
    assert(totals.primary?.draws>0 && totals.primary.measuredMs>0);
    if(frame.stage==='confirmed-respawn') {
      assert.equal(heads[frame.ordinal-1].mirror,true);
      assert.equal(totals.centerMirror?.segments,1);assert(totals.centerMirror.draws>0 && totals.centerMirror.measuredMs>0);
    }
    for(const v of Object.values(totals))v.measuredMs=round(v.measuredMs);
    frames.push({...frame,totals});
  }
  return frames;
}

async function score(root) {
  const [report,receipt,data]=await Promise.all(['report.json','cockpit.json','passes.json'].map(async name=>JSON.parse(await readFile(join(root,name),'utf8'))));
  assert.equal(receipt.status,'qualified-native-swap');
  const {analysis,capture}=report.deathAudit.respawnSwapTrace;
  assert.equal(analysis.frameId,receipt.firstFrame.frameId);
  assert(capture.complete && capture.dataLossOccurred===false && capture.sha256===receipt.capture.sha256);
  const stream=createReadStream(join(root,capture.path)),hash=createHash('sha256'),events=[];
  stream.on('data', bytes=>hash.update(bytes));
  for await (const line of createInterface({input:stream,crlfDelay:Infinity})) {
    const e=JSON.parse(line);
    if(hostScopes.has(e.name) && e.pid===analysis.gpu.pid && e.ts<=analysis.finishUs && end(e)>=analysis.nativeDrawUs-1000) events.push(e);
  }
  assert.equal(hash.digest('hex'),capture.sha256);
  let gpuPasses, gpuPassError;
  try { gpuPasses = scorePasses(data, report.deathAudit.originalHudRespawn); }
  catch (error) { gpuPassError = error.message; }
  return { game:receipt.head,frame:receipt.firstFrame,trace:receipt.capture,gpuPasses,gpuPassError,
    viz:vizScopes(events,analysis),dependency:analysis.dependency?.status??null,
    sourceLayer:analysis.dependency?.command?.issuer?.status??null,native:receipt.timings,emptyCanvas:receipt.emptyCanvas };
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  let result;
  try { result=await score(process.argv[2]); assert.equal(result.viz.status,'matched-display-draw'); assert.ok(result.gpuPasses?.length, result.gpuPassError); }
  catch(error){ result={...result,error:error.message};process.exitCode=1; }
  await writeFile(join(process.argv[2],'pass-cost.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
}
