// Fictional course on unbuilt land south of Donax. Both driveway lips
// come from the street builder. All distances below are metres.
type Vertex = [number,number,number];
type Streets = {links:{name:string;rows:number[][]}[]};
const round=(n:number)=>Math.round(n*10000)/10000;
const point=(x:number,y:number,z:number):Vertex=>[round(x),round(y),round(z)];
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const ease=(v:number)=>{const t=Math.max(0,Math.min(v,1));return t*t*(3-2*t);};
const bell=(x:number,r:number)=>Math.abs(x)<r ? .5+.5*Math.cos(Math.PI*x/r):0;

// Integrate a ramp, a rounded crest and a long sloping landing.
// Horizontal tangents at either end keep the runouts level.
function jump(distance:number,grade:number) {
  const d=Math.abs(distance),lip=2,shelf=11,toe=32;
  if(d>=toe) return 0;
  if(d>shelf) return grade*(toe-d)**2/(2*(toe-shelf));
  return grade*((toe+shelf)/2-(d<lip?(lip+d*d/lip)/2:d));
}

export function buildBajaTrail(streets:Streets) {
  const donax=streets.links.find(r=>r.name==="Donax")?.rows;
  const mouth=(x:number)=>{
    const i=donax?.findIndex(p=>Math.abs(p[0]-x)<.001)??-1;
    if(!donax || i<0 || i+1===donax.length) throw Error("Missing Donax trail lip");
    const ends=donax.slice(i,i+2).map(([s,c,y,w,fall])=>point(s,y-w*fall,c+w));
    if(ends.flat().some(n=>!Number.isFinite(n)) || Math.abs(ends[1][0]-ends[0][0]-12)>1)
      throw Error("Invalid Donax trail lip");
    return ends;
  };
  const left=mouth(5926),right=mouth(6053.3889);
  const center=([a,b]:Vertex[])=>(a[0]+b[0])/2;
  const x0=center(left),x1=center(right),mid=(x0+x1)/2,r=(x1-x0)/2,turn=15270;
  const columns=[-36,-22,-10,-6,0,6,10,22,36];
  const rows:Vertex[][]=[],fill:Vertex[][]=[];
  const markers:[number,string][]=[];
  const sand:[number,number][]=[];
  const quad=(a:Vertex,b:Vertex,c:Vertex,d:Vertex)=>{fill.push([a,b,c],[a,c,d]);};
  const limits=[15002,15160];
  const stations=new Set<number>([14862,14870,14880,14890,14934,15230,turn]);
  for(let z=14894;z<turn;z+=4) stations.add(z);
  for(let z=14898;z<=14928;z++) stations.add(z);
  for(const s of limits) for(let d=-32;d<=32;d++) stations.add(s+d);
  const sorted=Array.from(stations).sort((a,b)=>a-b);
  const bed=6.4;
  function straight(z:number,returning:boolean) {
    const aperture=returning?right:left;
    const dir=returning?-1:1;
    return columns.map(d=>{
      const side=dir*d,t=(side+36)/72;
      const [a,b]=aperture;
      const start=a.map((v,k)=>mix(v,b[k],t));
      if(!z) return point(start[0],start[1],start[2]);
      const x=(returning?x1:x0)+side;
      const spread=ease((z-14862)/27),grade=ease((z-14862)/58);
      const base=mix(start[1],bed,grade);
      const shoulder=ease((Math.abs(d)-6)/16);
      const edge=shoulder*(1-ease((Math.abs(d)-22)/14));
      const wind=.9+.58*Math.sin((z+d*3)/24)+.38*Math.cos((z-d)/14);
      const phase=bell(z-15064,182);
      let rise=0;
      if(returning) {
        for(const [s,h,w,skew] of [[15194,1.8,27,.47],[15123,3.6,40,-.59],
          [15047,2.9,35,.64],[14982,2.2,31,-.39]]) {
          rise+=h*bell(z-s+d*skew,w);
        }
      } else {
        rise=jump(z-limits[0],.108)+jump(z-limits[1],.120);
        for(let n=0;n<4;n++) rise+=.105*bell(z-14902-7*n,3);
      }
      const h=base+rise*(1-shoulder)+edge*wind*phase*3.9;
      return point(mix(start[0],x,spread),h,z);
    });
  }
  rows.push(straight(0,false));
  for(const z of sorted) rows.push(straight(z,false));
  const arcStart=rows.length-1,steps=56;
  // Bank the outer rim of the turn. Share the endpoint rows with both straights.
  for(let i=1;i<steps;i++) {
    const angle=Math.PI*i/steps;
    rows.push(columns.map(d=>{
      const radius=r-d;
      const bank=-.085*d*Math.sin(angle)**2;
      return point(mid-radius*Math.cos(angle),bed+bank,turn+radius*Math.sin(angle));
    }));
  }
  for(const z of sorted.slice().reverse()) rows.push(straight(z,true));
  rows.push(straight(0,true));
  const way=(z:number,back=false)=>{
    const i=sorted.indexOf(z)+1;
    if(!i) throw Error("Missing trail station "+z);
    return back?rows.length-1-i:i;
  };
  markers.push([0,"entry"],[way(limits[0]),"jump"],[way(limits[1]),"jump"],
    [arcStart,"turn"],[way(15230,true),"dunes"],[way(14890,true),"finish"]);
  sand.push([way(15230,true),way(14934,true)]);
  // Side runout and infield share their edges with the driving strips.
  for(let i=1;i<arcStart;i++) {
    const a=rows[i],b=rows[i+1],c=rows[rows.length-2-i],d=rows[rows.length-1-i];
    quad(a[8],b[8],c[8],d[8]);
    const flank=(p:Vertex,x:number)=>point(x,bed,p[2]);
    quad(a[0],b[0],flank(b[0],mid-117),flank(a[0],mid-117));
    quad(d[0],c[0],flank(c[0],mid+117),flank(d[0],mid+117));
  }
  const hub=point(mid,bed,turn);
  const rim=(i:number)=>point(mid-117*Math.cos(i*Math.PI/steps),bed,turn+117*Math.sin(i*Math.PI/steps));
  for(let i=0;i<steps;i++) {
    const a=rows[arcStart+i],b=rows[arcStart+i+1];
    fill.push([a[8],b[8],hub]);
    quad(a[0],b[0],rim(i+1),rim(i));
  }
  return {version:1,rows,fill,guide:rows.map(r=>r[4]),markers,sand};
}
