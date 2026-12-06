(() => {
  const blobs = new Map(), byDigest = new Map(), owner = new Map(), images = new Map(), frames = [], failures = [], renderers = [], copies = new WeakSet();
  const slots = ['map','roughnessMap','metalnessMap','normalMap','aoMap'];
  const sha = async b => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function(blob) {
    const url = make(blob);
    if(blob instanceof Blob && blob.type==='image/webp') {
      const load={blob,url};blobs.set(url,load);
      load.hash=blob.arrayBuffer().then(sha).then(hash=>{const group=byDigest.get(hash)??[];group.push(load);byDigest.set(hash,group);return hash;});
    }
    return url;
  };
  let restored=0,render=0,proof=false;
  const mark=performance.mark.bind(performance);
  performance.mark=function(name,opts){const result=mark(name,opts),m=/^orbit:confirmed-respawn:frame:(\d+)$/.exec(name);if(m){restored++;render=+m[1];}return result;};
  function reference(t) {
    if(owner.has(t)) return;
    const source=t.image,b=blobs.get(source?.currentSrc??'')??blobs.get(source?.src);
    if(!b)return;
    const rec={original:t};owner.set(t,rec);
    rec.promise=(async()=>{
      rec.encoded=await b.hash;
      const alternatives=byDigest.get(rec.encoded)??[],selected=alternatives.find(x=>x!==b)??b;
      rec.otherBlob=selected!==b;
      let future=images.get(selected);
      if(!future){
        future=(async()=>{const img=new Image(),url=make(selected.blob);try{img.src=url;await img.decode();return img;}finally{URL.revokeObjectURL(url);}})();
        images.set(selected,future);
      }
      const image=await future;
      if(image===source||image.naturalWidth!==source.naturalWidth||image.naturalHeight!==source.naturalHeight)throw Error('independent image decode mismatch');
      const copy=t.clone();
      copy.source=new t.source.constructor(image);
      copy.needsUpdate=true;
      rec.copy=copy;copies.add(copy);
    })().catch(err=>failures.push(String(err)));
  }
  function delta(a,b) {
    let changed=0,max=0,nonBlack=0;
    for(let i=0;i<a.length;i+=4){
      let d=0;for(let k=0;k<4;k++)d=Math.max(d,Math.abs(a[i+k]-b[i+k]));
      if(d)changed++;max=Math.max(max,d);if(a[i]||a[i+1]||a[i+2])nonBlack++;
    }return{count:a.length/4,changed,max,nonBlack};
  }
  (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:r})=>{
    if(!r?.isWebGLRenderer||renderers.includes(r))return;renderers.push(r);
    const gl=r.getContext(),base=r.render,direct=r.renderBufferDirect;let depth=0,current=null;
    const road=o=>o?.name?.startsWith('road-visual-');
    r.renderBufferDirect=function(camera,scene,g,m,o){
      if(road(o)&&!r.getRenderTarget()){
        if(!proof){for(const k of slots)if(m[k]?.isTexture)reference(m[k]);}
        else if(current && g.drawRange.start<g.index?.count&&g.drawRange.count>0) {
          current.draws.set(o.name,1+(current.draws.get(o.name)??0));
          if(current.mode==='independent')for(const k of slots)if(m[k]?.isTexture&&!copies.has(m[k]))current.unverified++;
        }
      }
      return direct.apply(this,arguments);
    };
    r.render=function(scene,camera){depth++;
      try{
        const value=base.apply(this,arguments);
        if(depth!==1||proof||r.getRenderTarget()||![1,3].includes(restored)||frames.some(f=>f.ordinal===restored)||!scene.getObjectByName('occupied-gameplay-drivers'))return value;
        proof=true;
        const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight,read=()=>{const p=new Uint8Array(width*height*4);gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
        const natural=read(),rows=[],mats=new Set(),holds=[],touched=[];
        const frame={ordinal:restored,render,width,height,comparisons:[],slots:[]};frames.push(frame);
        const freeze=(o,k)=>{holds.push([o,k,Object.hasOwn(o,k),o[k]]);o[k]=()=>{};};
        try{
          freeze(scene,'onBeforeRender');freeze(scene,'onAfterRender');
          scene.traverse(o=>{if(o.name==='driver-rear-view-mirror')freeze(o,'onBeforeRender');if(road(o)){rows.push([o,o.visible]);if(o.material?.isMaterial)mats.add(o.material);}});
          for(const m of mats)for(const k of slots){const t=m[k],rec=owner.get(t);if(!t||!rec)continue;if(!rec.copy)throw Error('road reference not decoded before snapshot');
            frame.slots.push({material:m.name,slot:k,encodedSha256:rec.encoded,samplerMatch:['wrapS','wrapT','magFilter','minFilter','anisotropy','colorSpace','internalFormat','flipY','generateMipmaps','format','type','premultiplyAlpha','unpackAlignment'].every(p=>t[p]===rec.copy[p]),separateSource:rec.copy.source!==t.source,separateImage:rec.copy.image!==t.image,otherEmbeddedBlob:rec.otherBlob});
            touched.push([m,k,t,rec.copy]);}
          for(const mode of ['pooled','independent','independent','pooled','removeRoad','pooled']){
            for(const [m,k,t,copy] of touched)m[k]=mode==='independent'?copy:t;
            for(const [o,vis] of rows)o.visible=mode==='removeRoad'?false:vis;
            current={mode,draws:new Map(),unverified:0};base.call(r,scene,camera);const pixels=read();
            frame.comparisons.push({mode,draws:Object.fromEntries(current.draws),unverified:current.unverified,...delta(natural,pixels)});current=null;
          }
          frame.glError=gl.getError();
        }catch(e){frame.error=String(e)}finally{current=null;for(const [o,vis] of rows)o.visible=vis;for(const [m,k,t] of touched)m[k]=t;for(const [o,k,own,v] of holds.reverse()){if(own)o[k]=v;else delete o[k];}proof=false;}
        return value;
      }finally{depth--;}
    };
  });
  window.readHarborDrawTimings=async()=>{await Promise.all([...owner.values()].map(r=>r.promise));return{renderers:renderers.length,failures,frames};};
})();
