// Meet the two pavement edges at their actual angle. Points are [east,
// elevation, south] in metres. Each edge can have its own grade.
export function curbReturn(origin:number[], along:number[], side:number[], width:number, targetRadius:number, halfCircle=24) {
  const [x,y,z]=origin;
  function edge([u,h,v]:number[]) {
    const length=Math.hypot(u-x,v-z);
    return {length,dx:(u-x)/length,dz:(v-z)/length,slope:(h-y)/length};
  }
  const a=edge(along),b=edge(side);
  const cross=a.dx*b.dz-a.dz*b.dx, dot=a.dx*b.dx+a.dz*b.dz;
  if(!(Math.abs(cross)>.5 && width>0)) throw Error("Invalid curb tangents at "+x);
  const angle=Math.atan2(Math.abs(cross),dot);
  const reach=Math.min(targetRadius/Math.tan(angle/2),a.length,b.length);
  const radius=reach*Math.tan(angle/2);
  if(!(radius>width)) throw Error("No room for the walk at "+x);
  const nx=-a.dz*Math.sign(cross),nz=a.dx*Math.sign(cross);
  const slope=(b.slope-dot*a.slope)/Math.abs(cross);
  const sweep=Math.PI-angle, count=Math.ceil(sweep*halfCircle/Math.PI);
  const length=[0];
  const arc:number[][]=[];
  for(let i=0;i<=count;i++) {
    const t=i/count,phi=sweep*t;
    const u=reach-radius*Math.sin(phi),v=radius*(1-Math.cos(phi));
    const px=x+u*a.dx+v*nx,pz=z+u*a.dz+v*nz;
    const h=y+u*a.slope+v*slope;
    // Start on Palm's Z-aligned edge. Release its correction uniformly
    // around the arc. A front-loaded blend pinches the first inside
    // panels on skewed landings and makes a small rise too steep.
    const du=width*Math.sin(phi),dv=width*Math.cos(phi),f=1-t;
    // On a skewed intersection the blend changes the offset's length.
    // Preserve the walk width while turning its direction.
    const dx=a.dx*du+nx*(dv-width*f);
    const dz=a.dz*du+nz*(dv-width*f)+Math.sign(nz)*width*f;
    const scale=width/Math.hypot(dx,dz);
    const bx=px+dx*scale, bz=pz+dz*scale;
    if(i) length.push(length[i-1]+Math.hypot(bx-arc[i-1][3],bz-arc[i-1][5]));
    arc.push([px,h,pz,bx,h,bz]);
  }
  // Limit the grade on the shorter inside edge. At a tight landing
  // absorb the remaining difference across the width of the walk.
  const grade=Math.max(-.08,Math.min(.08,(arc[count][1]-arc[0][1])/length[count]));
  arc.forEach((r,i)=>r[4]=arc[0][1]+grade*length[i]);
  const xs=arc.flatMap(r=>[r[0],r[3]]),zs=arc.flatMap(r=>[r[2],r[5]]);
  const cut=[Math.min(...xs,x)-.2,Math.max(...xs,x)+.2,Math.min(...zs,z)-.2,Math.max(...zs,z)+.2,
    Math.min(...arc.flatMap(r=>[r[1],r[4]]),y)-.35];
  const round=(v:number)=>Math.round(v*10000)/10000;
  return {origin:origin.map(round),arc:arc.map(row=>row.map(round)),cut:cut.map(round)};
}

type P=number[];
type Quad=(layer:number,a:P,b:P,c:P,d:P)=>void;

// Specify the intersection of the two real pavement edges, before rounding.
// The avenue and the branch must both end their straight walks at tangency.
export function streetCorner(x:number,dx:-1|1,dz:-1|1,radius:number) {
  return {x,dz,radius,cap:x+dx*radius};
}

// Fit one continuous curb, walk, driving surface and shoulder to the same
// arc. The outer earth edge blends between the two straight bank sections.
export function buildStreetCorner(quad:Quad,walks:P[][],corner:ReturnType<typeof streetCorner>,
  y:number,z:number,bankWidth:number,bankHeight:number) {
  const {x,dz,radius,cap}=corner,width=2.1;
  if(radius<=Math.max(7,bankWidth))throw Error("Shoulder folds inside the return at "+x);
  const {origin,arc}=curbReturn([x,y,z],[cap,y,z],[x,y,z+dz*radius],width,radius,60);
  const p=(...v:number[])=>v.map(n=>Math.round(n*10000)/10000);
  const low=([u,h,v]:P)=>p(u,h-.42,v);
  const rows=arc.map(([u,h,v,a,b,c],i)=>{
    const t=i/(arc.length-1),f=t*t*(3-2*t);
    const run=(7+(bankWidth-7)*f)/width;
    return {road:[u,h,v],curb:p(u,h+.13,v),back:p(a,b+.13,c),
      toe:p(u+(a-u)*run,y-1.5+(bankHeight+1.5)*f,v+(c-v)*run)};
  });
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    quad(2,origin,a.road,b.road,origin);
    quad(5,low(origin),low(a.road),low(b.road),low(origin));
    walks.push([a.curb,b.curb,a.back,b.back]);
    quad(5,a.curb,b.curb,b.back,a.back);
    quad(5,a.back,b.back,b.toe,a.toe);
  }
  return rows.at(-1)!;
}
