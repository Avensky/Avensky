(() => {
  const renderers = [], draws = [], uploads = [], prewarms = [], frames = [], marks = [], paints = [];
  const ids = new WeakMap(), painted = new WeakMap(), liveByPod = new WeakMap();
  let seq = 0, stage = 'initial', ordinal = 0, wreck = 0, recovered = 0, render = 0, proof = false;
  const id = o => !o ? null : (ids.has(o) || ids.set(o, ++seq), ids.get(o));
  const stageInfo = () => ({ stage, ordinal, render, at: performance.now() });
  const mark = performance.mark.bind(performance);
  performance.mark = function(name, opts) {
    const marker = mark(name, opts), m = /^orbit:(pre-respawn-wreck|confirmed-respawn):frame:(\d+)$/.exec(name);
    if (m) { stage = m[1]; ordinal = stage === 'pre-respawn-wreck' ? ++wreck : ++recovered; render = +m[2]; }
    if (m || name === 'orbit:confirmed-respawn:snapshot') marks.push({name, at:marker.startTime});
    return marker;
  };
  const fill = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function(label, ...args) {
    const c = this.canvas;
    if (c.width === 512 && c.height === 512) {
      if (['HP','NOS','ULT'].includes(label)) painted.set(c, {name:label.toLowerCase()});
      else if (painted.has(c) && /^(\d+%|—)$/.test(label)) {
        const key = {...painted.get(c), percent:label}; painted.set(c,key);
        paints.push({...stageInfo(), canvas:id(c), ...key});
      }
    }
    return fill.call(this,label,...args);
  };
  function diff(a,b) {
    let changed=0,max=0,nonzero=0;
    for(let i=0;i<a.length;i+=4){if(a[i]||a[i+1]||a[i+2])nonzero++;let n=0;
      for(let c=0;c<4;c++)n=Math.max(n,Math.abs(a[i+c]-b[i+c]));if(n){changed++;max=Math.max(max,n);}}
    return {pixels:a.length/4,changed,max,nonzero};
  }
  async function hash(bytes) {
    const digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  }
  function identify(obj) {
    for(let p=obj;p;p=p.parent){
      if(['racing-gauge-hp','racing-gauge-nos','racing-gauge-ult'].includes(p.name))return {name:p.name.slice('racing-gauge-'.length),pod:p};
      if(p.name==='Mesh116__Color_B05_1_0'||p.name==='Mesh127__Color_A08_5_0')return {name:p.name,pod:p};
    }
  }
  const hashes = [];
  (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:r})=>{
    if(!r?.isWebGLRenderer||renderers.includes(r))return;
    renderers.push(r); const gl=r.getContext(), base=r.render, direct=r.renderBufferDirect,initTex=r.initTexture;
    const bound=new Map(), source=new Map(); let unit=gl.TEXTURE0,owner,activeUpload,depth=0,rear;
    r.initTexture=function(tex){
      if(proof||!tex.isCanvasTexture)return initTex.apply(this,arguments);
      const row={...stageInfo(),canvas:id(tex.image),map:id(tex),key:painted.get(tex.image)};prewarms.push(row);
      const prev=activeUpload;activeUpload=row.map;
      try{return initTex.apply(this,arguments);}finally{row.endAt=performance.now();row.handle=id(r.properties.get(tex).__webglTexture);activeUpload=prev;}
    };
    for(const op of ['activeTexture','bindTexture','texImage2D','texSubImage2D','generateMipmap']){
      const orig=gl[op];gl[op]=function(...args){
        if(op==='activeTexture')unit=args[0];else if(op==='bindTexture')bound.set(unit+':'+args[0],args[1]);else if(!proof){
          const handle=bound.get(unit+':'+args[0]),c=args.find(v=>v instanceof HTMLCanvasElement);
          if(c&&handle)source.set(handle,c);const canvas=c||source.get(handle);
          if(canvas)uploads.push({...stageInfo(),op,handle:id(handle),canvas:id(canvas),sourceArgument:!!c,activeUpload,name:painted.get(canvas)?.name,owner});
        }
        return orig.apply(this,args);
      };
    }
    r.renderBufferDirect=function(cam,s,g,mat,obj){
      const k=identify(obj),tex=mat.map;
      if(proof||!tex?.isCanvasTexture||!k)return direct.apply(this,arguments);
      if(stage==='initial' && !liveByPod.has(k.pod))liveByPod.set(k.pod,tex);
      const prev=owner;owner=k.name;
      const row={...stageInfo(),name:k.name,canvas:id(tex.image),map:id(tex),key:painted.get(tex.image),connected:tex.image.isConnected,screen:r.getRenderTarget()===null};draws.push(row);
      try{return direct.apply(this,arguments);}finally{row.handle=id(r.properties.get(tex).__webglTexture);owner=prev;}
    };
    function shot(scene,camera) {
      proof=true;const hold=[],fs=[],frame={...stageInfo(),faces:[],image:[],mirror:r.getRenderTarget()?.uuid};frames.push(frame);
      const pause=(o,k)=>{hold.push([o,k,Object.hasOwn(o,k),o[k]]);o[k]=()=>{};};
      const screen=()=>{const a=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
      const rearRead=()=>{if(!rear)return null;const a=new Uint16Array(rear.width*rear.height*4);r.readRenderTargetPixels(rear,0,0,rear.width,rear.height,a);return a;};
      try{
        scene.traverse(o=>{
          if(o.name==='driver-rear-view-mirror')pause(o,'onBeforeRender');
          const k=identify(o);if(!k||!['hp','nos','ult'].includes(k.name)||!o.material?.map?.isCanvasTexture)return;
          const active=o.material.map,live=liveByPod.get(k.pod);if(!live)throw Error(k.name+' lacks original physical face map');
          const grab=t=>t.image.getContext('2d').getImageData(0,0,t.image.width,t.image.height).data;
          const a=grab(active),b=grab(live),needle=k.pod.getObjectByName('racing-gauge-'+k.name+'-needle');
          const f={name:k.name,active:id(active.image),live:id(live.image),key:painted.get(active.image),liveKey:painted.get(live.image),connected:live.image.isConnected,
            physicalPointerVisible:needle.visible,pointerZ:needle.rotation.z,shader:o.material.customProgramCacheKey(),shaderType:o.material.type,activeTexture:[active.colorSpace,active.minFilter,active.magFilter,active.anisotropy,active.generateMipmaps],sourceDiff:diff(a,b)};
          hashes.push(Promise.all([hash(a),hash(b)]).then(v=>{[f.activeDigest,f.liveDigest]=v;}));fs.push({o,active,live});frame.faces.push(f);
        });
        pause(scene,'onBeforeRender');pause(scene,'onAfterRender');const natural=screen(),rearA=rearRead();
        frame.mirror=rear?{width:rear.width,height:rear.height,source:id(rear.texture),type:rear.texture.type}:null;
        let reference;
        for(const mode of ['active','live','live','active']){
          for(const f of fs){f.o.material.map=f[mode]; if(mode==='live')f.live.needsUpdate=true;}
          base.call(r,scene,camera);const p=screen();reference??=p;
          frame.image.push({mode,vsFirst:diff(reference,p),vsNatural:diff(natural,p)});
        }
        if(rearA){const m=rearRead();frame.mirror.diff=diff(rearA,m);hashes.push(hash(m).then(v=>frame.mirror.sha256=v));}
        frame.glError=gl.getError();
      }catch(e){frame.error=String(e);}
      finally{for(const f of fs)f.o.material.map=f.active;for(const [o,k,own,v] of hold.reverse()){if(own)o[k]=v;else delete o[k];}proof=false;}
    }
    r.render=function(scene,camera){
      depth++;const target=r.getRenderTarget();
      try{const v=base.apply(this,arguments);if(target?.width===256&&target?.height===80&&camera.name==='driver-rear-exterior-camera')rear=target;
        if(!proof&&depth===1&&!target&&stage==='confirmed-respawn'&&[1,3].includes(ordinal)&&!frames.some(f=>f.ordinal===ordinal)&&scene.getObjectByName('occupied-gameplay-drivers'))shot(scene,camera);
        return v;
      }finally{depth--;}
    };
  });
  window.readHarborDrawTimings=async()=>{await Promise.all(hashes);return {renderers:renderers.length,marks,draws,uploads,prewarms,paints,frames};};
})();
