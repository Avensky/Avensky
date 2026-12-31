// The same clipped triangles are loaded by the native road and rendered by
// the regional worker. All coordinates are in the corridor's metre frame.
import north from "../../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };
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

// Project widths along Z at the actual stations used for clipping.
function halfWidth(x:number,width:number,widths:Row[]) {
  if(!widths.length || x<widths[0][0] || x>widths[widths.length-1][0]) return width/2;
  return at(widths,x)[1];
}

// Clip by each linear road edge before triangulating. The crossing and
// approach then have one physical surface even for oblique or partial cuts.
export function bikePaving(route:Row[],width:number,clip:(x:number,midpoint:number)=>number[],paveBuffer=false,widths:Row[]=[]) {
  const faces:Row[][]=[];
  if(!(width>0)) throw Error("Invalid cycleway width");
  for(let i=1;i<route.length;i++) {
    const a=route[i-1], b=route[i];
    if(!(b[0]>a[0])) throw Error("Non-increasing cycleway stations");
    const section=([x,y,z]:Row)=>{
      const d=halfWidth(x,width,widths);
      return [x,y,z-d,z+d];
    };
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
export function bikeClearance(route:Row[],width:number,deck:Row[],drop:number,fascia:number,widths:Row[]=[]) {
  const lo=Math.max(route[0][0],deck[0][0]);
  const hi=Math.min(route[route.length-1][0],deck[deck.length-1][0]);
  const xs=[...new Set([...route,...deck].map(p=>p[0]).filter(x=>x>=lo && x<=hi))].sort((a,b)=>a-b);
  const values=xs.map(x=>{
    const [,y,z]=at(route,x), [,h,c,half]=at(deck,x);
    const reach=half+fascia+halfWidth(x,width,widths);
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

// Project the skewed first arc onto the same east stations as the
// approach. Its transverse vector is perpendicular to the tangent.
export function bikeDeck(flyover:Row[],span:Row[]=north.span) {
  return [...flyover,...span.slice(1).filter(r=>r[0]<=7007 && r[4]>0)
    .map(([x,y,z,dx,dz])=>[x,y,z,(dx*dx+dz*dz)/dz])];
}

export function buildPalmCycle({stations,low,bike,flyover}:Plan,span:Row[]=north.span) {
  const route:Row[]=[], widths:Row[]=[];
  const start=6950, end=6961, join=6989;
  // Interpolate the actual road-edge vertices, including the bank.
  const verge=stations.map(([x,y,c,,s,,,fall])=>[x,y-(s-c)*fall,s]);
  const [,level,curb]=at(verge,join), [,slip,road,radius]=at(low,end);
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
  for(let x=fork;x<=start;x+=5) {
    const [,y,z,w]=at(low,x);
    push(x,y,z+w+2);
  }
  // Cross the single lane alongside the first exposed shaft. Wait until
  // past it to turn under the deck, then ease into Palm's outside edge.
  const entry=route[route.length-1][2], exit=road-radius-1.85;
  for(let x=start+1;x<=join;x++) {
    const z=x<=end ? bend(x,start,end,entry,exit,.26,-.88)
      : bend(x,end,join,exit,curb+1.5,-.88,-.07);
    const y=x<=end ? at(low,x)[1] : bend(x,end,join,slip,level,slipGrade,.001);
    push(x,y,z);
    if(x>=end) {
      // A fixed Z width would pinch the riders through the tight bend.
      // Broaden only the separated walk, within its 4.8 m foundation.
      const t=Math.min(1,(x-end)/4,(join-x)/6);
      widths.push([x,round(1.5+.9*t*t*(3-2*t))]);
    }
  }
  const [x,y,z]=bike[0];
  const [,h,c]=route[route.length-1];
  for(let i=1;i<=4;i++) push(join+(x-join)*i/4,h+(y-h)*i/4,c+(z-c)*i/4);
  const gap=bikeClearance(route,3,bikeDeck(flyover,span),1.2,.324,widths);
  if(!Number.isFinite(gap) || gap<3) throw Error("Missing cycle crossing or insufficient clearance");
  const paving=bikePaving(route,3,(x,mid)=>{
    if(mid<fork) return [at(verge,x)[2]];
    if(mid<=end) {
      const [,,c,w]=at(low,x);
      return [c-w,c+w];
    }
    return [];
  },true,widths);
  // Match both edges exactly. A 0–20 cm apron joins the changing Palm
  // crossfall to the flat trail without a step at either pavement seam.
  const apron=([x,h,z]:Row)=>{
    // Keep full precision along the curb. Rounding a cut outward can
    // leave a sliver between the shoulder and the first apron triangle.
    const edge=at(verge,x);
    return [edge,x===join ? edge : [x,h,round(z-1.5)]];
  };
  for(let i=1;i<route.length;i++) if(route[i-1][0]>=join) {
    const [a,b]=apron(route[i-1]),[c,d]=apron(route[i]);
    if(b[2]>a[2]) paving.push([a,b,d]);
    if(d[2]>c[2]) paving.push([a,d,c]);
  }
  return {crossing:[start,end],rejoin:[join,x],widths,route,paving};
}
