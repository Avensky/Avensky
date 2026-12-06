import assert from 'node:assert/strict';

const samePixels = (d,pixels) => {
  assert.equal(d?.pixels,pixels);
  assert.equal(d?.changed,0);
  assert.equal(d?.max,0);
  assert(d.nonzero>pixels/2);
};

export function assertGaugePixels(data, { firstRender, includeFirstFull=false } = {}) {
  assert.equal(data.renderers,1);
  assert(Number.isInteger(firstRender));
  assert.equal(data.frames[0]?.render,firstRender);
  assert.equal(data.frames[0]?.ordinal,1);
  const receipts=[];
  for(const f of data.frames) {
    assert.equal(f.error,undefined);
    assert.equal(f.glError,0);
    assert.deepEqual(f.faces.map(x=>x.name).sort(),['hp','nos','ult']);
    for(const face of f.faces){
      assert.equal(face.connected,true);
      assert.equal(face.shader,'brz-display-v1');
      assert.equal(face.shaderType,'MeshBasicMaterial');
      assert.equal(face.activeTexture[0],'srgb');
      assert.equal(face.activeTexture[3],4);
      assert.equal(face.activeTexture[4],true);
      assert.match(face.liveDigest,/^[0-9a-f]{64}$/);
      assert.equal(face.activeDigest,face.liveDigest);
      assert.equal(face.key?.name,face.name);
      assert.equal(face.liveKey?.name,face.name);
      assert.equal(face.key?.percent,face.liveKey?.percent);
      samePixels(face.sourceDiff,512*512);
    }
    assert.deepEqual(f.image.map(row=>row.mode),['active','live','live','active']);
    for(const row of f.image){samePixels(row.vsFirst,422*195);samePixels(row.vsNatural,422*195);}
    assert.equal(f.mirror?.width,256);assert.equal(f.mirror?.height,80);
    samePixels(f.mirror.diff,256*80);
    assert.match(f.mirror.sha256,/^[0-9a-f]{64}$/);
    const targeted=f.faces.filter(x=>x.name!=='ult');
    const eligible=targeted.every(s=>s.key?.percent==='100%');
    const unknown=targeted.every(s=>s.key?.percent==='—');
    for(const face of targeted){
      if(face.key?.percent!=='100%')assert.equal(face.active,face.live);
      if(face.key?.percent==='—')assert.equal(face.physicalPointerVisible,false);
      if(eligible){assert.notEqual(face.active,face.live);assert.equal(face.physicalPointerVisible,true);assert(Math.abs(face.pointerZ+Math.PI*.75)<1e-10);}
    }
    receipts.push({ordinal:f.ordinal,render:f.render,eligible,unknown});
  }
  assert(receipts.some(x=>x.eligible),'no restored frame exercised both real standby textures');
  if(includeFirstFull)assert(receipts[0].eligible,'the first restored frame did not have two full readings');
  const warmWindows=[];
  for(const name of ['hp','nos']) {
    const w=data.prewarms.filter(x=>x.key?.name===name&&x.key?.percent==='100%');
    assert.equal(w.length,1);
    const [warm]=w;
    const enclosing=data.marks.find(m=>m.at>=warm.endAt&&m.name.startsWith('orbit:pre-respawn-wreck:frame:'));
    assert(enclosing,'warmup did not precede a submitted wreck frame');
    const wreckMarks=data.marks.filter(m=>m.name.startsWith('orbit:pre-respawn-wreck:frame:'));
    const wreckOrdinal=wreckMarks.indexOf(enclosing)+1;
    const ops=data.uploads.filter(x=>x.activeUpload===warm.map&&x.at>=warm.at&&x.at<=warm.endAt);
    assert(ops.some(x=>['texImage2D','texSubImage2D'].includes(x.op)&&x.canvas===warm.canvas));
    assert(ops.some(x=>x.op==='generateMipmap'));
    assert(Number.isInteger(warm.handle));assert(warm.endAt>=warm.at);
    for(const f of receipts.filter(x=>x.eligible)){
      const draws=data.draws.filter(x=>x.name===name&&x.screen&&x.render===f.render);
      assert.equal(draws.length,1);
      const [draw]=draws;
      assert.equal(draw.map,warm.map);assert.equal(draw.canvas,warm.canvas);assert.equal(draw.handle,warm.handle);
      assert(!data.uploads.some(x=>x.render===f.render&&x.stage==='confirmed-respawn'&&x.owner===name),'eligible face uploaded again');
    }
    warmWindows.push({name,render:enclosing.name,wreckOrdinal,elapsedMs:+(warm.endAt-warm.at).toFixed(3),handle:warm.handle});
  }
  assert(warmWindows[0].wreckOrdinal>1);
  assert(warmWindows[1].wreckOrdinal>warmWindows[0].wreckOrdinal);
  return {qualified:true,firstFull:receipts[0].eligible,unknownFallbackObserved:receipts.some(x=>x.unknown),frames:receipts,warmWindows};
}
