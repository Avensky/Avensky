(() => {
  const now = () => performance.now();
  const ids = new WeakMap(), images = new WeakMap(), textures = new Map(), native = new Map();
  const pre = [], during = [], boundaries = [], marks = [], renders = [], renderers = [];
  const request = window.requestAnimationFrame.bind(window), mark = performance.mark.bind(performance);
  let serial = 0, animation = null, rafSerial = 0, origin = null, firstWreck = null, stage = 'driving';
  let main = null, nextMain = 0, before = [], priorAnimation = null;
  const id = o => !o ? null : (ids.has(o) || ids.set(o, ++serial), ids.get(o));
  const pushLast = (list, item, count) => { list.push(item); if(list.length > count) list.shift(); };
  window.requestAnimationFrame = cb => request(stamp => {
    const old = animation; animation = { sequence: ++rafSerial, stamp, entry: now() };
    try { return cb(stamp); } finally {animation = old;}
  });
  function boundary(name) {
    const at = now(); boundaries.push({ name, at, main: main?.serial, raf: animation });
    if (name === 'impact-dispatch-start' && origin === null) {
      origin = at; before = pre.slice(); priorAnimation = before.at(-1)?.raf ?? null;
    }
  }
  window.auditRoadCrashBoundary = boundary;
  performance.mark = function(name, options) {
    const value = mark(name, options);
    if (name === 'orbit:touch-first-impact:begin' || name === 'orbit:confirmed-respawn:snapshot') marks.push({name, at:value.startTime});
    const m = /^orbit:(pre-respawn-wreck|confirmed-respawn):frame:(\d+)$/.exec(name);
    if(m) {
      if(m[1] !== stage || (m[1] === 'pre-respawn-wreck' && marks.filter(e => e.kind === 'wreck').length < 4)) {
        marks.push({kind:m[1] === 'pre-respawn-wreck'?'wreck':'restored', name, at:value.startTime, raf:animation, main:main?.serial});
      }
      stage=m[1]; if(firstWreck===null && stage==='pre-respawn-wreck') firstWreck=value.startTime;
      if(main){main.frame=+m[2];main.stage=stage;}
    }
    return value;
  };
  const getImage = img => {
    if(!images.has(img)) images.set(img,{image:id(img),load:[],decode:[], parser:[]});
    return images.get(img);
  };
  window.auditRoadCrashTexture=(image,detail)=>{
    if(image instanceof HTMLImageElement)getImage(image).parser.push(detail);
  };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
  Object.defineProperty(HTMLImageElement.prototype,'src',{...src,set(url){
    if(typeof url==='string' && url.startsWith('blob:')){
      const img=this, info=getImage(img);info.src=url;info.srcSet=now();
      img.addEventListener('load',()=>info.load.push(now()),{once:true});
    }
    return src.set.call(this,url);
  }});
  const decode=HTMLImageElement.prototype.decode;
  if(decode)HTMLImageElement.prototype.decode=function(...args){
    const img=this,t=now(),p=decode.apply(img,args);
    if(img.src.startsWith('blob:'))p.then(()=>getImage(img).decode.push({begin:t,end:now(),ok:true}),()=>getImage(img).decode.push({begin:t,end:now(),ok:false}));
    return p;
  };
  (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:r})=>{
    if(!r?.isWebGLRenderer||renderers.some(x=>x.r===r))return;
    const gl=r.getContext(),extension=gl.getExtension('WEBGL_debug_renderer_info');
    renderers.push({r, renderer:extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)});
    const bound=[];let unit=0,active=null,depth=0;
    const activeTexture=gl.activeTexture,bind=gl.bindTexture;
    gl.activeTexture=function(v){unit=v-gl.TEXTURE0;return activeTexture.call(this,v);};
    gl.bindTexture=function(target,handle){if(target===gl.TEXTURE_2D)bound[unit]=handle;return bind.call(this,target,handle);};
    for(const op of ['texStorage2D','texImage2D','texSubImage2D','generateMipmap']){
      const original=gl[op];
      gl[op]=function(...args){
        if(args[0]!==gl.TEXTURE_2D || !bound[unit])return original.apply(this,args);
        const handle=bound[unit];let log=native.get(handle);if(!log){log=[];native.set(handle,log);}
        if(log.length>=24)return original.apply(this,args);
        const img=args.find(x=>x instanceof HTMLImageElement),start=now();
        const info={op,at:start,stage,main:main?.serial,frame:main?.frame,owner:active?.name};
        if(op==='texStorage2D')Object.assign(info,{levels:args[1],format:args[2],width:args[3],height:args[4]});
        if(img)info.image=id(img);
        try{return original.apply(this,args);}finally{info.end=now();log.push(info);}
      };
    }
    const render=r.render,direct=r.renderBufferDirect;
    r.renderBufferDirect=function(cam,scene,geo,mat,obj){
      if(!obj?.name?.startsWith('road-visual-'))return direct.apply(this,arguments);
      const prev=active;active=obj;
      try {
        if(main)main.roadDraws++;
        return direct.apply(this,arguments);
      } finally {
        for(const slot of ['map','roughnessMap','metalnessMap','aoMap','normalMap']){
          const tex=mat[slot],img=tex?.image;if(!tex?.isTexture||!(img instanceof HTMLImageElement)) continue;
          const handle=r.properties.get(tex).__webglTexture;if(!handle)continue;
          const key=tex;
          let x=textures.get(key);if(!x){
            x={texture:id(tex),source:id(tex.source),image:id(img),handle:id(handle),first:now(),stage,main:main?.serial,frame:main?.frame,object:obj.name,material:mat.name,slot,width:img.naturalWidth,height:img.naturalHeight,
             geometryPositions:geo.attributes.position?.count,geometryIndices:geo.index?.count,ancestors:[],img,raw:handle};
            for(let o=obj;o && x.ancestors.length<9;o=o.parent)if(o.name)x.ancestors.push(o.name);
            textures.set(key,x);
          }
        }
        active=prev;
      }
    };
    r.render=function(scene,cam){
      depth++;const old=main;const isMain=depth===1&&!r.getRenderTarget()&&scene.getObjectByName('occupied-gameplay-drivers');
      if(isMain)main={serial:++nextMain,begin:now(),stage,raf:animation,camera:cam.name||cam.uuid,roadDraws:0};
      try{return render.apply(this,arguments);}finally{
        if(isMain){
          main.end=now();
          if(origin===null)pushLast(pre,main,6);
          else if(during.length<14)during.push(main);
          if(stage==='pre-respawn-wreck'&&renders.length<5)renders.push(main);
          main=old;
        }
        depth--;
      }
    };
  });
  window.readRoadCrashReadiness = () => ({
    timeOrigin:performance.timeOrigin,clock:'page performance.now milliseconds; GL API return is CPU-side only',boundaries,marks,priorAnimation,before,during,firstWreck,firstWreckRenders:renders,
    renderers:renderers.map(s=>s.renderer), parserEvents:window.auditRoadParserEvents??null,
    resources:performance.getEntriesByType('resource').filter(e=>/\/models\/roads\/.*(?:LOD[012]|lod[012]).*\.glb/.test(e.name)).map(e=>({url:e.name,start:e.startTime,responseEnd:e.responseEnd,transferSize:e.transferSize})),
    roads:[...textures.values()].map(({img,raw,...t})=>({...t,imageObservation:images.get(img)??null,native:native.get(raw)??[]})),
  });
})();
