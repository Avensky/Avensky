import {terrainPatch, terrainIndices, validateTerrain, type TerrainGrid} from "./terrainGrid.ts";

// Non-interactive distant ground only. All 80 border segments retained.
// Use fine unless the exact revision has an approved error and mask receipt.
export function strandIndices(grid:TerrainGrid, distantCertified:boolean) {
  if (grid.columns!==21 || grid.points.length!==441 || validateTerrain(grid)!==800)
    throw Error("wrong strand grid");
  if (!distantCertified) return Uint16Array.from(terrainIndices(grid));
  const out:number[]=[];
  for(let z=0;z<20;z+=4) for(let x=0;x<20;x+=4) {
    const a=z*21+x, c=a+44;
    for(let i=0;i<4;i++){
      const l=a+21*i, b=a+84+i, r=a+4+21*i, t=a+i;
      out.push(c,l,l+21,c,b,b+1,c,r+21,r,c,t+1,t);
    }
  }
  return Uint16Array.from(out);
}

// One queue per client session, reused across reconnects. Transport MUST
// enforce a hard byte limit while reading, before buffering/decompression.
// Return false while retiring. Caller retries only its latest plan after drain.
export class StrandQueue {
  private active?: AbortController;
  cancel(){this.active?.abort()}
  async loadTerrain(plan:ReadonlyMap<string,string>,
      read:(id:string,signal:AbortSignal)=>Promise<Uint8Array>,
      publish:(objects:ReturnType<typeof strandBatch>)=>void) {
    let ready=false;
    const loaded=await this.load(plan,read,batch=>{
      let objects:ReturnType<typeof strandBatch>;
      try {objects=strandBatch(batch)} catch {return}
      publish(objects);
      ready=true;
    });
    return loaded && ready;
  }
  async load(plan:ReadonlyMap<string,string>,
      read:(id:string,signal:AbortSignal)=>Promise<Uint8Array>,
      publish:(batch:ReadonlyMap<string,Uint8Array>)=>void){
    if(this.active){this.cancel();return false}
    if(!plan.size || plan.size>25) return false;
    const owner=this.active=new AbortController();
    const entries=[...plan], staged=new Map<string,Uint8Array>();
    try{
      for(let i=0;i<entries.length;i+=4){
        const jobs=entries.slice(i,i+4).map(async ([id,hash])=>{
          try {
            const bytes=await read(id,owner.signal);
            if(owner.signal.aborted || bytes.length!==1764 || bytes.buffer.byteLength!==1764)
              throw Error("missing/truncated");
            // A transport may recycle its read buffer while the digest is pending.
            // Publish only the owned copy that was actually hashed.
            const owned=new Uint8Array(bytes);
            const digest=await crypto.subtle.digest("SHA-256",owned);
            if(owner.signal.aborted || Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("")!==hash)
              throw Error("stale/corrupt");
            staged.set(id,owned);
          } catch {owner.abort()}
        });
        await Promise.allSettled(jobs);
        if(owner.signal.aborted) return false;
      }
      if(staged.size!==entries.length) return false;
      publish(staged); // synchronous ownership transfer to validation, never gameplay ACK
      return true;
    } finally {
      if(owner.signal.aborted) staged.clear();
      if(this.active===owner) this.active=undefined;
    }
  }
}

// A verified batch becomes ordinary LayoutInstances input. No second world,
// no water plane, no merging with the pilot. Caller owns mask and epoch checks.
export function strandTerrain(id:string, bytes:Uint8Array) {
  const match=/^E([1-9]\d{5})-N([1-9]\d{6})$/.exec(id);
  if(!match || +match[1]%10 || +match[2]%10 || bytes.byteLength!==1764)
    throw Error("bad strand tile");
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const rows=Array.from({length:21},(_,j)=>Array.from({length:21},(_,i):[number,number,number]=>{
    const h=view.getFloat32((21*j+i)*4,true);
    if(!(h>2 && h<=8)) throw Error("bad strand height");
    return [+match[1]+.25+i/2-484724.6151178514,h-2,3619815.1366035114-+match[2]+.25+j/2];
  }));
  return terrainPatch("ss1-offroad-"+id,"Measured D24 terrain",rows,"#b7a982");
}

// Convert the complete server-selected set before handing it to LayoutInstances.
// Two players may need disjoint islands. Compare every common edge and corner
// on the projected half-metre lattice before normalizing heights for rendering.
// This checks geometry only. The server still owns admission and stopping bounds.
export function strandBatch(batch:ReadonlyMap<string,Uint8Array>) {
  if(!batch.size || batch.size>25) throw Error("bad strand residency");
  const border=new Map<string,number>();
  return Array.from(batch,([id,bytes])=>{
    const object=strandTerrain(id,bytes);
    const e=Number(id.slice(1,7)), n=Number(id.slice(9));
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    for(let j=0;j<=20;j++) for(let i=0;i<=20;i++){
      if(i!==0 && j!==0 && i!==20 && j!==20) continue;
      const key=(2*e+i)+","+(2*n-j);
      const sample=view.getUint32((21*j+i)*4,true);
      if(border.has(key) && border.get(key)!==sample) throw Error("strand seam mismatch");
      border.set(key,sample);
    }
    return object;
  });
}
