(() => {
  const renderers=[], keys=new Map(), faces=new WeakMap(), objects=new WeakMap(), last=new WeakMap();
  const warmMaps=new WeakMap(), liveByMaterial=new WeakMap(), prewarms=[], pixelComparisons=[];
  let receiptAt=null;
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
    if(name==='orbit:confirmed-respawn:snapshot')receiptAt=result.startTime;
    if(m){ stage=m[1]; ordinal=stage==='pre-respawn-wreck'?++wreck:++restored; render=+m[2]; }
    return result;
  };
  function keyFor(name,value){
    const raw=JSON.stringify([name,value]);
    let entry=keys.get(raw);
    if(!entry){entry={id:keys.size+1,name,semantic:['hp','nos','ult'].includes(name)?value:name==='console'?value[0]:'cluster'};
      keys.set(raw,entry); hashes.push(hash(new TextEncoder().encode(raw)).then(digest=>{entry.sha256=digest})); }
    return entry.id;
  }
  window.auditDashboardPaint=(canvas,name,value)=>{
    const entry={id:keyFor(name,value)};
    faces.set(canvas,{name,key:entry.id});
    paints.push({...frame(),canvas:id(canvas),name,key:entry.id});
  };
  window.auditDashboardStandby=(texture,name,defeated,waitingFrame)=>{
    const record={...frame(),name,key:keyFor(name,'100:false'),map:id(texture),canvas:id(texture.image),defeated,waitingFrame,time:performance.now()};
    warmMaps.set(texture,record);prewarms.push(record);
  };
  function canvasPixels(canvas,row,role='sampled') {
    const phase=stage==='confirmed-respawn'&&ordinal===1?'first-restored':stage;
    if(globalThis.auditDashboardNaturalPixels&&phase!=='first-restored')return;
    const tag=[row.name,row.key,phase,role].join('/');
    if(available.has(tag)||photos.length>=120||phase!=='first-restored'&&(photos.length>=80||outstanding>=5))return;
    available.add(tag);
    const photo={...frame(),name:row.name,key:row.key,canvas:id(canvas),width:canvas.width,height:canvas.height,phase,role};
    photos.push(photo);
    try {
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      outstanding++; hashes.push(hash(data).then(digest=>{photo.rgbaSha256=digest},err=>{photo.reason=String(err)})
        .finally(()=>outstanding--));
      return data;
    } catch(err){photo.reason=String(err)}
  }
  (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:renderer})=>{
    if(!renderer?.isWebGLRenderer||renderers.includes(renderer))return; renderers.push(renderer);
    const gl=renderer.getContext(), direct=renderer.renderBufferDirect, bound=new Map(), textureCanvas=new Map();
    let unit=gl.TEXTURE0, active=null;
    const init=renderer.initTexture;
    renderer.initTexture=function(texture){
      const warm=warmMaps.get(texture);if(!warm)return init.apply(this,arguments);
      const previous=active;active={...warm,screen:false};
      try{return init.apply(this,arguments)}finally{
        warm.handle=id(renderer.properties.get(texture).__webglTexture);
        active=previous;
      }
    };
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
      const map=material.map,canvas=map?.image,warm=map&&warmMaps.get(map);
      if(!map?.isCanvasTexture||!canvas)return direct.apply(this,arguments);
      if(faces.has(canvas))liveByMaterial.set(material,canvas);
      const live=liveByMaterial.get(material),face=live&&faces.get(live);
      if(!face)return direct.apply(this,arguments);
      const screen=renderer.getRenderTarget()===null;
      const row={...frame(),frame:this.info.render.frame,...face,map:id(map),canvas:id(canvas),version:map.version,
        screen,standby:!!warm,liveCanvas:id(live),width:canvas.width,height:canvas.height,connected:live.isConnected,displayed:live.isConnected&&live.style.display!=='none'};
      const signature=[stage,row.key,map.version,screen].join('/');
      if(last.get(map)!==signature || stage==='confirmed-respawn'&&ordinal<=8)draws.push(row);
      last.set(map,signature);
      const previous=active;active=row;
      try {return direct.apply(this,arguments)} finally {
        active=previous;
        row.handle=id(renderer.properties.get(map).__webglTexture);
        row.boundUnits=[...bound].filter(entry=>entry[1]===row.handle).map(entry=>entry[0]-gl.TEXTURE0);
        if(screen){
          const sampled=canvasPixels(canvas,row);
          if(warm&&stage==='confirmed-respawn'&&ordinal===1){
            const reference=canvasPixels(live,row,'authoritative');
            if(sampled&&reference&&sampled.length===reference.length){
              const bins=[0,0,0,0], box=[canvas.width,canvas.height,-1,-1];
              let changedPixels=0,maxChannelDelta=0,absSum=0;
              for(let i=0;i<sampled.length;i+=4){
                let largest=0;
                for(let c=0;c<4;c++){const delta=Math.abs(sampled[i+c]-reference[i+c]);absSum+=delta;largest=Math.max(largest,delta);}
                if(!largest)continue;
                const x=(i/4)%canvas.width,y=Math.floor(i/4/canvas.width);
                changedPixels++;maxChannelDelta=Math.max(maxChannelDelta,largest);
                bins[Math.min(3,Math.floor(y*4/canvas.height))]++;
                box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
              }
              pixelComparisons.push({name:row.name,width:canvas.width,height:canvas.height,changedPixels,maxChannelDelta,
                meanAbsChannelDelta:absSum/sampled.length,changedByVerticalQuarter:bins,changedBounds:changedPixels?box:null});
            }
          }
        }
      }
    };
  });
  window.auditDashboardTextures=async()=>{
    await Promise.all(hashes);
    return {naturalPixels:!!globalThis.auditDashboardNaturalPixels,pixelComparisons,rendererCount:renderers.length,receiptAt,prewarms,keys:[...keys.values()],paints,draws,transfers,photos};
  };
})();
