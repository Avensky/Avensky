import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

export const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
export type Approach={point:V3;exits:V3[]};
export function faces({point,exits}:Approach,q:V3) {
  const dot=(p:V3)=>((p[0]-point[0])*(q[0]-point[0])+(p[2]-point[2])*(q[2]-point[2]))/(distance(point,p)*distance(point,q));
  return exits.length===1 ? dot(exits[0])<-.84 : exits.every(p=>dot(p)<.45);
}

// Extend an open end or turn away from the side of a through street.
function tangent(node:Approach,target:V3,reverse=false) {
  const [x,,z]=node.point, p=node.exits[0], d=distance(node.point,p);
  const u=(x-p[0])/d,v=(z-p[2])/d;
  if(node.exits.length===1) return [u,v];
  const sign=(target[0]-x)*v-(target[2]-z)*u>=0?1:-1;
  return reverse ? [-v*sign,u*sign] : [v*sign,-u*sign];
}

// A cubic controls the junction tangents. A smooth lateral displacement
// fades to zero with zero derivative at both ends, preserving those turns.
export function bend(s:Approach,e:Approach,offset:number,reverse=false) {
  const a=s.point,b=e.point,L=distance(a,b),[ux,uz]=tangent(s,b,reverse),[vx,vz]=tangent(e,a);
  const count=Math.ceil(L/5), reach=L*.46, raw:V3[]=[a], arc=[0];
  for(let i=1;i<=count;i++) {
    const t=i/count,r=1-t,k=t*t*(3-2*t),h=16*t*t*r*r*offset/L;
    const p:V3=[a[0]+k*(b[0]-a[0])+3*r*t*reach*(r*ux+t*vx)+h*(b[2]-a[2]),0,
      a[2]+k*(b[2]-a[2])+3*r*t*reach*(r*uz+t*vz)-h*(b[0]-a[0])];
    raw.push(p);
    arc.push(arc[i-1]+distance(raw[i-1],p));
  }
  const length=arc[count];
  if(length>1600 || length>L*1.85) return null;
  // Resample by distance so the grade, deck seams and rail spacing follow the bend.
  const steps=Math.ceil(length/12),path:V3[]=[a];
  for(let i=1,j=1;i<steps;i++){
    const at=length*i/steps;
    while(arc[j]<at) j++;
    const k=(at-arc[j-1])/(arc[j]-arc[j-1]),p=raw[j-1],q=raw[j];
    const t=Math.max(0,Math.min(1,(at-16)/(length-32)));
    path.push([p[0]+k*(q[0]-p[0]),a[1]+(b[1]-a[1])*t*t*(3-2*t),p[2]+k*(q[2]-p[2])]);
  }
  path.push(b);
  if(!faces(s,path[1]) || !faces(e,path[steps-1])) return null;
  for(let i=1;i<steps;i++) {
    const p=path[i-1],q=path[i],r=path[i+1],d=distance(p,q),f=distance(q,r);
    if(d<5 || f<5 || (q[0]-p[0])*(r[0]-q[0])+(q[2]-p[2])*(r[2]-q[2])<.94*d*f) return null;
  }
  return path;
}

// Clip each span to rotated water footprints expanded by the deck half-width.
// Check every overlapping region, including narrow canals between sample points.
export function waterCheck(water:LayoutObject[],halfWidth=4.5) {
  const regions=water.map(o=>{
    const angle=o.yaw*Math.PI/180;
    const radius=Math.hypot(o.size[0]/2+halfWidth,o.size[2]/2+halfWidth);
    return {radius,x:o.position[0],z:o.position[2],level:o.position[1]+o.size[1],
      c:Math.cos(angle),s:Math.sin(angle),w:o.size[0]/2+halfWidth,h:o.size[2]/2+halfWidth};
  });
  return (a:V3,b:V3,visit?:(t:number,level:number)=>void)=>{
    const intervals:[number,number][]=[];
    for(const {x,z,c,s,w,h,level,radius} of regions) {
      if(x<Math.min(a[0],b[0])-radius || x>Math.max(a[0],b[0])+radius ||
         z<Math.min(a[2],b[2])-radius || z>Math.max(a[2],b[2])+radius) continue;
      let start=0,end=1;
      const clip=(p:number,q:number,r:number)=>{
        if(Math.abs(p-q)<1e-9) return Math.abs(p)<=r;
        const t=(-r-p)/(q-p),u=(r-p)/(q-p);
        start=Math.max(start,Math.min(t,u)); end=Math.min(end,Math.max(t,u));
        return start<=end;
      };
      if(!clip(c*(a[0]-x)-s*(a[2]-z),c*(b[0]-x)-s*(b[2]-z),w) ||
         !clip(s*(a[0]-x)+c*(a[2]-z),s*(b[0]-x)+c*(b[2]-z),h)) continue;
      const rise=b[1]-a[1];
      if(a[1]+Math.min(start*rise,end*rise)<level+2) return Infinity;
      visit?.((start+end)/2,level);
      intervals.push([start,end]);
    }
    // Adjacent lake strips and the underlying ocean may overlap.
    let covered=0,wet=0;
    for(const [start,end] of intervals.sort((a,b)=>a[0]-b[0])) {
      wet+=Math.max(0,end-Math.max(start,covered));
      covered=Math.max(covered,end);
    }
    return wet*distance(a,b);
  };
}

// Miter the two rail runs at a shared corner even on a graded turn.
export function railEdge(path:V3[],i:number,side:number,width=11):V3 {
  const a=path[i-1],p=path[i],b=path[i+1];
  const ux=(p[0]-a[0])/distance(a,p),uz=(p[2]-a[2])/distance(a,p);
  const vx=(b[0]-p[0])/distance(p,b),vz=(b[2]-p[2])/distance(p,b);
  const scale=side*width/2/(1+ux*vx+uz*vz);
  return [p[0]+scale*(uz+vz),p[1],p[2]-scale*(ux+vx)];
}

// A crossing in the middle of a long road has no lane junction. Reject it
// until the user creates a junction or an explicit grade-separated crossing.
export function crossesRoad(path:V3[],segments:[V3,V3][]) {
  const turn=(a:V3,b:V3,c:V3)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
  for(const [a,b] of segments) {
    if(distance(a,path[0])<.15 || distance(b,path[0])<.15 ||
       distance(a,path.at(-1)!)<.15 || distance(b,path.at(-1)!)<.15) continue;
    for(let i=1;i<path.length;i++) {
      const p=path[i-1],q=path[i];
      if(Math.min(p[0],q[0])>Math.max(a[0],b[0]) || Math.max(p[0],q[0])<Math.min(a[0],b[0]) ||
         Math.min(p[2],q[2])>Math.max(a[2],b[2]) || Math.max(p[2],q[2])<Math.min(a[2],b[2])) continue;
      if(turn(a,b,p)*turn(a,b,q)<=0 && turn(p,q,a)*turn(p,q,b)<=0) return true;
    }
  }
  return false;
}
