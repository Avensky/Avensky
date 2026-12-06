(() => {
 const ids=new WeakMap(), blobKeys=new Map(), snapshots=[], owners=new Map(), native=new Map(), deleted=new Set(),renderers=[];
 let sequence=0,stage='driving',wreck=0,restored=0,gameFrame=0,firstAt=null;
 const id=x=>!x?null:(ids.has(x)||ids.set(x,++sequence),ids.get(x));
 const sum=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 const make=URL.createObjectURL;URL.createObjectURL=function(blob){const url=make.apply(this,arguments);if(blob instanceof Blob&&/image\/(webp|png|jpeg)/.test(blob.type))blobKeys.set(url,blob.arrayBuffer().then(sum));return url;};
 const mark=performance.mark.bind(performance);performance.mark=function(name,o){const r=mark(name,o),m=/^orbit:(pre-respawn-wreck|confirmed-respawn):frame:(\d+)$/.exec(name);if(m){stage=m[1];gameFrame=+m[2];stage==='confirmed-respawn'?restored++:wreck++;}return r;};
 function snapshot(label){const all=[...owners.values()];snapshots.push({label,gameFrame,observedTextures:all.length,rows:all.map(a=>({texture:a.texture,source:a.source,image:a.image,handle:a.handle,targetName:a.targetName,slot:a.slot,sampledInStage:a.lastStage===stage,storage:native.get(a.handle)??null}))});}
 (window.__THREE_DEVTOOLS__??=new EventTarget()).addEventListener('observe',({detail:r})=>{if(!r?.isWebGLRenderer||renderers.includes(r))return;renderers.push(r);const gl=r.getContext(),binds=new Map();let unit=gl.TEXTURE0,depth=0;
 for(const n of ['activeTexture','bindTexture','deleteTexture','texStorage2D','texImage2D','texSubImage2D','generateMipmap']){const base=gl[n];gl[n]=function(...a){if(n==='activeTexture')unit=a[0];else if(n==='bindTexture'&&a[0]===gl.TEXTURE_2D)binds.set(unit,id(a[1]));else if(n==='deleteTexture')deleted.add(id(a[0]));else if(a[0]===gl.TEXTURE_2D&&binds.get(unit)){
  const handle=binds.get(unit),s=native.get(handle)??{handle,allocations:[],images:[],uploads:0,mipmaps:0};
  if(n==='texStorage2D')s.allocations.push({levels:a[1],internalFormat:a[2],width:a[3],height:a[4],stage});
  if(['texImage2D','texSubImage2D'].includes(n)){s.uploads++;const image=a.find(x=>x instanceof HTMLImageElement||typeof ImageBitmap!=='undefined'&&x instanceof ImageBitmap);if(image&&!s.images.includes(id(image)))s.images.push(id(image));}
  if(n==='generateMipmap')s.mipmaps++;native.set(handle,s);
 }return base.apply(this,a);};}
 const direct=r.renderBufferDirect;r.renderBufferDirect=function(camera,scene,geometry,mat,o){const road=o?.name?.startsWith('road-visual-');const ret=direct.apply(this,arguments);if(road){for(const slot of ['map','roughnessMap','metalnessMap','aoMap','normalMap']){const tex=mat[slot];if(!tex?.isTexture)continue;const image=tex.image,handle=r.properties.get(tex).__webglTexture;if(!image||!handle)continue;
 const tid=id(tex),existing=owners.get(tid);if(existing){existing.lastStage=stage;continue;}
 const setup=[tex.wrapS,tex.wrapT,tex.magFilter,tex.minFilter,tex.anisotropy,tex.internalFormat,tex.format,tex.type,tex.generateMipmaps,tex.premultiplyAlpha,tex.flipY,tex.unpackAlignment,tex.colorSpace];owners.set(tid,{texture:tid,source:id(tex.source),image:id(image),handle:id(handle),element:image,setup,width:image.naturalWidth??image.width,height:image.naturalHeight??image.height,targetName:mat.name,slot,firstStage:stage,lastStage:stage});
 }}return ret;};
 const renderer=r.render;r.render=function(scene,camera){depth++;try{let ret=renderer.apply(this,arguments);if(depth===1&&!r.getRenderTarget()&&scene.getObjectByName('occupied-gameplay-drivers')){
 if(stage==='pre-respawn-wreck'&&wreck===1&&!snapshots.some(s=>s.label==='first-wreck'))snapshot('first-wreck');
 if(stage==='confirmed-respawn'&&restored===1&&!snapshots.some(s=>s.label==='first-restored'))snapshot('first-restored');
 if(stage==='driving'&&owners.size){const now=performance.now();firstAt??=now;if(!snapshots.length)snapshot('entry-first-road-allocation');if(now-firstAt>2000&&!snapshots.some(s=>s.label==='seated-after-2s'))snapshot('seated-after-2s');}}
 return ret;}finally{depth--;}};
 });
 window.readHarborDrawTimings=async()=>{const images=new Map(),encoded=new Map(),rows=[...owners.values()];for(const row of rows){
  if(!encoded.has(row.image)){const img=row.element;encoded.set(row.image,await (blobKeys.get(img.currentSrc)||blobKeys.get(img.src)||Promise.resolve(null)));}
  if(images.has(row.image))continue;
  const img=row.element,canvas=document.createElement('canvas');canvas.width=img.naturalWidth??img.width;canvas.height=img.naturalHeight??img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);const hashes=[];for(let y=0;y<canvas.height;y+=128)hashes.push(await sum(ctx.getImageData(0,y,canvas.width,Math.min(128,canvas.height-y)).data));images.set(row.image,await sum(new TextEncoder().encode(hashes.join(''))));canvas.width=canvas.height=1;
 }return {rendererCount:renderers.length,snapshots,rows:rows.map(({element,...row})=>({...row,encodedSha256:encoded.get(row.image),decodedRGBA128RowDigest:images.get(row.image),deleted:deleted.has(row.handle),storage:native.get(row.handle)}))};};
})();
