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
  return buildBatch(batch);
}
type Tile = ReturnType<typeof strandTerrain>;
function buildBatch(batch:ReadonlyMap<string,Uint8Array>,cache?:WeakMap<Uint8Array,Tile>) {
  if(!batch.size || batch.size>25) throw Error("bad strand residency");
  const border=new Map<string,number>();
  return Array.from(batch,([id,bytes])=>{
    let object=cache?.get(bytes);
    if(!object){
      object=strandTerrain(id,bytes);
      if(cache){
        // A private owned byte array belongs to exactly one key. Keep the
        // decoded object immutable across render batches and let eviction
        // release both sides of this weak entry.
        for(const point of object.terrain!.points) Object.freeze(point);
        Object.freeze(object.terrain!.points);
        Object.freeze(object.terrain);
        Object.freeze(object.position);
        Object.freeze(object.size);
        Object.freeze(object.parts);
        Object.freeze(object);
        cache.set(bytes,object);
      }
    }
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

// One instance per authenticated connection. Supply a digest-verified index.
// Reuse the transport queue across reconnects. Destroy the old session first.
// Renderer stages returned objects off-screen, sends readiness only after GPU
// preparation, and switches only on a matching authoritative commit.
export type StrandView=Readonly<{
  revision:string;epoch:number;keys:readonly string[];objects:readonly Tile[];
}>;
export class StrandTrial {
  private readonly revision:string;
  private readonly index:Map<string,string>;
  private readonly queue:StrandQueue;
  private readonly cache=new WeakMap<Uint8Array,Tile>();
  private epoch=0;
  private closed=false;
  private live=new Map<string,Uint8Array>();
  private pending?:{bytes:Map<string,Uint8Array>;view:StrandView};
  private view:StrandView|null=null;
  private listeners=new Set<()=>void>();
  snapshot=()=>this.view;
  subscribe=(notify:()=>void)=>{
    if(!this.closed) this.listeners.add(notify);
    return ()=>{this.listeners.delete(notify)};
  };
  private show(view:StrandView|null){
    this.view=view;
    for(const notify of [...this.listeners]) notify();
  }
  constructor(revision:string,index:ReadonlyMap<string,string>,queue:StrandQueue){
    if(!/^[a-f0-9]{64}$/.test(revision)||/^0+$/.test(revision)) throw Error("revision");
    this.revision=revision;
    this.index=new Map(index);
    this.queue=queue;
  }
  close(){
    if(this.closed) return;
    this.closed=true;
    this.queue.cancel();
    this.pending=undefined;
    this.live.clear();
    this.show(null);
    this.listeners.clear();
  }
  async prepare(revision:string,epoch:number,keys:readonly string[],
      read:(id:string,signal:AbortSignal)=>Promise<Uint8Array>){
    if(this.closed || revision!==this.revision ||
        !Number.isSafeInteger(epoch) || epoch<=this.epoch) return;
    this.epoch=epoch;
    this.pending=undefined;
    this.queue.cancel();
    if(keys.length<1 || keys.length>25) return;
    const ids=[...keys];
    const delta=new Map<string,string>();
    const union=new Set(this.live.keys());
    for(const [i,id] of ids.entries()){
      const hash=this.index.get(id);
      if(!hash || (i>0 && id<=ids[i-1])) return;
      if(!this.live.has(id)) delta.set(id,hash);
      union.add(id);
    }
    if(union.size>25) return;
    const next=new Map<string,Uint8Array>();
    if(delta.size && !await this.queue.load(delta,read,b=>{
      for(const [id,bytes] of b) next.set(id,bytes);
    })) return;
    if(this.closed || epoch!==this.epoch) return;
    const batch=new Map(ids.map(id=>[id,next.get(id)??this.live.get(id)!] as const));
    try {
      const objects=buildBatch(batch,this.cache); // validate retained-to-new seams as well
      const view=Object.freeze({revision,epoch,keys:Object.freeze(ids),objects:Object.freeze(objects)});
      this.pending={bytes:batch,view};
      return view;
    } catch {return}
  }
  commit(revision:string,epoch:number){
    if(this.closed || revision!==this.revision || epoch!==this.epoch || !this.pending)
      return false;
    const {bytes,view}=this.pending;
    this.live=bytes;
    this.pending=undefined;
    this.show(view);
    return true;
  }
}

// The private trial pins the original bounded index, including frame,
// exclusion mask and hashes. A reserialized catalog is a different trial.
export async function openStrandTrial(input:Uint8Array,queue:StrandQueue,review:Uint8Array) {
  if(input.byteLength!==111911) throw Error("index length");
  const owned=new Uint8Array(input);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",owned)),
    n=>n.toString(16).padStart(2,"0")).join("");
  if(hash!=="1a04ce99b69b8fb08adc40faa272e647876382ec427558370838d9f03cc5d510")
    throw Error("unrecognized terrain index");
  // Private v24. Only these reviewed keys may enter the transport queue.
  if(review?.byteLength!==162) throw Error("review length");
  const mask=new Uint8Array(review);
  const pin=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",mask)),
    n=>n.toString(16).padStart(2,"0")).join("");
  if(pin!=="e938b3f2516440cf95bfc924ad55f211e74554fef5bc5db7237cfbd0753c7bf4")
    throw Error("review digest");
  const index=new Map<string,string>();
  for(const [i,[e,n,digest]] of JSON.parse(new TextDecoder().decode(owned)).windows.entries())
    if(mask[i>>3] & (1<<(i&7))) index.set("E"+e+"-N"+n,digest);
  if(index.size!==351) throw Error("window count");
  return new StrandTrial(hash,index,queue);
}
