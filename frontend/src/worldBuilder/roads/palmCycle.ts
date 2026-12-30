// The same clipped triangles are loaded by the native road and rendered by
// the regional worker. All coordinates are in the corridor's metre frame.
type Row = number[];
type Plan = { stations:Row[]; low:Row[]; bike:Row[]; flyover:Row[] };
const round=(n:number)=>+n.toFixed(6);
function at(rows:Row[],x:number) {
  const i=Math.max(1,rows.findIndex(p=>p[0]>=x)), a=rows[i-1], b=rows[i];
  if(x<a[0] || x>b[0]) throw Error("Cycleway outside road profile");
  return a.map((v,j)=>v+(b[j]-v)*(x-a[0])/(b[0]-a[0]));
}

// Join two offset/grade controls with the given end tangents.
function bend(x:number,a:number,b:number,h:number,k:number,s:number,t:number) {
  const u=(x-a)/(b-a);
  return h+(k-h)*u*u*(3-2*u)+(b-a)*u*(1-u)*(s*(1-u)-t*u);
}

// Clip by each linear road edge before triangulating. The crossing and
// approach then have one physical surface even for oblique or partial cuts.
export function bikePaving(route:Row[],width:number,clip:(x:number,midpoint:number)=>number[],paveBuffer=false) {
  const faces:Row[][]=[];
  if(!(width>0)) throw Error("Invalid cycleway width");
  for(let i=1;i<route.length;i++) {
    const a=route[i-1], b=route[i];
    if(!(b[0]>a[0])) throw Error("Non-increasing cycleway stations");
    const section=([x,y,z]:Row)=>[x,y,z-width/2,z+width/2];
    const [l,r]=[section(a),section(b)];
    // Segment ownership changes at the ramp split and the far curb.
    const mid=(a[0]+b[0])/2, u=clip(a[0],mid), v=clip(b[0],mid);
    const n=u.length;
    if(n!==v.length || n>2) throw Error("Invalid clipping interval");
    const cuts=[0,1];
    for(let j=0;j<n;j++) for(const k of [2,3]) {
      const p=l[k]-u[j],q=r[k]-v[j];
      if(p*q<0) cuts.push(p/(p-q));
    }
    cuts.sort((p,q)=>p-q);
    function span(t:number,side:number) {
      const mix=(p:number,q:number)=>p+(q-p)*t;
      let lo=mix(l[2],r[2]),hi=mix(l[3],r[3]);
      // Pave the painted buffer right up to the roadway. Leaving this
      // edge at the cycleway limit creates a gravel trench at the split.
      if(n===1 || side>0) {
        const edge=mix(u[n-1],v[n-1]);
        lo=paveBuffer ? edge : Math.max(lo,edge);
      }
      if(side<0) hi=Math.min(hi,mix(u[0],v[0]));
      const x=round(mix(l[0],r[0])), y=round(mix(l[1],r[1]));
      return [[x,y,round(lo)],[x,y,round(hi)]];
    }
    for(let j=1;j<cuts.length;j++) for(const side of n===2?[-1,1]:[0]) {
      const [p,q]=span(cuts[j-1],side), [s,t]=span(cuts[j],side);
      if(q[2]>p[2]) faces.push([p,q,t]);
      if(t[2]>s[2]) faces.push([p,t,s]);
    }
  }
  return faces;
}

// Include the outer fascia. The profiles are piecewise linear so the
// lowest headroom must occur at a station or an outer-edge intersection.
// Check both sides over the entire paved width, including a glancing cut.
export function bikeClearance(route:Row[],width:number,deck:Row[],drop:number,fascia:number) {
  const lo=Math.max(route[0][0],deck[0][0]);
  const hi=Math.min(route[route.length-1][0],deck[deck.length-1][0]);
  const xs=[...new Set([...route,...deck].map(p=>p[0]).filter(x=>x>=lo && x<=hi))].sort((a,b)=>a-b);
  const values=xs.map(x=>{
    const [,y,z]=at(route,x), [,h,c,half]=at(deck,x);
    const reach=half+fascia+width/2;
    return [h-drop-y,c-z-reach,z-c-reach];
  });
  let gap=Infinity;
  for(let i=1;i<values.length;i++) {
    const a=values[i-1], b=values[i];
    const candidates=[0,1];
    for(const j of [1,2]) if(a[j]*b[j]<0) candidates.push(a[j]/(a[j]-b[j]));
    for(const t of candidates) {
      const v=(j:number)=>a[j]+(b[j]-a[j])*t;
      if(Math.max(v(1),v(2))<1e-8) gap=Math.min(gap,v(0));
    }
  }
  return gap;
}

export function buildPalmCycle({stations,low,bike,flyover}:Plan) {
  const route:Row[]=[];
  const start=6870, end=6881;
  const join=6910;
  // Interpolate the actual road-edge vertices, including the bank.
  const verge=stations.map(([x,y,c,,s,,,fall])=>[x,y-(s-c)*fall,s]);
  const [,level,curb]=at(verge,join), [,slip]=at(low,end);
  const slipGrade=at(low,end+1)[1]-slip;
  const entryZ=at(verge,6735)[2]-1.5;
  const [fork,,center,half]=low[0];
  const exitZ=center+half+2;
  const push=(x:number,y:number,z:number)=>route.push([round(x),round(y),round(z)]);
  // Start with the entire three-metre strip inside Palm's outer edge,
  // then flare out with lane four as it divides into the two entrances.
  for(let x=6735;x<fork;x+=2.5) {
    push(x,at(verge,x)[1],bend(x,6735,fork,entryZ,exitZ,0,.01));
  }
  for(let x=fork;x<=6860;x+=5) {
    const [,y,z,w]=at(low,x);
    push(x,y,z+w+2);
  }
  // Bend across the southbound slip, go below the upper deck, and meet
  // Palm's curb without a gravel gap or a lip on the last 19 metres.
  const entry=route[route.length-1][2];
  for(let x=6861;x<=join;x++) {
    const z=x<=start ? bend(x,6860,start,entry,14699.68,.26,-.61)
      : x<=end ? bend(x,start,end,14699.68,14692.92,-.61,-.68)
      : x<=6894 ? bend(x,end,6894,14692.92,14680.27,-.68,-1.04)
      : bend(x,6894,join,14680.27,curb+1.5,-1.04,0);
    const y=x<=end ? at(low,x)[1] : bend(x,end,join,slip,level,slipGrade,.001);
    push(x,y,z);
  }
  for(const x of [6915,6919,6923,6926,6929]) {
    const [,h,z]=at(verge,x);
    push(x,h,z+1.5);
  }
  const [x,y,z]=bike[0];
  const [,h,c]=route[route.length-1];
  for(let i=1;i<=4;i++) push(6929+(x-6929)*i/4,h+(y-h)*i/4,c+(z-c)*i/4);
  const gap=bikeClearance(route,3,flyover,1.2,.324);
  if(!Number.isFinite(gap) || gap<3) throw Error("Missing cycle crossing or insufficient clearance");
  const paving=bikePaving(route,3,(x,mid)=>{
    if(mid<fork) return [at(verge,x)[2]];
    if(mid<=end) {
      const [,,c,w]=at(low,x);
      return [c-w,c+w];
    }
    return [];
  },true);
  return {crossing:[start,end],rejoin:[join,6929],route,paving};
}
