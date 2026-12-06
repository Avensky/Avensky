(() => {
  const renderers=[], keys=new Map(), faces=new WeakMap(), objects=new WeakMap(), last=new WeakMap();
  const draws=[], transfers=[], paints=[], photos=[], available=new Set(), hashes=[];
  let stage='initial', ordinal=0, wreck=0, restored=0, render=0, nextId=0, outstanding=0;
  const id = object => {
    if (!object) return null;
    if (!objects.has(object)) objects.set(object, ++nextId);
    return objects.get(object);
  };
  const frame=()=>({stage,ordinal,render});
  const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b=>b.toString(16).padStart(2,'0')).join('');
  const mark=performance.mark.bind(performance);
  performance.mark=function(name,options){
    const result=mark(name,options), m=/^orbit:(pre-respawn-wreck|confirmed-respawn):frame:(\d+)$/.exec(name);
    if(m){ stage=m[1]; ordinal=stage==='pre-respawn-wreck'?++wreck:++restored; render=+m[2]; }
    return result;
  };
  window.auditDashboardPaint=(canvas,name,value)=>{
    const raw=JSON.stringify([name,value]);
    let entry=keys.get(raw);
    if(!entry){entry={id:keys.size+1,name,semantic:['hp','nos','ult'].includes(name)?value:name==='console'?value[0]:'cluster'};
      keys.set(raw,entry); hashes.push(hash(new TextEncoder().encode(raw)).then(digest=>{entry.sha256=digest})); }
    faces.set(canvas,{name,key:entry.id});
    paints.push({...frame(),canvas:id(canvas),name,key:entry.id});
  };
  function canvasPixels(canvas,row) {
    const phase=stage==='confirmed-respawn'&&ordinal===1?'first-restored':stage;
    const tag=[row.name,row.key,phase].join('/');
    if(available.has(tag)||photos.length>=120||phase!=='first-restored'&&(photos.length>=80||outstanding>=5))return;
    available.add(tag);
    const photo={...frame(),name:row.name,key:row.key,canvas:id(canvas),width:canvas.width,height:canvas.height,phase};
    photos.push(photo);
    try {
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      outstanding++; hashes.push(hash(data).then(digest=>{photo.rgbaSha256=digest},err=>{photo.reason=String(err)})
        .finally(()=>outstanding--));
    } catch(err){photo.reason=String(err)}
  }
  (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:renderer})=>{
    if(!renderer?.isWebGLRenderer||renderers.includes(renderer))return; renderers.push(renderer);
    const gl=renderer.getContext(), direct=renderer.renderBufferDirect, bound=new Map(), textureCanvas=new Map();
    let unit=gl.TEXTURE0, active=null;
    for(const op of ['activeTexture','bindTexture','texImage2D','texSubImage2D','texStorage2D','generateMipmap']){
      const original=gl[op];
      gl[op]=function(...args){
        if(op==='activeTexture')unit=args[0];
        else if(op==='bindTexture'){if(args[0]===gl.TEXTURE_2D)bound.set(unit,id(args[1]));}
        else if(args[0]===gl.TEXTURE_2D){
          const handle=bound.get(unit)??null;
          const actual=args.find(a=>a instanceof HTMLCanvasElement), actualFace=actual&&faces.get(actual);
          if(actual&&handle)textureCanvas.set(handle,actual);
          const known=handle&&textureCanvas.get(handle), face=actualFace||known&&faces.get(known);
          if(active||face)transfers.push({...frame(),op,handle,sourceCanvas:id(actual??known),argumentCanvas:id(actual),
            name:active?.name??face?.name??null,key:active?.key??face?.key??null,map:active?.map??null,screen:active?.screen??null});
        }
        return original.apply(this,args);
      };
    }
    renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
      const map=material.map,canvas=map?.image,face=canvas&&faces.get(canvas);
      if(!map?.isCanvasTexture||!face)return direct.apply(this,arguments);
      const screen=renderer.getRenderTarget()===null;
      const row={...frame(),frame:this.info.render.frame,...face,map:id(map),canvas:id(canvas),version:map.version,
        screen,width:canvas.width,height:canvas.height,connected:canvas.isConnected,displayed:canvas.isConnected&&canvas.style.display!=='none'};
      const signature=[stage,row.key,map.version,screen].join('/');
      if(last.get(map)!==signature || stage==='confirmed-respawn'&&ordinal<=8)draws.push(row);
      last.set(map,signature);
      const previous=active;active=row;
      try {return direct.apply(this,arguments)} finally {active=previous;if(screen)canvasPixels(canvas,row)}
    };
  });
  window.auditDashboardTextures=async()=>{
    await Promise.all(hashes);
    return {rendererCount:renderers.length,keys:[...keys.values()],paints,draws,transfers,photos};
  };
})();
