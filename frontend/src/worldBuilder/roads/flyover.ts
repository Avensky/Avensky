// World metres. Fit the horizontal alignment and vertical curve separately
// so a ramp can turn over several decks without inheriting their heights.
// Each control is [x, pavement y, z, longitudinal grade, optional tangent X, Z].
// Width is measured perpendicular to travel, even in a bend.
type Row=number[];
const round=(n:number)=>Math.round(n*1e5)/1e5;
const ease=(value:number)=>{const t=Math.min(1,Math.max(value,0));return t*t*(3-2*t);};
export function flyoverSpan(controls: Row[], lanes:number, width:number, shoulder:number, spacing=4) {
  if (controls.length<2 || !Number.isInteger(lanes) || lanes<1 || !(width>0 && shoulder>=0 && spacing>0))
    throw Error("Invalid bridge section");
  const half=lanes*width/2+shoulder;
  const tangents=controls.map(([x,y,z,g,tx,tz],i)=>{
    const a=controls[Math.max(0,i-1)],b=controls[Math.min(controls.length-1,i+1)];
    const dx=tx??b[0]-a[0],dz=tz??b[2]-a[2],length=Math.hypot(dx,dz);
    if(![x,y,z,g,length].every(Number.isFinite) || !length) throw Error("Invalid bridge control");
    return [dx/length,g,dz/length];
  });
  const sections:Row[]=[];
  for (let i=1;i<controls.length;i++) {
    const a=controls[i-1],b=controls[i],d=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(!d) throw Error("Coincident bridge controls");
    const count=Math.ceil(d/spacing);
    for(let j=i===1?0:1;j<=count;j++) {
      const t=j/count;
      const axis=(k:number)=>{
        const w=tangents[i-1][k]*d,u=tangents[i][k]*d;
        const delta=b[k]-a[k];
        const p=3*delta-2*w-u,q=w+u-2*delta;
        return [a[k]+t*(w+t*(p+t*q)),w+t*(2*p+3*t*q)];
      };
      const [x,dx]=axis(0),[y]=axis(1),[z,dz]=axis(2);
      const scale=half/Math.hypot(dx,dz);
      sections.push([x,y,z,-dz*scale,dx*scale].map(round));
    }
  }
  return sections;
}

// The Palm return approaches from the right. Keep both bridge lanes
// separate through that merge, then guide the left lane onto I-5 while
// the other continues to Exit 5B. Used by both striping and drive guides.
export function palmDivider([z,l,r]:Row, width:number, shoulder:number) {
  if(z<14230) return r;
  return l+width+.9+(shoulder-.9)*ease((z-14300)/50);
}

function section(rows:Row[],z:number) {
  const i=rows.findIndex(row=>row[0]>=z);
  if (i<0 || !i) throw Error("Merge outside road");
  const a=rows[i-1],b=rows[i];
  return a.map((v,k)=>v+(b[k]-v)*(z-a[0])/(b[0]-a[0]));
}

// The first and last sections share the axis-aligned cuts of the adjoining
// meshes. Ease the skew out across several sections, never across one seam.
export function buildPalmFlyover(crossing:{flyover:Row[];north:Row[]},plan:{
  upper:Row[]; entry:Row[]; controls:Row[]; laneWidth:number; shoulder:number
}) {
  const {flyover,north}=crossing;
  const {upper,controls,laneWidth,shoulder}=plan;
  const [x,y,z,w]=flyover[flyover.length-1];
  const [v,l,r,h]=upper[upper.length-1];
  const [prev,previousHeight,near]=flyover[flyover.length-2];
  const [next,west,east,nextHeight]=upper[upper.length-2];
  // Both tangents must follow the actual adjoining surfaces when the
  // measured crest moves. A fixed grade creates a kick at each joint.
  const approach=(y-previousHeight)/Math.hypot(x-prev,z-near);
  const departure=(nextHeight-h)/Math.hypot((west+east-l-r)/2,next-v);
  const span=flyoverSpan([[x,y,z,approach,x-prev,z-near],...controls,
    [(l+r)/2,h,v,departure,(west+east-l-r)/2,next-v]],2,laneWidth,shoulder);
  for (const row of span) {
    const start=ease((row[0]-x)/20), end=ease((row[2]-v)/26);
    const dx=(r-l)/2+(row[3]*start-(r-l)/2)*end;
    const dz=(w+(row[4]-w)*start)*end;
    const k=(laneWidth+shoulder)/Math.hypot(dx,dz);
    row[3]=round(k*dx);
    row[4]=round(k*dz);
  }
  function guide(side:number) {
    const offset=side*laneWidth/2;
    const route=[[6720,5.625,14672.025+offset],[6740,6.45,14671.4+offset]];
    for(const [x,y,z] of flyover) route.push([x,y,z+offset]);
    for(const [x,y,z,dx,dz] of span.slice(1)) {
      const t=offset/Math.hypot(dx,dz);
      route.push([x+t*dx,y,z+t*dz]);
    }
    for (const row of upper.slice(0,-1).reverse()) {
      const [z,,,y]=row;
      if(z<=14230) break;
      route.push([palmDivider(row,laneWidth,shoulder)+offset,y,z]);
    }
    for(let z=14230; z>=14120; z-=10) {
      const [,x,y]=section(north,z);
      const [,l]=section(plan.entry,z);
      const t=ease((z-14170)/60);
      const inner=x+5.475;
      route.push([side>0 ? l+offset : inner+t*(l+offset-inner),y,z]);
    }
    return route.map(row=>row.map(round));
  }
  return {span,flyoverLeft:guide(-1),flyoverRight:guide(1)};
}

// Retain the signal-to-ramp turn. Bring the incoming third lane into the
// right bridge lane over the first taper before the two meet the freeway.
export function palmReturn(route:Row[],plan:{entry:Row[];laneWidth:number}) {
  return route.map(row=>{
    const [,,z]=row;
    if(z>=14480) return row;
    const [,l,r,y]=section(plan.entry,z);
    const t=ease((z-14440)/40);
    const x=l+plan.laneWidth/2+t*(r-l-plan.laneWidth)/2;
    return [round(x),round(y),z];
  });
}
