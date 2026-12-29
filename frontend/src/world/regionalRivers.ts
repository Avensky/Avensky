import reaches from "./southBayChannels.json" with { type:"json" };

// Named TIGER/Line 2025 water segments only. Increase the apparent channel
// width for legibility from a car. Don't connect unknown ends or invent flow.
const bank = 64, water = 31, bucket = 256;
type Segment = {x:number; z:number; dx:number; dz:number; length2:number};
const index = new Map<number, Segment[]>();
const cell = (v:number)=>Math.floor(v/bucket);
const key = (x:number,z:number)=>x*65536+z;
for(const [,path] of reaches as [string,number[][]][]){
  for(let i=1;i<path.length;i++){
    const [x,z]=path[i-1], [u,v]=path[i];
    const dx=u-x,dz=v-z,length2=dx*dx+dz*dz;
    if(!length2)continue;
    const segment={x,z,dx,dz,length2};
    for(let j=cell(Math.min(x,u)-bank);j<=cell(Math.max(x,u)+bank);j++){
      for(let k=cell(Math.min(z,v)-bank);k<=cell(Math.max(z,v)+bank);k++){
        const tile=key(j,k);
        if(!index.has(tile))index.set(tile,[]);
        index.get(tile)!.push(segment);
      }
    }
  }
}

export function riverDistance(x:number,z:number) {
  const list=index.get(key(cell(x),cell(z)));
  if(!list)return Infinity;
  let d2=Infinity;
  for(const s of list){
    const a=x-s.x, b=z-s.z;
    const t=Math.max(0,Math.min(1,(a*s.dx+b*s.dz)/s.length2));
    d2=Math.min(d2,(a-t*s.dx)**2+(b-t*s.dz)**2);
  }
  return Math.sqrt(d2);
}

// The distant mesh uses the same coarse height field as the nearby patch.
// Don't let low detail flood a stretch between two sparse samples. Keep
// authoritative ground, bridge clearances and roads completely unchanged.
export function carveChannels(xs:number[],zs:number[],heights:Float32Array,caps:Float32Array,
  anchors:Float32Array,marine:Uint8Array) {
  const n=xs.length;
  let surface:Float32Array|undefined;
  for(let row=0;row<n;row++)for(let col=0;col<n;col++){
    const i=row*n+col;
    if(marine[i] || anchors[i]!==Infinity || heights[i]<=0)continue;
    const d=riverDistance(xs[col],zs[row]);
    if(d>=bank)continue;
    const y=Math.max(0,heights[i]-.75);
    if(caps[i]<y+2)continue;
    const t=Math.max(0,(bank-d)/bank);
    heights[i]-=2.7*t*t*(3-2*t);
    if(d<=water) {
      surface??=new Float32Array(heights.length).fill(NaN);
      surface[i]=y;
    }
  }
  return surface;
}
