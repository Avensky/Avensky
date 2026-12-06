(() => {
  const rendererSet=new Set(),frames=[],errors=[];
  let restored=0,wreck=0,stage='entry',number=0,frozen=false;
  const mark=performance.mark.bind(performance);
  performance.mark=function(name,...args) {
    const r=mark(name,...args),m=/^orbit:(pre-respawn-wreck|confirmed-respawn):frame:(\d+)$/.exec(name);
    if(m){stage=m[1]==='confirmed-respawn'?'restored':'wreck';number=+m[2];if(stage==='restored')restored++;else wreck++;}
    return r;
  };
  const originals=new WeakMap();
  function canvasBytes(img) {
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;c.width=c.height=1;return data;
  }
  function delta(a,b) {
    let changed=0,max=0,nonBlack=0;
    for(let i=0;i<a.length;i+=4) {
      const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]));
      if(d)changed++;if(d>max)max=d;if(a[i]||a[i+1]||a[i+2])nonBlack++;
    }
    return {changed,max,nonBlack,pixels:a.length/4};
  }
  (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:r})=>{
    if(!r?.isWebGLRenderer || rendererSet.has(r))return;rendererSet.add(r);
    const gl=r.getContext(),base=r.render,direct=r.renderBufferDirect;
    const perFrame=new Set();let depth=0,lastFrame=-1;
    r.renderBufferDirect=function(c,s,g,m,o){
      const entry=window.auditStockPanelFaces?.get(m);
      if(!frozen && entry && !r.getRenderTarget()){
        if(lastFrame!==number){perFrame.clear();lastFrame=number;}
        perFrame.add(m);
        const tex=entry.stock.material.map;
        if(tex && originals.get(tex)!==tex.version){r.initTexture(tex);originals.set(tex,tex.version);}
      }
      return direct.apply(this,arguments);
    };
    r.render=function(scene,camera){
      depth++;
      try{
        const result=base.apply(this,arguments);
        if(frozen||depth!==1||r.getRenderTarget()||!scene.getObjectByName('occupied-gameplay-drivers')||stage!=='restored'||![1,4,6,8].includes(restored)||frames.some(f=>f.ordinal===restored))return result;
        frozen=true;
        const row={render:number,ordinal:restored,panels:[],diffs:[]};frames.push(row);
        const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,read=()=>{const p=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
        const natural=read(), swaps=[],holds=[];
        function freeze(o,k){holds.push([o,k,Object.hasOwn(o,k),o[k]]);o[k]=()=>{};}
        try{
          freeze(scene,'onBeforeRender');freeze(scene,'onAfterRender');
          scene.traverse(o=>{if(o.name==='driver-rear-view-mirror')freeze(o,'onBeforeRender');});
          for(const material of perFrame) {
            const e=window.auditStockPanelFaces.get(material);
            if(!e || !['console'].includes(e.name))continue;
            const cand=material.map,stock=e.stock.material.map;
            if(!cand || !stock || cand===stock || cand.image===stock.image)throw Error('Original independently authored texture missing');
            const a=canvasBytes(cand.image),b=canvasBytes(stock.image);
            const source=delta(a,b);
            const properties=['flipY','generateMipmaps','anisotropy','internalFormat','format','type','minFilter','magFilter','premultiplyAlpha','colorSpace','wrapS','wrapT'];
            row.panels.push({role:e.name,source,signal:e.mode,updates:e.samples,signals:Object.fromEntries(e.signals),
              actualMapCount:e.actualMaps?.size??null,stockMapCount:e.stockMaps?.size??null,actualSize:[cand.image.width,cand.image.height],referenceSize:[stock.image.width,stock.image.height],
              sameSampling:properties.every(k=>cand[k]===stock[k]),faceAccessorTracksMap:e.actual.canvas===cand.image,
              sameBrightness:material.color.equals(e.stock.material.color),samePointer:!e.actual.needle||e.actual.needle.visible===e.stock.needle.visible && e.actual.needle.quaternion.equals(e.stock.needle.quaternion)});
            swaps.push([material,cand,stock,material.visible]);
          }
          for(const mode of ['actual','stock','stock','actual','omit','actual']) {
            for(const [m,a,b,v] of swaps){m.map=mode==='stock'?b:a;m.visible=mode==='omit'?false:v;}
            base.call(r,scene,camera);row.diffs.push({mode,...delta(natural,read())});
          }
          if(restored===8 && swaps.length===1) {
            row.synthetic=[];
            const material=swaps[0][0], e=window.auditStockPanelFaces.get(material);
            for(const example of ['moved','destination','radio','car','natural']) {
              window.auditConsoleDrive(example);
              const a=material.map,b=e.stock.material.map;
              r.initTexture(b);
              base.call(r,scene,camera); const actual=read();
              material.map=b;
              base.call(r,scene,camera); const reference=read();
              material.map=a;
              row.synthetic.push({example,source:delta(canvasBytes(a.image),canvasBytes(b.image)),
                dom:delta(canvasBytes(e.actual.canvas),canvasBytes(b.image)),render:delta(actual,reference),
                changedFromOriginal:delta(actual,natural),sampler: ['generateMipmaps','magFilter','minFilter','anisotropy','colorSpace','flipY'].every(k=>a[k]===b[k])});
            }
          }
          row.glError=gl.getError();
        } catch(err){errors.push(String(err));}finally{
          for(const [m,a,b,v] of swaps){m.map=a;m.visible=v;}
          for(const [o,k,own,fn] of holds.reverse()){if(own)o[k]=fn;else delete o[k];}
          frozen=false;
        }
        return result;
      } finally {depth--;}
    };
  });
  window.harborAuditResults=()=>({rendererCount:rendererSet.size,frames,errors,restored});
})();
