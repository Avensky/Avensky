import assert from 'node:assert/strict';
import fs from 'node:fs';
export function scoreRoadStorage(r){
 assert.equal(r.rendererCount,1);assert(r.snapshots.some(s=>s.label==='first-restored'));const sets=new Map();
 for(const row of r.rows){
  const s=row.storage?.allocations;
  assert(/^[0-9a-f]{64}$/.test(row.encodedSha256??'') && /^[0-9a-f]{64}$/.test(row.decodedRGBA128RowDigest??''),'hashed actual road image');
  assert(s?.length && s.at(-1).width===row.width && s.at(-1).height===row.height && [32856,35907].includes(s.at(-1).internalFormat),'real native sized RGBA8/sRGB8+alpha allocation');
  assert(row.storage.images.includes(row.image),'uploaded native texture carries observed image');
  const key=JSON.stringify([row.encodedSha256,row.decodedRGBA128RowDigest,row.setup,s.at(-1).internalFormat,s.at(-1).levels,row.width,row.height]);
  const a=sets.get(key)??[];a.push(row);sets.set(key,a);
 }
 const result=r.snapshots.map(s=>{const sampled=new Set(s.rows.map(row=>row.texture)),groups=[];let repeatedBytes=0,liveBytes=0,allocationCount=0,groupCount=0;
  for(const all of sets.values()){
   const rows=all.filter(r=>sampled.has(r.texture));if(!rows.length)continue;groupCount++;
   const handles=[...new Set(rows.map(r=>r.handle))],sources=[...new Set(rows.map(r=>r.source))],images=[...new Set(rows.map(r=>r.image))];
   const first=rows[0],last=first.storage.allocations.at(-1);let bytes=0,w=last.width,h=last.height;for(let i=0;i<last.levels;i++){bytes+=w*h*4;w=Math.max(w>>1,1);h=Math.max(h>>1,1);}
   liveBytes+=handles.length*bytes;allocationCount+=handles.length;
   if(rows.length>1)groups.push({name:first.targetName,slot:first.slot,sha256:first.encodedSha256,decodedRGBA128RowDigest:first.decodedRGBA128RowDigest,textureCount:rows.length,sources,images,handles,width:first.width,height:first.height,levels:last.levels,internalFormat:last.internalFormat,bytesPerHandle:bytes});
   repeatedBytes+=(handles.length-1)*bytes;
  }
  return {label:s.label,gameFrame:s.gameFrame,allocationCount,uniqueImageAndSettingsCount:groupCount,nativeStorageBytes:liveBytes,redundantStorageBytes:repeatedBytes,groups};
 });
 return result;
}
if(process.argv[1]?.endsWith('road-storage-score.mjs')){
 const x=scoreRoadStorage(JSON.parse(fs.readFileSync(process.argv[2]))),natural=x.find(a=>a.label==='first-restored');fs.writeFileSync(process.argv[3],JSON.stringify(x,null,2));console.log(natural);if(process.argv[4]==='baseline')assert(natural.redundantStorageBytes>0 && natural.groups.some(g=>g.images.length>1 && g.sources.length>1 && g.handles.length>1),'actual duplicate decoded images/MIP allocations at first restored frame');}
