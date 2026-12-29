// Local longitudinal sections in metres. Fit the two toes to the ground
// beside the crossing, with the crown under the box girder. A separate
// clearance envelope can cut a path through either face of the fill.
type Point = [number,number,number];
export function bridgeApproach(stations:number[][], path:number[][], halfWidth:number,
  allowance=.28, batter=.55):Point[][] {
  if(!(halfWidth>0 && batter>0 && allowance>0)) throw Error("Invalid clearance envelope");
  return stations.map(([x,n,ny,c,cy,s,sy],i)=>{
    if(!(n<c && c<s) || (i>0 && stations[i-1][0]>=x)) throw Error("Invalid approach stations");
    const j=path.findIndex(p=>p[0]>=x);
    const clearance=(z:number)=>{
      if(j<1) return Infinity;
      const a=path[j-1],b=path[j],t=(x-a[0])/(b[0]-a[0]);
      const lateral=Math.abs(z-(a[2]+t*(b[2]-a[2])));
      return a[1]+t*(b[1]-a[1])-allowance+batter*Math.max(0,lateral-halfWidth);
    };
    return Array.from({length:11},(_,k):Point=>{
      const [lo,hi,a,b,t]=k<5 ? [n,c,ny,cy,k/5] : [c,s,cy,sy,(k-5)/5];
      const z=lo+(hi-lo)*t;
      const y=Math.min(a+(b-a)*t*t*(3-2*t),clearance(z));
      return [x,+y.toFixed(5),+z.toFixed(5)];
    });
  });
}
