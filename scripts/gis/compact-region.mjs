import {terrainIndices} from '../../frontend/src/worldBuilder/document/terrainGrid.ts';

// Maximum height difference of two piecewise linear surfaces occurs
// at an original vertex, a replacement vertex or a crossing of edges.
function triangles(t,size){
 const points=t.points.map(p=>p.map((x,i)=>x*size[i]));
 const ids=terrainIndices(t),out=[];
 for(let i=0;i<ids.length;i+=3){
  const [a,b,c]=ids.slice(i,i+3).map(j=>points[j]);
  const u=b[0]-a[0],v=b[2]-a[2],w=c[0]-a[0],r=c[2]-a[2],det=u*r-v*w;
  if(Math.abs(det)<1e-7)return [];
  const gx=((b[1]-a[1])*r-(c[1]-a[1])*v)/det,gz=((c[1]-a[1])*u-(b[1]-a[1])*w)/det;
  out.push({p:[a,b,c],y:(x,z)=>a[1]+gx*(x-a[0])+gz*(z-a[2]),sign:Math.sign(det)});
 }
 return out;
}
function error(before,after,size){
 const orig=triangles(before,size),next=triangles(after,size);
 if(!orig.length||!next.length)return Infinity;
 let max=0;
 for(const a of orig)for(const b of next){
  let pts=a.p;
  for(let j=0;j<3&&pts.length;j++){
   const [x,,z]=b.p[j],[xx,,zz]=b.p[(j+1)%3];
   const side=p=>b.sign*((xx-x)*(p[2]-z)-(zz-z)*(p[0]-x));
   const out=[];
   let p=pts.at(-1),u=side(p);
   for(const q of pts){
    const v=side(q);
    if((u>=0)!==(v>=0))out.push(p.map((s,i)=>s+(q[i]-s)*u/(u-v)));
    if(v>=0)out.push(q);
    p=q;u=v;
   }
   pts=out;
  }
  if(pts.length&&a.sign!==b.sign)return Infinity;
  for(const [x,,z] of pts)max=Math.max(max,Math.abs(a.y(x,z)-b.y(x,z)));
 }
 return max;
}

export function simplify(o,limit=.015){
 const t=o.terrain;
 if(!t||o.locked||t.trail||t.traffic==='street-approach'||o.piece!=='terrain-grid')return o;
 const grid=Array.from({length:t.points.length/t.columns},(_,i)=>t.points.slice(i*t.columns,(i+1)*t.columns));
 let rows=grid;
 for(let axis=0;axis<2;axis++){
  const keep=[0];
  const split=(a,b)=>{
   let worst=1,k=-1;
   for(let i=a+1;i<b;i++)for(let j=0;j<rows[i].length;j++){
    const p=rows[a][j],v=rows[b][j].map((x,d)=>(x-p[d])*o.size[d]);
    const q=rows[i][j].map((x,d)=>(x-p[d])*o.size[d]);
    const len=v[0]**2+v[2]**2;
    const f=len? (v[0]*q[0]+v[2]*q[2])/len:0;
    const e=f<=0||f>=1?Infinity:Math.max(Math.hypot(v[0]*f-q[0],v[2]*f-q[2])/limit,Math.abs(v[1]*f-q[1])/limit);
    if(e>worst){worst=e;k=i}
   }
   if(k>=0){split(a,k);keep.push(k);split(k,b)}
  };
  split(0,rows.length-1);keep.push(rows.length-1);
  rows=rows[0].map((_,j)=>keep.map(i=>rows[i][j]));
 }
 const terrain={...t,columns:rows[0].length,points:rows.flat()};
 if(terrain.points.length===t.points.length)return o;
 if(error(t,terrain,o.size)>limit)return limit>.0003?simplify(o,limit/2):o;
 return {...o,terrain};
}
