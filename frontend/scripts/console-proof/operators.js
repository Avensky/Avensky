(() => {
  const frames=[],pending=[],renderers=new Set(),errors=[],ids=new WeakMap(),history=new WeakMap();
  let ordinal=0,wreck=0,frame=null,nextId=0,closed=false;
  const id=x=>{if(!x||typeof x!=='object')return null;if(!ids.has(x))ids.set(x,++nextId);return ids.get(x);};
  const mark=performance.mark.bind(performance);
  performance.mark=function(name,...args) {
    const e=mark(name,...args), match=/^orbit:(confirmed-respawn|pre-respawn-wreck):frame:(\d+)$/.exec(name);
    if(match) {
      const cold=match[1]==='confirmed-respawn', index=cold?++ordinal:++wreck;
      frame=(cold&&index<=6)?{phase:match[1],ordinal:index,render:+match[2],subjects:[],allTransfers:[],draws:0}:null;
      if(frame)frames.push(frame);
    }
    return e;
  };
  const serial=(o,k)=>{let v=history.get(o);if(!v){v={};history.set(o,v);}return v[k]=(v[k]||0)+1;};
  (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:r})=>{
    if(!r?.isWebGLRenderer||renderers.has(r))return;renderers.add(r);
    const gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');if(!ext){errors.push('no elapsed query');return;}
    let depth=0,activeUnit=gl.TEXTURE0,program=null,draw=null,live=null;
    const bound=new Map(),storage=new WeakMap();
    function begin(label,op={}) {
      const q=gl.createQuery();if(!q)throw Error('null GL query');
      const event={label,...op};draw.stages.push(event);live={q,event};pending.push({gl,ext,q,event});
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q);event.beginAt=performance.now();
    }
    function end(){
      if(!live)return;
      live.event.endAt=performance.now();
      live.event.jsMs=live.event.endAt-live.event.beginAt;
      gl.endQuery(ext.TIME_ELAPSED_EXT);live=null;
    }
    const render=r.render; r.render=function(){depth++;try{return render.apply(this,arguments);}finally{if(!--depth)frame=null;}};
    const native=r.renderBufferDirect;
    r.renderBufferDirect=function(cam,scene,g,m,o,group){
      if(!frame||closed)return native.apply(this,arguments);
      frame.draws++;
      const img=m.map?.image;const canvas=typeof HTMLCanvasElement!=='undefined'&&img instanceof HTMLCanvasElement;
      let role=o.name||'',parent=o.parent;
      while(parent && !role){role=parent.name;parent=parent.parent;}
      const target=r.getRenderTarget()?'offscreen':'primary';
      if(!canvas || target!=='primary')return native.apply(this,arguments);
      if(draw || live) {errors.push('nested canvas draw');return native.apply(this,arguments);}
      draw={object:o.name||'',role,material:m.name,objectId:id(o),map:id(m.map),mapVersion:m.map.version,
        sourceVersion:m.map.source?.version,source:id(img),width:img.width,height:img.height,
        format:m.map.format,generateMipmaps:m.map.generateMipmaps,stages:[],target,nativeOrdinal:frame.draws};
      frame.subjects.push(draw);
      begin('direct-start');
      try{return native.apply(this,arguments);}
      finally{end();draw.handle=id(r.properties.get(m.map)?.__webglTexture);draw=null;}
    };
    function wrap(k,fn){
      const base=gl[k];if(typeof base==='function')gl[k]=function(...a){return fn(base,this,a,k);};
    }
    wrap('activeTexture',(f,t,a)=>{activeUnit=a[0];return f.apply(t,a);});
    wrap('bindTexture',(f,t,a)=>{bound.set(activeUnit+'/'+a[0],a[1]);return f.apply(t,a);});
    wrap('useProgram',(f,t,a)=>{program=a[0];return f.apply(t,a);});
    wrap('texStorage2D',(f,t,a)=>{const h=bound.get(activeUnit+'/'+a[0]);if(h)storage.set(h,{levels:a[1],internalFormat:a[2],width:a[3],height:a[4]});return f.apply(t,a);});
    for(const name of ['texSubImage2D','texImage2D','generateMipmap','drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      wrap(name,(f,t,a,k)=>{
        const transfer=!k.startsWith('draw'), h=transfer?bound.get(activeUnit+'/'+a[0]):null;
        const count=h?serial(h,k):null;
        if(!frame||closed)return f.apply(t,a);
        const img=transfer?a.find(v=>v&&typeof v==='object'&&('width' in v||'videoWidth' in v)):null;
        const details=transfer?{handle:id(h),callNumber:count,allocation:storage.get(h),source:id(img),type:img?.constructor.name,
          width:img?.width||img?.videoWidth,height:img?.height||img?.videoHeight,format:k==='texSubImage2D'?a.at(-3):undefined}:
          {program:id(program),elements:a[k.startsWith('drawElements')?1:2]};
        if(transfer)frame.allTransfers.push({method:k,...details,subject:draw?.role??null,map:draw?.map??null});
        if(!draw)return f.apply(t,a);
        end();begin(k,details);
        try{return f.apply(t,a);}
        finally{end();begin('after-'+k);}
      });
    }
  });
  window.harborAuditResults=async()=>{
    closed=true;
    const deadline=performance.now()+20000;
    while(pending.length&&performance.now()<deadline){
      let bad=false;
      for(let i=pending.length-1;i>=0;i--){
        const {gl,ext,q,event}=pending[i];
        if(gl.getParameter(ext.GPU_DISJOINT_EXT)){errors.push('disjoint');bad=true;break;}
        if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))continue;
        event.gpuMs=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;gl.deleteQuery(q);pending.splice(i,1);
      }
      if(bad)break;if(pending.length)await new Promise(done=>setTimeout(done,25));
    }
    return {frames,errors,pending:pending.length,rendererCount:renderers.size};
  };
})();
