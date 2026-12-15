export const N=48;
const distance=(a,b)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
export function glassCoursePoint(index) {
  const t=2*Math.PI*index/N, s=Math.sin(t);
  return [20+(s<0?110:145)*s,-3+9*Math.cos(t)+4.2*Math.min(0,s)**2,518+58*Math.sin(2*t)];
}

export const glassGates = Array.from({length:12},(_,i)=>glassCoursePoint(36+i*4));
export const gallerySharks = [19,22,25,28,31].map((i,k)=>{
  const a=glassCoursePoint(i),b=glassCoursePoint(i+1),l=distance(a,b);
  const side=k%2 ? -1 : 1, offset=side*(10+k*.9);
  return [a[0]-(b[2]-a[2])*offset/l,a[1]+3.1,a[2]+(b[0]-a[0])*offset/l,Math.atan2(b[0]-a[0],b[2]-a[2])];
});


const centerline=Array.from({length:N+1},(_,i)=>glassCoursePoint(i));

export function onGlasswaterCourse(p) {
  for(let i=0;i<N;i++){
    const a=centerline[i],b=centerline[i+1],dx=b[0]-a[0],dz=b[2]-a[2],l2=dx*dx+dz*dz;
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[2]-a[2])*dz)/l2));
    if(Math.hypot(p[0]-a[0]-dx*t,p[2]-a[2]-dz*t)<=6.8 &&
      Math.abs(p[1]-a[1]-(b[1]-a[1])*t-1.1)<=3)return true;
  }
  return false;
}

// Sweep through a directed 3-D checkpoint to avoid skipping a gate between
// authoritative snapshots. The lower and upper branches have different Y.
export function crossesGlassGate(before,after,index) {
  const station=36+index*4,g=glassCoursePoint(station),a=glassCoursePoint(station-1),b=glassCoursePoint(station+1);
  const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),along=p=>((p[0]-g[0])*dx+(p[2]-g[2])*dz)/len;
  const u=along(before),v=along(after);
  if(u>0||v<=0)return false;
  const t=-u/(v-u),p=before.map((n,k)=>n+t*(after[k]-n));
  return Math.abs((p[0]-g[0])*dz/len-(p[2]-g[2])*dx/len)<6.3&&Math.abs(p[1]-g[1]-1.1)<3;
}
