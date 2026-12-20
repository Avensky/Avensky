// Reusable vehicle-scale game terrain design, not structural engineering.
// The road alignment and classified spans are the source of truth.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const mix=(a,b,t)=>a+(b-a)*t;
const local=(p,d,y,along=0)=>[p[0]+p[3]*d+p[4]*along,y,p[2]+p[4]*d-p[3]*along];

export function earthworkSection(row,{baseHeight=.75,leftRatio=3.75,rightRatio=3.75,maxRun=68,crestMargin=.65}={}){
 const [x,y,z,nx,nz,s,left,right]=row;
 const crown=y-.12,base=typeof baseHeight==='function'?baseHeight(x,z):baseHeight;
 const rise=Math.max(0,crown-base);
 const section=(sign,half,ratio)=>{
   const run=clamp(rise*ratio,6,maxRun),edge=half+crestMargin;
   return Array.from({length:9},(_,i)=>{
     const t=i/8,d=edge+run*(1-t);
     // Flat at the toe and the crest. No abrupt wedge or spherical mound.
     return local(row,sign*d,mix(base,Math.max(base,crown),ease(t)));
   });
 };
 return [...section(-1,left,leftRatio),...section(1,right,rightRatio).reverse()];
}

export function corridorCap(x,z,reservation){
 const {points,halfWidth,feather=0,maxHeight}=reservation;
 let distance=Infinity;
 for(let i=1;i<points.length;i++){
   const [ax,az]=points[i-1],[bx,bz]=points[i],dx=bx-ax,dz=bz-az;
   const t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1),0,1);
   distance=Math.min(distance,Math.hypot(x-ax-dx*t,z-az-dz*t));
 }
 return {distance,cap:maxHeight,blend:distance<=halfWidth?0:feather>0?ease((distance-halfWidth)/feather):1};
}

export function clipEarthworkHeight(x,z,h,reservations){
 let height=h;
 for(const r of reservations){
   const {cap,blend}=corridorCap(x,z,r);
   height=Math.min(height,mix(cap,height,blend));
 }
 return height;
}

// Sample fill only within the named at-grade/embankment runs. Each open
// span gets end walls; no continuous mound is generated under the deck.
// Wall backs extend into the approach, never into the open span.
export function buildRoadEarthworkProfiles(roads,{baseHeight=.75,sectionStep=3,sideRatios=()=>[3.75,3.75],reservations=[]}={}){
 const strips=[],abutments=[],openSpans=[];
 for(const r of roads){
   for(const span of r.structure){
     const rows=r.rows.filter(p=>p[5]>=span.from-1e-6&&p[5]<=span.to+1e-6);
     if(rows.length<2)continue;
     if(span.kind==='bridge'){
       // Open corridor (the bridge's full footprint and both entry planes).
       openSpans.push({roadId:r.id,range:span,rows});
       for(const [p,fillDirection] of [[rows[0],-1],[rows.at(-1),1]]){
         const base=typeof baseHeight==='function'?baseHeight(p[0],p[2]):baseHeight;
         // A deck is 0.75 m deep. Wall meets soffit and retains approach.
         const wallTop=p[1]-.75;
         const left=p[6]+.25,right=p[7]+.25,depth=1.4;
         const bottom=Math.min(base-.35,wallTop-.6);
         abutments.push({roadId:r.id,station:p[5],fillDirection,position:p.slice(0,3),normal:p.slice(3,5),left,right,depth,bottom,top:wallTop,
          corners:[local(p,-left,bottom),local(p,right,bottom),local(p,right,wallTop),local(p,-left,wallTop)],
          backCorners:[local(p,-left,bottom,fillDirection*depth),local(p,right,bottom,fillDirection*depth),local(p,right,wallTop,fillDirection*depth),local(p,-left,wallTop,fillDirection*depth)]});
       }
       continue;
     }
     if(span.kind!=='embankment'&&span.kind!=='at-grade')continue;
     let last=-Infinity;const chosen=rows.filter((p,i)=>{if(i===0||i===rows.length-1||p[5]-last>=sectionStep){last=p[5];return true}return false});
     strips.push({id:r.id+'-fill-'+strips.length,roadId:r.id,range:span,sections:chosen.map(p=>{
       const [leftRatio,rightRatio]=sideRatios(r,p);
       return earthworkSection(p,{baseHeight,leftRatio,rightRatio});
     })});
   }
 }
 return {strips,abutments,openSpans,reservations};
}

// Plain heightfield adapter. The world editor can tile this same operation
// over any rectilinear terrain grid. Incoming elevations are untouched
// outside the engineered footprint. This does not create native colliders.
export function applyRoadEarthworkGrid({x,z,base},roads,pass){
 if(base.length!==x.length*z.length)throw new RangeError('terrain grid size');
 const h=Float64Array.from(base),nx=x.length,nz=z.length;
 const lb=(arr,v)=>{let a=0,b=arr.length;while(a<b){let m=(a+b)>>1;if(arr[m]<v)a=m+1;else b=m}return a};
 const ub=(arr,v)=>{let a=0,b=arr.length;while(a<b){let m=(a+b)>>1;if(arr[m]<=v)a=m+1;else b=m}return a};
 const triangle=(a,b,c,update)=>{
   const det=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);if(Math.abs(det)<1e-10)return;
   for(let j=lb(z,Math.min(a[2],b[2],c[2]));j<ub(z,Math.max(a[2],b[2],c[2]));j++)
    for(let i=lb(x,Math.min(a[0],b[0],c[0]));i<ub(x,Math.max(a[0],b[0],c[0]));i++){
     const dx=x[i]-a[0],dz=z[j]-a[2],u=(dx*(c[2]-a[2])-dz*(c[0]-a[0]))/det,v=((b[0]-a[0])*dz-(b[2]-a[2])*dx)/det;
     if(u>=-1e-7&&v>=-1e-7&&u+v<=1.0000001){
      const k=j*nx+i,y=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);h[k]=update(h[k],y,base[k]);
     }
    }
 };
 const quad=(a,b,c,d,update)=>{triangle(a,b,c,update);triangle(a,c,d,update)};
 for(const s of pass.strips)for(let i=1;i<s.sections.length;i++){
   const a=s.sections[i-1],b=s.sections[i];
   for(let j=1;j<a.length;j++)quad(a[j-1],a[j],b[j],b[j-1],(old,y)=>Math.max(old,y));
 }
 // Keep the road surface exposed even when adjacent mounds overlap.
 const ribbon=(rows,margin,clearance,update)=>{
  for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i];quad(local(a,-a[6]-margin,a[1]-clearance),local(a,a[7]+margin,a[1]-clearance),local(b,b[7]+margin,b[1]-clearance),local(b,-b[6]-margin,b[1]-clearance),update);
  }
 };
 for(const r of roads)ribbon(r.rows,.2,.12,(old,y)=>Math.min(old,y));
 // Restore natural terrain below open deck polygons, no rounded end caps.
 // A small vertical cut guarantees the slab isn't embedded in the terrain.
 for(const span of pass.openSpans)ribbon(span.rows,.35,1.05,(old,y,b)=>Math.min(old,y,b));
 // Respect low utility/bike/rail/water corridors, including a feather zone.
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)h[j*nx+i]=clipEarthworkHeight(x[i],z[j],h[j*nx+i],pass.reservations);
 return h;
}
